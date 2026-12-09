import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import { GroupService } from '../service/groupService';
import { githubCommitInput, githubHistoryInput, githubPageInput, githubRepositoryInput, type GitHubRepositoryService } from '../service/githubRepositoryService';
import { mongoIdSchema } from '../utils/idValidator';
import { addGroupMemberInputSchema, createGroupInputSchema, removeGroupMemberInputSchema, respondToGroupInvitationSchema, updateGroupInputSchema, updateGroupMemberRoleInputSchema } from '../dtos/input/groupInputDto';

export class GroupController {
  constructor(
    private readonly groupService: GroupService,
    private readonly githubService: GitHubRepositoryService,
  ) {}

  async getGitHub(req: Request, res: Response, next: NextFunction) {
    try {
      const groupId = mongoIdSchema.parse(req.params.id);
      res.json({ data: await this.githubService.get(groupId, req.user.userId) });
    } catch (error) { next(error); }
  }

  async linkGitHub(req: Request, res: Response, next: NextFunction) {
    try {
      const groupId = mongoIdSchema.parse(req.params.id);
      const { repository } = githubRepositoryInput.parse(req.body);
      res.json({ data: await this.githubService.link(groupId, req.user.userId, repository) });
    } catch (error) { next(error); }
  }

  async unlinkGitHub(req: Request, res: Response, next: NextFunction) {
    try {
      const groupId = mongoIdSchema.parse(req.params.id);
      await this.githubService.unlink(groupId, req.user.userId);
      res.status(204).end();
    } catch (error) { next(error); }
  }

  async gitHubBranches(req: Request, res: Response, next: NextFunction) {
    try {
      const groupId = mongoIdSchema.parse(req.params.id);
      res.json({ data: await this.githubService.branches(groupId, req.user.userId, githubPageInput.parse(req.query.page)) });
    } catch (error) { next(error); }
  }

  async gitHubHistory(req: Request, res: Response, next: NextFunction) {
    try {
      const groupId = mongoIdSchema.parse(req.params.id);
      res.json({ data: await this.githubService.history(groupId, req.user.userId, githubHistoryInput.parse(req.query)) });
    } catch (error) { next(error); }
  }

  async gitHubCommit(req: Request, res: Response, next: NextFunction) {
    try {
      const groupId = mongoIdSchema.parse(req.params.id);
      res.json({ data: await this.githubService.detail(groupId, req.user.userId, githubCommitInput.parse(req.params.sha)) });
    } catch (error) { next(error); }
  }

    async getMyGroups(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {

      const userId = req.user.userId;

      const groups = await this.groupService.getGroupsForUser(userId);

      return res.status(200).json({
        data: groups,
      });
    } catch (error) {
      next(error);
    }
  }

  async getGroupById(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {
      const groupId = mongoIdSchema.parse(req.params.id);

      const userId = req.user.userId;

      const group = await this.groupService.getGroupById(groupId, userId);

      return res.status(200).json({
        data: group,
      });
    } catch (error) {
      next(error);
    }
  }

  async createGroup(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {

      const userId = req.user.userId;

      const file = req.file 
      ? { fileName: req.file.originalname, buffer: req.file.buffer}
      : undefined;

      const data = await createGroupInputSchema.parseAsync({...req.body, ...(file && {filePicture: file})} );

      const group = await this.groupService.createGroup(
        data,
        userId
      );

      return res.status(201).json({
        data: group,
      });

    } catch (error) {
      next(error);
    }
  }
  
  async updateGroup(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {
      const groupId = mongoIdSchema.parse(req.params.id);
      const userId = req.user.userId;
      const file = req.file 
      ? { fileName: req.file.originalname, buffer: req.file.buffer}
      : undefined;

      const data = await updateGroupInputSchema.parseAsync({...req.body, groupId, ...(file && {filePicture: file})});
      const updatedGroup = await this.groupService.updateGroup(data, userId);

      return res.status(200).json({
        data: updatedGroup,
        message: 'Grupo actualizado exitosamente',
      });

    } catch (error) {
      next(error);
    }
  }

  async deleteGroup(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {

      const groupId = mongoIdSchema.parse(req.params.id);
      const userId = req.user.userId;

      await this.groupService.deleteGroup(groupId, userId);

      return res.status(200).json({
        message: 'Grupo eliminado exitosamente',
      });

    } catch (error) {
      next(error);
    }
  }

  async searchMemberCandidates(req: Request, res: Response, next: NextFunction) {
    try {
      const groupId = mongoIdSchema.parse(req.params.groupId);
      const query = z.string().trim().min(3).max(100).parse(req.query.q);
      res.json({ data: await this.groupService.searchMemberCandidates(groupId, query, req.user.userId) });
    } catch (error) { next(error); }
  }

  async inviteMember(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {

      const userId = req.user.userId;

      const groupId = mongoIdSchema.parse(req.params.groupId);
      const data = addGroupMemberInputSchema.parse({...req.body, groupId});

      const group = await this.groupService.inviteMember(data, userId);

      return res.status(201).json({
        data: group,
      });
    } catch (error) {
      next(error);
    }
  }

  async respondToInvitation(req: Request, res: Response, next: NextFunction) {
    try {
      const groupId = mongoIdSchema.parse(req.params.groupId);
      const data = respondToGroupInvitationSchema.parse(req.body);
      res.json({ data: await this.groupService.respondToInvitation(groupId, data) });
    } catch (error) {
      next(error);
    }
  }

  async updateMemberRole(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {

      const currentUserId = req.user.userId;

      const groupId = mongoIdSchema.parse(req.params.id);
      const userId = mongoIdSchema.parse(req.params.userId);
      const role = req.body.role;
      const data = updateGroupMemberRoleInputSchema.parse({groupId, userId, role});

      const updatedGroup = await this.groupService.updateMemberRole(data, currentUserId);

      return res.status(200).json({
        data: updatedGroup,
      });
    } catch (error) {
      next(error);
    }
  }

  async removeMember(
    req: Request,
    res: Response,
    next: NextFunction,
  ) {
    try {

      const currentUserId = req.user.userId;

      const groupId = mongoIdSchema.parse(req.params.id);
      const userId = mongoIdSchema.parse(req.params.userId);
      const data = removeGroupMemberInputSchema.parse({groupId, userId})

      const updatedGroup = await this.groupService.removeMember(data, currentUserId);

      return res.status(200).json({
        data: updatedGroup,
      });
    } catch (error) {
      next(error);
    }
  }

}
