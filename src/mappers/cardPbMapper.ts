import { CardPbResponse, CardPbWithUser } from '../dtos/response/cardPbResponseDto';
import type { ISprint } from '../models/Sprint';
import { CardMapper } from './cardMapper';

export class CardPbMapper {
  public static toResponse(card: CardPbWithUser, sprint?: Pick<ISprint, 'startDate' | 'endDate'> | null): CardPbResponse {
    return {
      ...CardMapper.toCardFields({
        ...card,
        startDate: sprint?.startDate,
        dueDate: sprint?.endDate,
      }),
      rank: card.rank ?? 0,
      groupId: card.groupId.toString(),
      sprintId: card.sprintId?.toString() ?? null,
      createdAt: card.createdAt?.toISOString() ?? new Date(0).toISOString(),
      updatedAt: card.updatedAt?.toISOString() ?? new Date(0).toISOString(),
    };
  }
}
