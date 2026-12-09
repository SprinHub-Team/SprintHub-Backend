import { CardDetailsResponse, CardWithDetails } from "../dtos/response/cardResponseDto";
import { CommentMapper } from "./commentMapper";
import { profilePictureUrl } from '../utils/profilePicture';
type CardFields = Pick<CardWithDetails,
  '_id' | 'title' | 'status' | 'completedAt' | 'subtasks' | 'description' | 'priority' |
  'startDate' | 'dueDate' | 'files'> & { assignedTo: CardWithDetails['assignedTo'] | null };

export class CardMapper {

  public static toCardFields(card: CardFields): Omit<CardDetailsResponse, 'columnId' | 'comments'> {
    return {
      id: card._id.toString(),
      title: card.title,
      status: card.status ?? 'pendiente',
      completedAt: card.completedAt?.toISOString() ?? null,
      subtasks: (card.subtasks ?? []).map(t => ({ id: t.id, title: t.title, completed: t.completed })),
      description: card.description || '',
      priority: card.priority,
      startDate: card.startDate?.toISOString() ?? null,
      dueDate: card.dueDate ? card.dueDate.toISOString() : null,
      assignedTo: card.assignedTo && card.assignedTo._id ? {
        id: card.assignedTo._id.toString(),
        name: card.assignedTo.name,
        email: card.assignedTo.email,
        profilePicture: profilePictureUrl(card.assignedTo.profilePicture),
      } : null,
      files: (card.files || []).map(f => ({
        fileName: f.fileName,
        url: f.url,
        path: f.path,
      })),
    };
  }

  public static toDetailsResponse(card: CardWithDetails): CardDetailsResponse {
    return {
      ...this.toCardFields(card),
      columnId: card.columnId.toString(),
      comments: (card.comments ?? []).map(comment => CommentMapper.toDetailsResponse(comment)),
    };
  }

}
