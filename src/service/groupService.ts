import { profilePictureUrl } from '../utils/profilePicture';
import { GroupRepository } from '../repository/groupRepository';
import { UserRepository } from '../repository/userRepository';
import AppError from '../errors/AppError';
import { GroupDetailsResponse, GroupResponse } from '../dtos/response/groupResponseDto';
import { GroupMapper } from '../mappers/groupMapper';
import { AddGroupMemberInput, CreateGroupInput, RemoveGroupMemberInput, UpdateGroupInput, UpdateGroupMemberRoleInput } from '../dtos/input/groupInputDto';
import CloudinaryStorageService from './storage/cloudinaryStorageService';
import { BoardRepository } from '../repository/boardRepository';
import type { CardPBRepository } from '../repository/cardPBRepository';
import type SupabaseStorageService from './storage/supabaseStorageService';
import { createHash, randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import type { GroupInvitation } from '../models/Group';
import type { RespondToGroupInvitationInput } from '../dtos/input/groupInputDto';
import type { PasswordEmailService } from './passwordEmailService';
import { groupInvitationEmail } from '../utils/groupInvitationEmail';

const invitationLifetime = 7 * 24 * 60 * 60 * 1000;
const hashInvitationToken = (token: string) => createHash('sha256').update(token).digest('hex');

export class GroupService {
  constructor(
    private readonly groupRepository: GroupRepository,
    private readonly userRepository: UserRepository,
    private readonly boardRepository: BoardRepository,
    private readonly cloudinaryService: CloudinaryStorageService,
    private readonly cardPBRepository: CardPBRepository,
    private readonly supabaseStorageService: SupabaseStorageService,
    private readonly mail: PasswordEmailService,
  ) {}

    async getGroupsForUser(userId: string): Promise<GroupDetailsResponse[]> {
      
    const userExists = await this.userRepository.existById(userId);
    if (!userExists) throw new AppError('Usuario no encontrado', 404);

    const groups = await this.groupRepository.findByUserId(userId);
      
    return groups.map(group => GroupMapper.toDetailsResponse(group, userId));

  }

  async getGroupById(groupId: string, userId: string): Promise<GroupDetailsResponse> {

    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      groupId,
      userId,
      ['admin', 'collaborator'],
      );

    if(!hasPermission){
          throw new AppError('El usuario no tiene permiso para realizar esta acción o el grupo no existe', 403);
    }

    const group = await this.groupRepository.findById(groupId);
    if (!group) throw new AppError('El grupo buscado no existe', 404);

    return GroupMapper.toDetailsResponse(group, userId);

  }

  async createGroup(data: CreateGroupInput, userId: string): Promise<GroupResponse> {

    let profilePicture = undefined;

    if(data.filePicture){
      profilePicture = await this.cloudinaryService.upload({...data.filePicture, path: 'GroupImages' });
    }

    try{
      
      const group = await this.groupRepository.create({
        name: data.name,
        description: data.description,
        projectType: data.projectType,
        ...(profilePicture && { profilePicture }),
      }, userId);
      return GroupMapper.toResponse(group);

    }catch(error: unknown){

      if(profilePicture){
        await this.cloudinaryService.delete(profilePicture.path);
      }

      throw new AppError('No se ha podido crear el grupo.', 400);
    }

  }

 async updateGroup(data: UpdateGroupInput, userId: string): Promise<GroupDetailsResponse> {

    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      data.groupId,
      userId,
      ['admin']
    );

    if (!hasPermission) {
      throw new AppError('El usuario no tiene permiso para realizar esta acción o el grupo no existe', 403);
    }

    let profilePicture = undefined;
    let currentPhotoPath: string | undefined | null = undefined;

    if (data.filePicture) {
      const currentGroup = await this.groupRepository.findById(data.groupId);
      currentPhotoPath = currentGroup?.profilePicture?.path;

      profilePicture = await this.cloudinaryService.upload({
        ...data.filePicture,
        path: 'GroupImages'
      });
    }

    const group = await this.groupRepository.update(data.groupId, {name: data.name, description: data.description, ...(profilePicture && { profilePicture }) });

    if (!group) {
      
      if (profilePicture) {
        await this.cloudinaryService.delete(profilePicture.path);
      }

      throw new AppError('No se ha podido actualizar el grupo o el grupo no existe', 404);
    }

    if (currentPhotoPath) {
      this.cloudinaryService.delete(currentPhotoPath).catch((err) => {
        console.error(err);
      });
    }

    return GroupMapper.toDetailsResponse(group, userId);
  }


  async deleteGroup(groupId: string, userId: string): Promise<void> {

    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      groupId,
      userId,
      ['admin'],
      );

    if(!hasPermission){
          throw new AppError('El usuario no tiene permiso para realizar esta acción o el grupo no existe', 403);
    }

    const currentGroup = await this.groupRepository.findById(groupId);
    const currentPhotoPath = currentGroup?.profilePicture?.path;

    const [boardFiles, backlogFiles] = await Promise.all([
      this.boardRepository.getCardFilesPathByGroupId(groupId),
      this.cardPBRepository.getFilePathsByGroupId(groupId),
    ]);

    const isDeleted = await this.groupRepository.delete(groupId);

    if(!isDeleted){
      throw new AppError('No se ha podido eliminar el grupo', 400);
    }

    await this.supabaseStorageService.deleteUnreferencedCardFiles([...boardFiles, ...backlogFiles]);

    if(currentPhotoPath){
      await this.cloudinaryService.delete(currentPhotoPath);
    }

  }

  async searchMemberCandidates(groupId: string, query: string, userId: string) {
    if (!(await this.groupRepository.isMemberAndRoleValid(groupId, userId, ['admin']))) {
      throw new AppError('Solo un administrador del grupo puede buscar miembros', 403);
    }
    const group = await this.groupRepository.findById(groupId);
    if (!group) throw new AppError('Grupo no encontrado', 404);
    const candidates = await this.userRepository.findCandidates(
      query, group.members.flatMap(member => member.user ? [member.user._id.toString()] : []),
    );
    return candidates.map(user => ({
      id: user._id.toString(), name: user.name, email: user.email,
      profilePicture: profilePictureUrl(user.profilePicture),
    }));
  }

  async inviteMember(data: AddGroupMemberInput, userId: string): Promise<GroupDetailsResponse> {

    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      data.groupId,
      userId,
      ['admin'],
      );

    if(!hasPermission){
          throw new AppError('El usuario no tiene permiso para realizar esta acción o el grupo no existe', 403);
    }

    const user = await this.userRepository.findByEmail(data.email);
    if (!user) throw new AppError('El usuario relacionado no existe', 404);

    const alreadyMember = await this.groupRepository.isMember(
      data.groupId,
      user._id.toString(),
    );
    if (alreadyMember)
      throw new AppError('El usuario ya pertenece al grupo', 409);

    const group = await this.groupRepository.findById(data.groupId);
    if (!group) throw new AppError('Grupo no encontrado', 404);

    const token = randomBytes(32).toString('hex');
    const invitation: GroupInvitation = {
      _id: new Types.ObjectId(),
      user: user._id,
      email: user.email,
      role: data.role,
      invitedBy: new Types.ObjectId(userId),
      secretHash: hashInvitationToken(token),
      status: false,
      expiresAt: new Date(Date.now() + invitationLifetime),
    };
    const message = groupInvitationEmail(data.groupId, group.name, invitation, token);
    if (!(await this.groupRepository.createInvitation(data.groupId, invitation))) {
      throw new AppError('No se pudo crear la invitación. Es posible que ya esté pendiente o que la persona pertenezca al grupo.', 409);
    }
    try {
      await this.mail.sendMessage(message);
    } catch (error) {
      await this.groupRepository.discardInvitation(data.groupId, invitation);
      throw error;
    }
    return this.getGroupById(data.groupId, userId);
  }

  async respondToInvitation(groupId: string, data: RespondToGroupInvitationInput) {
    const [id, email] = data.invitation;
    const invitation = await this.groupRepository.findInvitation(groupId, id, email, hashInvitationToken(data.token));
    if (!invitation) throw new AppError('La invitación no es válida o ya venció.', 404);
    if (invitation.resolvedAt) {
      if (invitation.status === data.accept) return { accepted: invitation.status };
      throw new AppError('Esta invitación ya fue respondida.', 409);
    }

    if (data.accept) {
      const account = await this.userRepository.findByEmail(email);
      if (!account || !account._id.equals(invitation.user)) {
        throw new AppError('El correo ya no está asociado a la cuenta invitada.', 409);
      }
    }
    if (!(await this.groupRepository.resolveInvitation(groupId, invitation, data.accept))) {
      throw new AppError('La invitación ya fue respondida o dejó de estar disponible.', 409);
    }
    return { accepted: data.accept };
  }

  async removeMember(data: RemoveGroupMemberInput, userId: string): Promise<GroupDetailsResponse> {

    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      data.groupId,
      userId,
      ['admin'],
      );

    if(!hasPermission){
          throw new AppError('El usuario no tiene permiso para realizar esta acción o el grupo no existe', 403);
    }

    const isMember = await this.groupRepository.isMember(data.groupId, data.userId);
    if (!isMember) throw new AppError('El usuario no pertenece al grupo', 404);

    const group = await this.groupRepository.removeMember(data.groupId, data.userId);

    if(!group){
      throw new AppError('No se ha podido remover el miembro del grupo o el grupo no existe', 404);
    }

    return GroupMapper.toDetailsResponse(group, userId);
  }

  async updateMemberRole(data: UpdateGroupMemberRoleInput, userId: string): Promise<GroupDetailsResponse> {

    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      data.groupId,
      userId,
      ['admin'],
      );

    if(!hasPermission){
          throw new AppError('El usuario no tiene permiso para realizar esta acción o el grupo no existe', 403);
    }

    const isMember = await this.groupRepository.isMember(data.groupId, data.userId);
    if (!isMember) throw new AppError('El usuario no pertenece al grupo', 404);

    const group = await this.groupRepository.updateMemberRole(data.groupId, data.userId, data.role);

    if(!group){
      throw new AppError('No se ha podido actualizar el miembro del grupo o el grupo no existe', 404);
    }

    return GroupMapper.toDetailsResponse(group, userId);

  }

}
