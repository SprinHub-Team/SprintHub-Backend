import type { Types } from 'mongoose';
import { ICard } from '../../models/Card';

export type GroupPerformanceResponse = {
  created: number;
  completed: number;
  overdue: number;
  pending: number;
};

export type UserPerformanceResponse = GroupPerformanceResponse & {
  userId: string;
};

export type GroupStatisticsResponse = {
  totals: GroupPerformanceResponse;
  unassigned: GroupPerformanceResponse;
  users: (GroupPerformanceResponse & { id: string; name: string; profilePicture: string })[];
  generatedAt: string;
};

<<<<<<< HEAD
export type WorkspaceStatisticsResponse = GroupStatisticsResponse & {
  overview: {
    boards: number;
    expiredBoards: number;
    inProgress: number;
    completedThisWeek: number;
    dueThisWeek: number;
    upcoming: { id: string; title: string; boardId: string; board: string; dueAt: string }[];
  };
};

=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
export type BoardStatisticsResponse = GroupStatisticsResponse & { completed: CompletedActivityResponse[] };

export type CompletedCard = Omit<ICard, 'assignedTo' | 'dueDate' | 'createdAt'> & {
  assignedTo?: Types.ObjectId | string | null;
  dueDate?: Date | string | null;
  createdAt?: Date | string | null;
};

export type CompletedActivityResponse = {
  id: string;
  title: string;
  description: string;
  columnId: string;
  assignedTo: string | null;
  dueDate: string | null;
  priority: 'alta' | 'media' | 'baja';
  files: { fileName: string; url: string; path: string }[];
  createdAt: string | null;
  completedAt: string | null;
};
