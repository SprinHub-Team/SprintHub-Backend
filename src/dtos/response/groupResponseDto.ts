import { IGroup } from '../../models/Group';
import { UserReference } from './userResponseDto';

export type GroupWithDetailsResponse = Omit<IGroup, 'members'> & {
  members: {
    user: UserReference;
    role: 'admin' | 'collaborator';
  }[];
};

export type GroupResponse = {
  id: string;
  name: string;
  description: string;
  projectType: IGroup['projectType'];
  githubEnabled: boolean;
  profilePicture: string;
};

export type GroupDetailsResponse = GroupResponse & {
  pendingInvitations?: { id: string; email: string; role: 'admin' | 'collaborator'; status: false }[];
  members: {
    id: string;
    name: string;
    email: string;
    profilePicture: string;
    role: 'admin' | 'collaborator';
  }[];
};
