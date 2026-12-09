import { GroupDetailsResponse, GroupResponse, GroupWithDetailsResponse } from "../dtos/response/groupResponseDto";
import { IGroup } from "../models/Group";
import { profilePictureUrl } from '../utils/profilePicture';

export class GroupMapper {

  public static toResponse(group: Omit<IGroup, 'members'>): GroupResponse {
    return {
      id: group._id.toString(),
      name: group.name,
      description: group.description || '',
      projectType: group.projectType ?? 'software',
      githubEnabled: group.projectType === 'software',
      profilePicture: group.profilePicture?.url || '',
    };
  }


  public static toDetailsResponse(group: GroupWithDetailsResponse, viewerId?: string): GroupDetailsResponse {
    const canManageMembers = group.members.some(member => member.role === 'admin' && member.user?._id.toString() === viewerId);
    return {
      ...GroupMapper.toResponse(group),
      ...(canManageMembers && {
        pendingInvitations: (group.invitations ?? [])
          .filter(invitation => !invitation.resolvedAt && invitation.expiresAt.getTime() > Date.now())
          .map(invitation => ({ id: invitation._id.toString(), email: invitation.email, role: invitation.role, status: false as const })),
      }),
      members: (group.members || []).filter(member => member.user).map(member => ({
        id: member.user._id.toString(),
        name: member.user.name,
        email: member.user.email,
        profilePicture: profilePictureUrl(member.user.profilePicture),
        role: member.role,
      })),
    };
  }
}
