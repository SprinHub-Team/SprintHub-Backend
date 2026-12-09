// Opt-in: uses a newly created, isolated database and removes only that database.
import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { createServer } from 'node:http';
import jwt from 'jsonwebtoken';
import app from '../src/app';
import { configureSockets } from '../src/sockets/socket';
import { services } from '../src/dependencies/serviceDependency';
import { EmailAddressChallenge } from '../src/models/EmailAddressChallenge';
import { UserModel } from '../src/models/User';
import { GroupModel } from '../src/models/Group';
import { BoardModel } from '../src/models/Board';
import { ColumnModel } from '../src/models/Column';
import { CardModel } from '../src/models/Card';
import { SprintModel } from '../src/models/Sprint';
import { CardPBModel } from '../src/models/CardPB';

async function main() {
  if (process.env.SPRINTHUB_INTEGRATION !== '1') throw new Error('Set SPRINTHUB_INTEGRATION=1 to run the isolated integration test');
  const databaseName = `sprinthub_codex_test_${Date.now()}`;
  const server = createServer(app);
  const io = configureSockets(server);
  try {
    await mongoose.connect(process.env.MONGODB_URI!, { dbName: databaseName, serverSelectionTimeoutMS: 10000 });
    await Promise.all([CardModel.init(), SprintModel.init(), EmailAddressChallenge.init(), UserModel.init()]);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api`;
    const [user, outsider, collaborator] = await UserModel.create([
      { name: 'QA Admin', email: 'qa-admin@example.test', document: 'qa-admin', passwordHash: 'test-only' },
      { name: 'QA Outside', email: 'qa-outside@example.test', document: 'qa-outside', passwordHash: 'test-only' },
      { name: 'QA Collaborator', email: 'qa-collab@example.test', document: 'qa-collab', passwordHash: 'test-only' },
    ]);
    const group = await GroupModel.create({ name: 'QA planning', members: [{ user: user._id, role: 'admin' }, { user: collaborator._id, role: 'collaborator' }] });
    const board = await BoardModel.create({ title: 'QA board', groupId: group._id });
    const [todo] = await ColumnModel.create([{ name: 'Por hacer', boardId: board._id }, { name: 'Hecho', boardId: board._id }]);
    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET!);
    const outsideToken = jwt.sign({ userId: outsider.id }, process.env.JWT_SECRET!);
    const collaboratorToken = jwt.sign({ userId: collaborator.id }, process.env.JWT_SECRET!);
    async function request(path: string, method = 'GET', body?: unknown, auth = token, expected = 200) {
      const response = await fetch(base + path, { method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const text = await response.text();
      assert.equal(response.status, expected, `${method} ${path}: ${text}`);
      return text ? JSON.parse(text) : null;
    }
    const githubPath = `/groups/${group.id}/github`;
    const gitSha = 'a'.repeat(40);
    const oldSha = 'b'.repeat(40);
    const gitCommit = {
      sha: gitSha, author: { login: 'qa' }, parents: [{ sha: oldSha }],
      commit: { message: 'Implementar resumen', author: { name: 'QA', email: 'qa@example.test', date: '2025-01-01T00:00:00Z' } },
    };
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      if (typeof input !== 'string' || !input.startsWith('https://api.github.com/')) return fetchOriginal(input, init);
      const url = new URL(input);
      if (url.pathname === '/repos/QA/sprint/branches') {
        return Response.json([{ name: 'release/v1', protected: true }]);
      }
      if (url.pathname === '/repos/QA/sprint/commits') {
        if (url.searchParams.get('page') === '2') {
          assert.equal(url.searchParams.get('sha'), gitSha);
          return Response.json([{ ...gitCommit, sha: oldSha, parents: [] }]);
        }
        if (url.searchParams.get('per_page') === '1') {
          assert.equal(url.searchParams.get('sha'), gitSha);
          return Response.json([gitCommit], { headers: { Link: '<https://api.github.com/commits?page=11>; rel="last"' } });
        }
        assert.equal(url.searchParams.get('sha'), 'heads/release/v1');
        return Response.json(Array.from({ length: 10 }, (_, index) => ({
          ...gitCommit, sha: index === 0 ? gitSha : String(index).padStart(40, '0'),
        })), { headers: { Link: '<https://api.github.com/commits?page=2>; rel="next"' } });
      }
      if (url.pathname === `/repos/QA/sprint/commits/${gitSha}`) {
        return Response.json({ ...gitCommit, stats: { additions: 12, deletions: 3 },
          files: [{ filename: 'src/workspace.ts', status: 'modified', additions: 12, deletions: 3, patch: '+privado' }] });
      }
      assert.equal(url.pathname, '/repos/QA/sprint');
      return Response.json({
        full_name: 'QA/sprint', private: false, default_branch: 'main', language: 'TypeScript',
        stargazers_count: 4, forks_count: 1, open_issues_count: 2, pushed_at: '2025-01-01T00:00:00Z',
      });
    };
    try {
      assert.equal((await request(githubPath)).data.repository, null);
      await request(githubPath, 'GET', undefined, outsideToken, 403);
      await request(githubPath, 'PUT', { repository: 'https://example.test/QA/sprint' }, token, 400);
      await request(githubPath, 'PUT', { repository: 'QA/sprint' }, collaboratorToken, 403);
      const linked = (await request(githubPath, 'PUT', { repository: 'https://github.com/QA/sprint.git/' })).data;
      assert.equal(linked.repository, 'QA/sprint');
      assert.equal(linked.metrics.openIssuesAndPullRequests, 2);
      assert.equal((await GroupModel.findById(group.id))?.githubRepository, 'QA/sprint');
      assert.equal((await request(githubPath, 'GET', undefined, collaboratorToken)).data.metrics.stars, 4);
      const branchesPath = `${githubPath}/branches`;
      await request(branchesPath, 'GET', undefined, outsideToken, 403);
      assert.deepEqual((await request(branchesPath, 'GET', undefined, collaboratorToken)).data.branches,
        [{ name: 'release/v1', protected: true }]);
      const historyPath = `${githubPath}/history?branch=release%2Fv1`;
      const history = (await request(historyPath, 'GET', undefined, collaboratorToken)).data;
      assert.equal(history.head, gitSha);
      assert.equal(history.total, 11);
      assert.equal(history.nextPage, 2);
      assert.equal(history.commits[0].author, 'qa');
      await request(`${historyPath}&page=2`, 'GET', undefined, collaboratorToken, 400);
      const secondPage = (await request(`${historyPath}&page=2&head=${gitSha}`, 'GET', undefined, collaboratorToken)).data;
      assert.equal(secondPage.commits[0].sha, oldSha);
      assert.equal(secondPage.nextPage, null);
      const commit = (await request(`${githubPath}/commits/${gitSha}`, 'GET', undefined, collaboratorToken)).data;
      assert.equal(commit.additions, 12);
      assert.equal(commit.deletions, 3);
      assert.deepEqual(commit.files, [{ filename: 'src/workspace.ts', status: 'modified', additions: 12, deletions: 3 }]);
      await request(githubPath, 'DELETE', undefined, collaboratorToken, 403);
      await request(githubPath, 'DELETE', undefined, token, 204);
      assert.equal((await request(githubPath)).data.repository, null);
    } finally {
      globalThis.fetch = fetchOriginal;
    }
    const storedFiles = new Set<string>();
    services.supabase.upload = async ({ fileName }) => {
      const path = 'CardsFiles/integration-test.pdf';
      storedFiles.add(path);
      return { path, fileName, url: 'https://example.test/integration-test.pdf' };
    };
    services.supabase.deleteMany = async paths => { for (const path of paths) storedFiles.delete(path); };

    const legacyAvatar = 'https://example.test/qa-avatar.png';
    await UserModel.collection.updateOne({ _id: user._id }, { $unset: { document: '' }, $set: { profilePicture: legacyAvatar } });
    const profile = await request('/users/me');
    assert.equal(profile.document, '');
    assert.equal(profile.profilePicture, legacyAvatar);
    const updatedProfile = await request(`/users/${user.id}`, 'PUT', { name: 'QA Admin actualizado' });
    assert.equal(updatedProfile.name, 'QA Admin actualizado');
    assert.equal(updatedProfile.document, '');
    assert.equal(updatedProfile.profilePicture, legacyAvatar);
    await GroupModel.collection.updateOne({ _id: group._id }, { $unset: { projectType: '' } });
    const groups = await request('/groups');
    assert.equal(groups.data[0].members.find((member: { id: string }) => member.id === user.id).profilePicture, legacyAvatar);
    assert.equal(groups.data[0].projectType, 'software', 'los grupos existentes conservan su Product Backlog');

    await request('/groups', 'POST', { name: 'Tipo requerido' }, token, 400);
    const general = await request('/groups', 'POST', { name: 'Grupo general QA', projectType: 'general' }, token, 201);
    assert.equal(general.data.projectType, 'general');
    assert.equal((await request(`/groups/${general.data.id}`)).data.projectType, 'general');
    await request(`/cardPB/group/${general.data.id}/planning`, 'GET', undefined, token, 403);
    await request('/cardPB', 'POST', { groupId: general.data.id, title: 'Tarjeta PB deshabilitada' }, token, 403);
    await request('/sprints', 'POST', {
      groupId: general.data.id, name: 'Sprint deshabilitado', startDate: '2020-01-01', endDate: '2020-01-31',
    }, token, 403);
    const generalBoard = await request('/boards', 'POST', {
      groupId: general.data.id, title: 'Tablero general', startDate: '2020-01-01', endDate: '2020-01-31',
    }, token, 201);
    await request(`/reports/boards/${generalBoard.data.id}/statistics`);

    const candidatesPath = `/groups/${group.id}/members/candidates`;
    await request(candidatesPath + '?q=out', 'GET', undefined, collaboratorToken, 403);
    await request(candidatesPath + '?q=out', 'GET', undefined, outsideToken, 403);
    await UserModel.updateOne({ _id: outsider._id }, { $set: { profilePicture: { url: legacyAvatar } } });
    const candidates = await request(candidatesPath + '?q=out');
    assert.deepEqual(candidates.data, [{ id: outsider.id, name: outsider.name, email: outsider.email, profilePicture: legacyAvatar }]);
    assert.deepEqual((await request(candidatesPath + '?q=qa-collab')).data, []);

    const groupForm = new FormData();
    groupForm.set('name', 'Grupo de desarrollo QA');
    groupForm.set('projectType', 'software');
    const softwareResponse = await fetch(base + '/groups', {
      method: 'POST', body: groupForm, headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(softwareResponse.status, 201);
    const software = await softwareResponse.json();
    assert.equal(software.data.projectType, 'software');
    await request(`/cardPB/group/${software.data.id}/planning`);
    const scrumTitles = ['Backlog', 'Seleccionado para Desarrollo', 'En progreso', 'Listo'];
    const createdBoard = await request('/boards', 'POST', { groupId: group.id, title: 'QA Scrum', templateId: 'scrum', startDate: '2020-01-01', endDate: '2020-01-31' }, token, 201);
    assert.deepEqual(createdBoard.data.columns.map((column: { name: string }) => column.name), scrumTitles);
    const savedBoard = await services.board.findBoardById(createdBoard.data.id, user.id);
    assert.deepEqual(savedBoard.columns.map(column => column.name), scrumTitles);
    const historicalBoard = await BoardModel.create({ title: 'QA Scrum antiguo', groupId: group._id });
    for (const name of [...scrumTitles].reverse()) await ColumnModel.create({ name, boardId: historicalBoard._id });
    const historicalDetails = await services.board.findBoardById(historicalBoard.id, user.id);
    assert.deepEqual(historicalDetails.columns.map(column => column.name), scrumTitles);
    await request(`/reports/groups/${group.id}/statistics`, 'GET', undefined, outsideToken, 403);
    await request(`/reports/groups/${group.id}/completed`, 'GET', undefined, outsideToken, 403);
    await request(`/reports/boards/${createdBoard.data.id}/statistics`, 'GET', undefined, outsideToken, 403);
    const generated = await services.card.create({
      title: 'Tarjeta de otro tablero', description: '', columnId: createdBoard.data.columns[0].id, priority: 'media',
    }, collaborator.id);
    assert.equal(generated.card.startDate, createdBoard.data.startDate);
    assert.equal(generated.card.dueDate, createdBoard.data.endDate);
    const otherBoardStats = await request(`/reports/boards/${createdBoard.data.id}/statistics`, 'GET', undefined, collaboratorToken);
    assert.deepEqual(otherBoardStats.data.totals, { created: 1, completed: 0, pending: 1, overdue: 1 });
    const issue = await request('/cardPB', 'POST', { groupId: group.id, title: 'Historia QA', description: 'Criterio original', issueType: 'error', priority: 'alta', storyPoints: 8, assignedTo: user.id, dueDate: '2020-01-01' }, token, 201);
    await request(`/cardPB/${issue.id}`, 'PATCH', { title: 'Historia editada QA' });
    await request(`/cardPB/group/${group.id}/planning`, 'GET', undefined, outsideToken, 403);
    const emptyBoard = await BoardModel.create({ title: 'Tablero sin columnas', groupId: group._id });
    const planning = await request(`/cardPB/group/${group.id}/planning`);
    assert.ok(planning.boards.some((item: { id: string }) => item.id === emptyBoard.id));
    assert.ok(planning.boards.some((item: { id: string }) => item.id === createdBoard.data.id));
    assert.ok(!planning.boards.some((item: { id: string }) => item.id === generalBoard.data.id));
    assert.deepEqual(planning.destinations.filter((column: { boardId: string }) =>
      column.boardId === createdBoard.data.id).map((column: { name: string }) => column.name), scrumTitles);
    assert.equal(planning.cards[0].priority, 'alta');
    assert.equal(planning.cards[0].dueDate, null);
    assert.equal('storyPoints' in planning.cards[0], false);
    const sprint = await request('/sprints', 'POST', { groupId: group.id, name: 'Sprint QA', startDate: '2090-11-13', endDate: '2090-11-27' }, token, 201);
    const move = await request(`/sprints/cards/${issue.id}/move`, 'PUT', { sprintId: sprint.id });
    assert.equal(move.startDate, sprint.startDate);
    assert.equal(move.dueDate, sprint.endDate);
    const direct = await request('/cardPB', 'POST', { groupId: group.id, sprintId: sprint.id, title: 'Directa al sprint' }, collaboratorToken, 201);
    assert.equal(direct.dueDate, sprint.endDate);
    await request(`/cardPB/${direct.id}`, 'DELETE', undefined, collaboratorToken, 403);
    await request(`/cardPB/${direct.id}`, 'DELETE');
    await request(`/sprints/${sprint.id}/status`, 'PATCH', { status: 'activo', templateId: 'missing' }, token, 404);
    const started = await request(`/sprints/${sprint.id}/status`, 'PATCH', { status: 'activo', templateId: 'bug_tracking' }, collaboratorToken);
    const reloadedPlanning = await request(`/cardPB/group/${group.id}/planning`);
    const reloadedSprint = reloadedPlanning.sprints.find((item: { id: string }) => item.id === sprint.id);
    assert.equal(reloadedSprint?.status, 'activo');
    assert.equal(reloadedSprint?.boardId, started.boardId);
    const imported = await services.board.findBoardById(started.boardId, user.id);
    const [initial, , , , finished] = imported.columns;
    assert.deepEqual(imported.columns.map(column => column.name), ['Reportado', 'En revisión', 'En progreso', 'En pruebas', 'Resuelto']);
    assert.equal(imported.startDate, sprint.startDate);
    assert.equal(imported.endDate, sprint.endDate);
    await request(`/sprints/cards/${issue.id}/export`, 'POST', { columnId: initial.id });
    await request(`/sprints/cards/${issue.id}/export`, 'POST', { columnId: todo.id }, token, 409);
    assert.equal(await CardModel.countDocuments({ sourceBacklogId: issue.id }), 1, 'linking must not duplicate cards');
    const card = await CardModel.findOne({ sourceBacklogId: issue.id }); assert.ok(card);
    assert.equal(card.dueDate?.toISOString(), imported.endDate);
    assert.equal(card.startDate?.toISOString(), imported.startDate);
    await request(`/cardPB/${issue.id}`, 'PATCH', {
      subtask: { action: 'add', id: '2f5dc485-0a56-4d18-a725-f667ab71ea49', title: 'Verificar en PB' },
    }, collaboratorToken);
    assert.ok((await CardModel.findById(card.id))?.subtasks?.some(task => task.title === 'Verificar en PB'));
    const file = new FormData();
    file.set('file', new Blob(['%PDF-1.7\n'], { type: 'application/pdf' }), 'test.pdf');
    const uploaded = await fetch(base + `/cardPB/${issue.id}/files`, {
      method: 'POST', body: file, headers: { Authorization: `Bearer ${collaboratorToken}` },
    });
    assert.equal(uploaded.status, 201);
    const fileCard = await uploaded.json();
    const filePath = fileCard.files[0].path;
    assert.equal((await CardModel.findById(card.id))?.files?.[0].path, filePath);
    assert.equal(storedFiles.has(filePath), true);
    await services.card.removeFile({ cardId: card.id, filePath }, collaborator.id);
    assert.equal((await CardPBModel.findById(issue.id))?.files?.length, 0);
    assert.equal(storedFiles.has(filePath), false);
    await services.card.update({ cardId: card.id, columnId: initial.id, subtask: { action: 'add', id: '16fbac08-c906-4fa0-9648-48b6be9cf8e8', title: 'Verificar QA' } }, user.id);
    const toggled = await services.card.update({ cardId: card.id, columnId: initial.id, subtask: { action: 'toggle', id: '16fbac08-c906-4fa0-9648-48b6be9cf8e8', completed: true } }, user.id);
    assert.equal(toggled.card.subtasks.find(task => task.title === 'Verificar QA')?.completed, true);
    assert.equal(toggled.card.status, 'pendiente', 'checklist completion must not close the parent');
    await services.card.update({ cardId: card.id, columnId: initial.id, status: 'completada' }, user.id);
    const summary = await request(`/reports/groups/${group.id}/statistics`);
    assert.equal(summary.data.totals.completed, 1, 'the workspace summary uses the same completion rule as the board');
    assert.equal(summary.data.overview.completedThisWeek, 1);
    assert.ok(summary.data.overview.boards >= 1);
    let { data: stats } = await request(`/reports/boards/${started.boardId}/statistics`);
    assert.deepEqual(stats.totals, { created: 1, completed: 1, pending: 0, overdue: 0 });
    assert.equal(stats.completed[0].id, card.id);
    assert.ok(stats.completed[0].completedAt);
    await services.card.update({ cardId: card.id, columnId: finished.id }, user.id);
    assert.equal(stats.totals.created, 1); assert.equal(stats.totals.completed, 1); assert.equal(stats.totals.overdue, 0);
    assert.equal(stats.users[0].completed, 1);
    const second = await request('/cardPB', 'POST', { groupId: group.id, title: 'Pendiente QA', assignedTo: user.id, dueDate: '2020-01-01' }, token, 201);
    await request(`/sprints/cards/${second.id}/move`, 'PUT', { sprintId: sprint.id });
    await request(`/sprints/${sprint.id}/status`, 'PATCH', { status: 'completado' });
    assert.equal((await CardPBModel.findById(second.id))?.sprintId, null);
    assert.equal((await CardPBModel.findById(second.id))?.dueDate, undefined);
    assert.equal((await CardPBModel.findById(issue.id))?.sprintId?.toString(), sprint.id);
    await request('/cardPB/reorder', 'POST', { groupId: group.id, sprintId: null, ids: [second.id] }, token, 204);
    ({ data: stats } = await request(`/reports/boards/${started.boardId}/statistics`));
    assert.deepEqual(stats.totals, { created: 1, completed: 1, pending: 0, overdue: 0 });
    await request(`/sprints/cards/${second.id}/export`, 'POST', { columnId: initial.id });
    ({ data: stats } = await request(`/reports/boards/${started.boardId}/statistics`));
    assert.deepEqual(stats.totals, { created: 2, completed: 1, pending: 1, overdue: 0 });
    await request(`/cardPB/${second.id}`, 'PATCH', { assignedTo: null });
    ({ data: stats } = await request(`/reports/boards/${started.boardId}/statistics`));
    assert.equal(stats.unassigned.created, 1);
    assert.equal(stats.totals.overdue, 0);
    const completed = await request(`/reports/groups/${group.id}/completed`);
    assert.deepEqual(completed.data.map((activity: { id: string }) => activity.id), [card.id]);
    const personal = await request(`/reports/users/${user.id}`);
    assert.equal(personal.data.completed, 1);
    await request(`/reports/users/${user.id}`, 'GET', undefined, outsideToken, 403);
    const details = await services.board.findBoardById(started.boardId, user.id);
    assert.equal(details.columns.flatMap(c => c.cards).find(c => c.id === card.id)?.subtasks.find(task => task.title === 'Verificar QA')?.completed, true);
    assert.equal(details.sprintId, sprint.id);
    assert.equal(details.sprintCompleted, true);
    const native = await CardModel.create({
      columnId: initial.id, title: 'Pendiente creado en el tablero', status: 'en_progreso', priority: 'alta',
      assignedTo: collaborator._id,
      subtasks: [{ id: '2f5dc485-0a56-4d18-a725-f667ab71ea49', title: 'Prueba parcial', completed: true }],
      files: [{ path: filePath, fileName: 'test.pdf', url: 'https://example.test/integration-test.pdf' }],
    });
    const manualCarryoverPath = `/sprints/${sprint.id}/carryover`;
    await request(manualCarryoverPath, 'GET', undefined, outsideToken, 403);
    assert.equal((await request(manualCarryoverPath)).pendingCount, 2);
    const nextSprint = { name: 'Continuación QA', startDate: '2090-12-01', endDate: '2090-12-15' };
    await request(manualCarryoverPath, 'POST', { mode: 'new', sprint: { ...nextSprint, endDate: '2090-10-01' } }, token, 400);
    const createdCarryover = await request(manualCarryoverPath, 'POST', { mode: 'new', sprint: nextSprint }, collaboratorToken);
    assert.equal(createdCarryover.count, 2);
    assert.equal(createdCarryover.sprint.status, 'planificado');
    const pendingCopies = await CardPBModel.find({ sprintId: createdCarryover.sprint.id });
    assert.deepEqual(pendingCopies.map(item => item.title).sort(), [native.title, second.title].sort());
    const nativeCopy = pendingCopies.find(item => item.title === native.title);
    assert.equal(nativeCopy?.status, 'en_progreso');
    assert.equal(nativeCopy?.priority, 'alta');
    assert.equal(nativeCopy?.assignedTo?.toString(), collaborator.id);
    assert.equal(nativeCopy?.startDate?.toISOString(), createdCarryover.sprint.startDate);
    assert.equal(nativeCopy?.dueDate?.toISOString(), createdCarryover.sprint.endDate);
    assert.equal(nativeCopy?.subtasks[0].completed, true);
    assert.equal(nativeCopy?.files[0].path, filePath);
    assert.ok(await CardModel.exists({ _id: native._id, columnId: initial.id }));
    assert.equal((await request(manualCarryoverPath)).exportedCount, 2);
    await request(manualCarryoverPath, 'POST', { mode: 'new', sprint: nextSprint }, token, 409);
    assert.equal(await SprintModel.countDocuments({ name: nextSprint.name }), 1);
    await request(`/sprints/${sprint.id}`, 'DELETE', undefined, outsideToken, 403);
    await request(`/sprints/${sprint.id}`, 'DELETE', undefined, token, 204);
    assert.equal(await SprintModel.findById(sprint.id), null);
    assert.equal((await CardPBModel.findById(issue.id))?.sprintId, null);
    assert.equal((await CardPBModel.findById(issue.id))?.status, 'completada');
    assert.equal(await CardModel.countDocuments({ sourceBacklogId: issue.id }), 1);
    const existingBoardSprint = await request('/sprints', 'POST', {
      groupId: group.id, name: 'Sprint en tablero existente', startDate: '2090-01-01', endDate: '2090-01-31',
    }, collaboratorToken, 201);
    const existingBoardIssue = await request('/cardPB', 'POST', {
      groupId: group.id, sprintId: existingBoardSprint.id, title: 'Tarjeta para el tablero existente',
    }, collaboratorToken, 201);
    await request(`/sprints/${existingBoardSprint.id}/status`, 'PATCH', {
      status: 'activo', columnId: generalBoard.data.columns[0].id,
    }, collaboratorToken, 400);
    const boardCount = await BoardModel.countDocuments({ groupId: group._id });
    const activeExisting = await request(`/sprints/${existingBoardSprint.id}/status`, 'PATCH', {
      status: 'activo', columnId: todo.id,
    }, collaboratorToken);
    assert.equal(activeExisting.status, 'activo');
    assert.equal(activeExisting.boardId, board.id);
    assert.equal((await CardModel.findOne({ sourceBacklogId: existingBoardIssue.id }))?.columnId.toString(), todo.id);
    assert.equal(await BoardModel.countDocuments({ groupId: group._id }), boardCount);
    const savedActive = (await request(`/sprints/group/${group.id}`)).find((item: { id: string }) => item.id === existingBoardSprint.id);
    assert.equal(savedActive.status, 'activo');
    assert.equal(savedActive.boardId, board.id);
    const activeCarryoverPath = `/sprints/${existingBoardSprint.id}/carryover`;
    await request(activeCarryoverPath, 'GET', undefined, collaboratorToken, 409);
    const deadline = new Date(Date.now() - 1000);
    await SprintModel.updateOne({ _id: existingBoardSprint.id }, { $set: { endDate: deadline } });
    const linked = await CardModel.findOne({ sourceBacklogId: existingBoardIssue.id });
    assert.ok(linked);
    const expired = /venció.+solo lectura/;
    await assert.rejects(() => services.column.create({ boardId: board.id, name: 'Nueva columna' }, user.id), expired);
    await assert.rejects(() => services.column.update({ columnId: todo.id, name: 'Renombrada' }, user.id), expired);
    await assert.rejects(() => services.column.delete(todo.id, user.id), expired);
    await assert.rejects(() => services.card.create({ title: 'Nueva tarjeta', description: '', columnId: todo.id, priority: 'media' }, user.id), expired);
    const otherColumn = await ColumnModel.findOne({ boardId: board._id, name: 'Hecho' });
    assert.ok(otherColumn);
    await assert.rejects(() => services.card.update({ cardId: linked.id, columnId: otherColumn.id, title: 'Mover o editar' }, user.id), expired);
    await assert.rejects(() => services.card.delete(linked.id, user.id), expired);
    await assert.rejects(() => services.comment.create({ cardId: linked.id, name: 'Comentario', description: 'Editar' }, user.id), expired);
    await request('/cardPB', 'POST', { groupId: group.id, sprintId: existingBoardSprint.id, title: 'Tarjeta fuera de plazo' }, collaboratorToken, 409);
    await request(`/cardPB/${existingBoardIssue.id}`, 'PATCH', { title: 'Editar fuera de plazo' }, collaboratorToken, 409);
    await request(`/sprints/cards/${existingBoardIssue.id}/move`, 'PUT', { sprintId: null }, collaboratorToken, 409);
    await request(`/sprints/${existingBoardSprint.id}`, 'DELETE', undefined, token, 409);
    const expiredPlanning = await request(`/cardPB/group/${group.id}/planning`);
    assert.equal(expiredPlanning.sprints.find((item: { id: string }) => item.id === existingBoardSprint.id)?.status, 'completado');
    assert.equal((await SprintModel.findById(existingBoardSprint.id))?.status, 'completado');
    assert.equal((await CardPBModel.findById(existingBoardIssue.id))?.sprintId?.toString(), existingBoardSprint.id);
    assert.equal((await CardModel.findById(linked.id))?.columnId.toString(), todo.id);
    assert.equal((await services.board.findBoardById(board.id, collaborator.id)).sprintEndDate, deadline.toISOString());
    const activeTarget = await request(`/sprints/${createdCarryover.sprint.id}/status`, 'PATCH', { status: 'activo' }, collaboratorToken);
    const otherGroupSprint = await request('/sprints', 'POST', { ...nextSprint, groupId: software.data.id }, token, 201);
    await request(activeCarryoverPath, 'POST', { mode: 'existing', sprintId: otherGroupSprint.id }, token, 400);
    const choices = await request(activeCarryoverPath, 'GET', undefined, collaboratorToken);
    assert.equal(choices.pendingCount, 1);
    assert.deepEqual(choices.destinations.map((item: { id: string }) => item.id), [activeTarget.id]);
    const carriedToActive = await request(activeCarryoverPath, 'POST', { mode: 'existing', sprintId: activeTarget.id }, collaboratorToken);
    assert.equal(carriedToActive.count, 1);
    const targetIssue = await CardPBModel.findOne({ sprintId: activeTarget.id, title: existingBoardIssue.title });
    assert.ok(targetIssue);
    const targetCard = await CardModel.findOne({ sourceBacklogId: targetIssue._id });
    const activeTargetBoard = await services.board.findBoardById(activeTarget.boardId, user.id);
    assert.equal(targetCard?.columnId.toString(), activeTargetBoard.columns[0].id);
    assert.equal(targetCard?.dueDate?.toISOString(), activeTarget.endDate);
    assert.equal((await CardModel.findById(linked.id))?.columnId.toString(), todo.id);
    await request(activeCarryoverPath, 'POST', { mode: 'existing', sprintId: activeTarget.id }, token, 409);

    const sent = new Map<string, { email: string; code: string }>();
    services.passwordEmail.assertConfigured = () => {};
    services.passwordEmail.send = async (email, code, requestId) => { sent.set(requestId, { email, code }); };
    const otpUser = await UserModel.create({
      name: 'QA OTP', email: 'qa-otp@example.test', document: 'qa-code', passwordHash: await bcrypt.hash('original123', 4),
    });
    const otpToken = jwt.sign({ userId: otpUser.id }, process.env.JWT_SECRET!);
    const accountPath = `/users/${otpUser.id}`;
    await request(accountPath, 'PUT', { password: 'first123' }, otpToken, 400);
    await request(accountPath, 'PUT', { email: 'changed@example.test' }, otpToken, 400);
    const profileCode = await request('/auth/password/change/code', 'POST', { email: 'ignored@example.test' }, otpToken, 202);
    const profileMessage = sent.get(profileCode.requestId);
    assert.equal(profileMessage?.email, otpUser.email);
    assert.ok(profileMessage?.code);
    const wrong = profileMessage.code === '000000' ? '000001' : '000000';
    await request(accountPath, 'PUT', { password: 'first123', requestId: profileCode.requestId, code: wrong }, otpToken, 400);
    assert.ok(await bcrypt.compare('original123', (await UserModel.findById(otpUser.id))!.passwordHash));
    await request(accountPath, 'PUT', { password: 'first123', requestId: profileCode.requestId, code: profileMessage.code }, otpToken);
    await request('/users/me', 'GET', undefined, otpToken, 401);
    const firstLogin = await request('/auth/login', 'POST', { email: otpUser.email, password: 'first123' }, '');
    await UserModel.updateOne({ _id: otpUser._id }, { $unset: { passwordChallengeRequestedAt: 1 } });
    const unknown = await request('/auth/password/recovery/code', 'POST', { email: 'unknown@example.test' }, '', 202);
    const recovery = await request('/auth/password/recovery/code', 'POST', { email: otpUser.email }, '', 202);
    assert.equal(typeof unknown.requestId, 'string');
    assert.equal(sent.has(unknown.requestId), false);
    const recoveryCode = sent.get(recovery.requestId)?.code;
    assert.ok(recoveryCode);
    await request(accountPath, 'PUT', { password: 'second123', requestId: recovery.requestId, code: recoveryCode }, firstLogin.token, 400);
    const reset = { email: otpUser.email, password: 'second123', requestId: recovery.requestId, code: recoveryCode };
    await request('/auth/password/recovery/confirm', 'POST', reset, '', 204);
    await request('/auth/password/recovery/confirm', 'POST', reset, '', 400);
    await request('/users/me', 'GET', undefined, firstLogin.token, 401);
    await request('/auth/login', 'POST', { email: otpUser.email, password: 'first123' }, '', 401);
    const secondLogin = await request('/auth/login', 'POST', { email: otpUser.email, password: 'second123' }, '');

    const registration = { name: 'QA Verificado', email: 'qa-verified@example.test', document: 'verified-doc', password: 'signup123' };
    await request('/auth/register', 'POST', registration, '', 400);
    await request('/auth/register/code', 'POST', { email: 'sin-arroba' }, '', 400);
    const registrationChallenge = await request('/auth/register/code', 'POST', { email: registration.email }, '', 202);
    const registrationMessage = sent.get(registrationChallenge.requestId);
    assert.equal(registrationMessage?.email, registration.email);
    assert.ok(registrationMessage?.code);
    assert.equal(await UserModel.findOne({ email: registration.email }), null);
    const registrationProof = { requestId: registrationChallenge.requestId, code: registrationMessage.code };
    await request('/auth/register', 'POST', { ...registration, email: 'qa-other@example.test', ...registrationProof }, '', 400);
    const wrongRegistrationCode = registrationMessage.code === '000000' ? '000001' : '000000';
    await request('/auth/register', 'POST', { ...registration, ...registrationProof, code: wrongRegistrationCode }, '', 400);
    await request('/auth/register', 'POST', { ...registration, ...registrationProof }, '', 201);
    await request('/auth/register', 'POST', { ...registration, ...registrationProof }, '', 400);
    await request('/auth/login', 'POST', { email: registration.email, password: registration.password }, '');

    await UserModel.updateOne({ _id: otpUser._id }, { $unset: { passwordChallengeRequestedAt: 1 } });
    const currentChallenge = await request('/auth/password/change/code', 'POST', {}, secondLogin.token, 202);
    const currentCode = sent.get(currentChallenge.requestId)?.code;
    assert.ok(currentCode);
    const oldProof = { requestId: currentChallenge.requestId, code: currentCode };
    const newEmail = 'qa-new-address@example.test';
    await request(accountPath, 'PUT', { ...oldProof, email: newEmail }, secondLogin.token, 400);
    assert.equal((await UserModel.findById(otpUser.id))?.email, otpUser.email);
    const newChallenge = await request('/auth/email/change/code', 'POST', { ...oldProof, email: newEmail }, secondLogin.token, 202);
    const newMessage = sent.get(newChallenge.requestId);
    assert.equal(newMessage?.email, newEmail);
    assert.ok(newMessage?.code);
    const emailProof = { ...oldProof, emailRequestId: newChallenge.requestId, emailCode: newMessage.code };
    await request(accountPath, 'PUT', { ...emailProof, email: 'qa-wrong-address@example.test' }, secondLogin.token, 400);
    await request(accountPath, 'PUT', { ...emailProof, email: newEmail }, secondLogin.token);
    assert.equal((await UserModel.findById(otpUser.id))?.email, newEmail);
    await request('/users/me', 'GET', undefined, secondLogin.token, 401);
    await request('/auth/login', 'POST', { email: newEmail, password: 'second123' }, '');

    console.log('PASS: MongoDB + HTTP (planning, sprint expiration, member search, password OTP, verified registration and email changes)');
  } finally {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === databaseName && databaseName.startsWith('sprinthub_codex_test_')) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    io.close(); server.close();
  }
}
main().then(() => process.exit(0)).catch(error => { console.error(error instanceof Error ? error.message : 'Integration failed'); process.exit(1); });
