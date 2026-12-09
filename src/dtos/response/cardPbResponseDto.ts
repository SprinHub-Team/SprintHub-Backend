import { ICardPB } from '../../models/CardPB';
import { CardDetailsResponse } from './cardResponseDto';
import { UserReference } from './userResponseDto';

export type CardPbWithUser = Omit<ICardPB, 'assignedTo'> & {
  assignedTo: UserReference | null;
};

export type CardPbResponse = Omit<CardDetailsResponse, 'columnId' | 'comments'> & {
  rank: number;
  groupId: string;
  sprintId: string | null;
  createdAt: string;
  updatedAt: string;
};
