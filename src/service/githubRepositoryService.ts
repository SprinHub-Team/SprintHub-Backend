import { createHash } from 'node:crypto';
import { z } from 'zod';
import AppError from '../errors/AppError';
import type { GroupRepository } from '../repository/groupRepository';

const repositoryPath = /^[a-z\d](?:[a-z\d-]{0,38})\/(?!\.{1,2}$)[a-z\d_.-]{1,100}$/i;

export const githubRepositoryInput = z.object({
  repository: z.string().trim().max(180).transform(value =>
    value.replace(/^https?:\/\/github\.com\//i, '').replace(/\/$/, '').replace(/\.git$/i, ''),
  ).refine(value => repositoryPath.test(value), 'Ingresa una URL de GitHub o propietario/repositorio.'),
});

const githubResponse = z.object({
  full_name: z.string().regex(repositoryPath),
  private: z.literal(false),
  language: z.string().nullable(),
  default_branch: z.string(),
  stargazers_count: z.number().int().nonnegative(),
  forks_count: z.number().int().nonnegative(),
  open_issues_count: z.number().int().nonnegative(),
  pushed_at: z.iso.datetime().nullable(),
}).transform(data => ({
  repository: data.full_name,
  language: data.language,
  defaultBranch: data.default_branch,
  stars: data.stargazers_count,
  forks: data.forks_count,
  openIssuesAndPullRequests: data.open_issues_count,
  lastPushAt: data.pushed_at,
}));

type Metrics = z.output<typeof githubResponse>;
const sha = z.string().regex(/^[a-f0-9]{40}$/i);
export const githubPageInput = z.coerce.number().int().min(1).max(100_000).default(1);
export const githubHistoryInput = z.object({
  branch: z.string().min(1).max(255),
  page: githubPageInput,
  head: sha.optional(),
}).refine(input => input.page === 1 || !!input.head, { path: ['head'], message: 'Selecciona la rama para volver a cargar el historial.' });
export const githubCommitInput = sha;

const githubBranches = z.array(z.object({
  name: z.string(),
  protected: z.boolean(),
}));
const commitResponse = z.object({
  sha,
  author: z.object({ login: z.string() }).nullable(),
  commit: z.object({
    author: z.object({ name: z.string(), date: z.string(), email: z.string().optional() }).nullable(),
    message: z.string(),
  }),
  parents: z.array(z.object({ sha })),
});
const commitDetail = commitResponse.extend({
  stats: z.object({ additions: z.number(), deletions: z.number() }),
  files: z.array(z.object({
    filename: z.string(), status: z.string(), additions: z.number(), deletions: z.number(),
  })).default([]),
});

function describeCommit(value: z.infer<typeof commitResponse>) {
  const author = value.commit.author;
  return {
    sha: value.sha,
    message: value.commit.message,
    author: value.author?.login ?? author?.name ?? 'Autor desconocido',
    authorKey: value.author
      ? `github:${value.author.login.toLowerCase()}`
      : `git:${createHash('sha256').update(author?.email?.toLowerCase() ?? author?.name ?? '').digest('hex')}`,
    date: author?.date ?? null,
    merge: value.parents.length > 1,
  };
}

function linkedPage(links: string, relation: 'next' | 'last') {
  const item = links.split(',').find(link => link.includes(`rel="${relation}"`));
  const url = item?.match(/<([^>]+)>/)?.[1];
  if (!url) return null;
  const page = Number(new URL(url).searchParams.get('page'));
  return Number.isSafeInteger(page) && page > 0 ? page : null;
}

export class GitHubRepositoryService {
  private readonly cache = new Map<string, { expiresAt: number; metrics: Metrics }>();
  private readonly activity = new Map<string, { expiresAt: number; result: Promise<{ body: unknown; links: string } | null> }>();

  constructor(private readonly groups: GroupRepository) {}

  async get(groupId: string, userId: string) {
    const group = await this.groups.readGitHubRepository(groupId, userId);
    if (!group) throw new AppError('No tienes acceso al espacio.', 403);
    const repository = group.githubRepository ?? null;
    if (!repository) return { repository, metrics: null, error: null };

    try {
      return { repository, metrics: await this.loadMetrics(repository), error: null };
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      return { repository, metrics: null, error: error.message };
    }
  }

  async link(groupId: string, userId: string, repository: string) {
    if (!(await this.groups.isMemberAndRoleValid(groupId, userId, ['admin'])) ||
      !(await this.groups.readGitHubRepository(groupId, userId))) {
      throw new AppError('Solo un administrador puede vincular un repositorio.', 403);
    }
    const metrics = await this.loadMetrics(repository);
    if (!(await this.groups.setGitHubRepository(groupId, userId, metrics.repository))) {
      throw new AppError('Solo un administrador puede vincular un repositorio.', 403);
    }
    return { repository: metrics.repository, metrics, error: null };
  }

  async unlink(groupId: string, userId: string) {
    if (!(await this.groups.setGitHubRepository(groupId, userId, null))) {
      throw new AppError('Solo un administrador puede desvincular un repositorio.', 403);
    }
  }

  async branches(groupId: string, userId: string, page: number) {
    const repository = await this.linkedRepository(groupId, userId);
    const result = await this.readActivity(repository, '/branches', { page: String(page), per_page: '100' });
    return { branches: this.parse(githubBranches, result?.body ?? []), nextPage: linkedPage(result?.links ?? '', 'next') };
  }

  async history(groupId: string, userId: string, input: z.output<typeof githubHistoryInput>) {
    const repository = await this.linkedRepository(groupId, userId);
    const ref = input.head ?? `heads/${input.branch}`;
    const result = await this.readActivity(repository, '/commits', { sha: ref, page: String(input.page), per_page: '10' });
    const commits = this.parse(z.array(commitResponse), result?.body ?? []).map(describeCommit);
    const head = input.head ?? commits[0]?.sha ?? null;
    const nextPage = linkedPage(result?.links ?? '', 'next');
    let total = nextPage === null ? (input.page - 1) * 10 + commits.length : null;
    if (input.page === 1 && head && nextPage !== null) {
      const count = await this.readActivity(repository, '/commits', { sha: head, per_page: '1' }).catch(() => null);
      total = count ? linkedPage(count.links, 'last') : null;
    }
    return { head, commits, nextPage, total };
  }

  async detail(groupId: string, userId: string, commit: string) {
    const repository = await this.linkedRepository(groupId, userId);
    const result = await this.readActivity(repository, `/commits/${commit}`, { per_page: '30' }, true);
    const info = this.parse(commitDetail, result?.body);
    return {
      ...describeCommit(info),
      ...info.stats,
      files: info.files,
      moreFiles: linkedPage(result?.links ?? '', 'next') !== null,
    };
  }

  private async linkedRepository(groupId: string, userId: string) {
    const group = await this.groups.readGitHubRepository(groupId, userId);
    if (!group) throw new AppError('No tienes acceso al espacio.', 403);
    if (!group.githubRepository) throw new AppError('Vincula un repositorio público para ver su actividad.', 404);
    return group.githubRepository;
  }

  private readActivity(repository: string, path: string, params: Record<string, string>, immutable = false) {
    const query = new URLSearchParams(params);
    const key = `${repository.toLowerCase()}${path}?${query}`;
    const cached = this.activity.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.result;
    if (this.activity.size >= 300) {
      const oldest = this.activity.keys().next();
      if (!oldest.done) this.activity.delete(oldest.value);
    }
    const result = this.readGitHub(repository, path, query).then(response => {
      if (!response || !immutable) return response;
      return { ...response, body: this.parse(commitDetail, response.body) };
    }).catch(error => {
      this.activity.delete(key);
      throw error;
    });
    this.activity.set(key, { expiresAt: Date.now() + (immutable ? 600_000 : 60_000), result });
    return result;
  }

  private async loadMetrics(repository: string): Promise<Metrics> {
    const key = repository.toLowerCase();
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.metrics;
    const result = await this.readGitHub(repository);
    const metrics = this.parse(githubResponse, result?.body);
    if (this.cache.size >= 200) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(key, { expiresAt: Date.now() + 60_000, metrics });
    return metrics;
  }

  private async readGitHub(repository: string, path = '', query?: URLSearchParams) {
    if (!repositoryPath.test(repository)) throw new AppError('El repositorio de GitHub no es válido.', 400);
    const url = `https://api.github.com/repos/${repository}${path}${query ? `?${query}` : ''}`;
    const response = await fetch(url, {
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    }).catch(() => { throw new AppError('No se pudo contactar con GitHub. Inténtalo de nuevo.', 502); });

    if (response.status === 404) throw new AppError(path ? 'GitHub no encontró esta rama o commit.' : 'El repositorio no existe o no es público.', 404);
    if (response.status === 403 || response.status === 429) {
      throw new AppError('GitHub limitó las consultas. Inténtalo en unos minutos.', 429);
    }
    if (response.status === 409 && path === '/commits') return null;
    if (!response.ok) throw new AppError('GitHub no pudo devolver los datos del repositorio.', 502);
    return { body: await response.json().catch(() => null), links: response.headers.get('link') ?? '' };
  }

  private parse<T>(schema: z.ZodType<T>, body: unknown): T {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new AppError('GitHub devolvió datos que no se pudieron interpretar.', 502);
    return parsed.data;
  }
}
