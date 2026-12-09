import { Types } from 'mongoose';
import { BoardModel } from '../models/Board';
import { ColumnModel } from '../models/Column';
import { isFinalColumn } from '../utils/templates';
import { isFinalColumn } from '../utils/templates';
import { CardModel } from '../models/Card';
import type { CompletedCard, GroupPerformanceResponse, UserPerformanceResponse } from '../dtos/response/reportResponseDto';
import { boardSprintDeadlines } from '../service/sprintAccess';

type ReportCard = Pick<CompletedCard, 'columnId' | 'assignedTo' | 'dueDate' | 'status'>;
type ReportCard = Pick<CompletedCard, 'columnId' | 'assignedTo' | 'dueDate' | 'status'>;

const emptyPerformance = (): GroupPerformanceResponse => ({ created: 0, completed: 0, overdue: 0, pending: 0 });

function finalColumns(columns: { _id: Types.ObjectId; name: string }[]) {
  return columns.filter(column => isFinalColumn(column.name)).map(column => column._id);
  return columns.filter(column => isFinalColumn(column.name)).map(column => column._id);
}

function addCard(counts: GroupPerformanceResponse, completed: boolean, overdue: boolean) {
  counts.created++;
  if (completed) {
    counts.completed++;
  } else {
    counts.pending++;
    if (overdue) counts.overdue++;
  }
}

function summarizeCards(cards: ReportCard[], isCompleted: (card: ReportCard) => boolean, boardEnd?: Date | null) {
function summarizeCards(cards: ReportCard[], isCompleted: (card: ReportCard) => boolean, boardEnd?: Date | null) {
  const now = new Date();
  const totals = emptyPerformance();
  const unassigned = emptyPerformance();
  const byUser = new Map<string, GroupPerformanceResponse>();

  for (const card of cards) {
    const completed = isCompleted(card);
    const dueDate = card.dueDate ? new Date(card.dueDate) : boardEnd;
    const overdue = Boolean((dueDate && dueDate < now) || (boardEnd && boardEnd < now));
    const completed = isCompleted(card);
    const dueDate = card.dueDate ? new Date(card.dueDate) : boardEnd;
    const overdue = Boolean((dueDate && dueDate < now) || (boardEnd && boardEnd < now));
    addCard(totals, completed, overdue);

    if (!card.assignedTo) {
      addCard(unassigned, completed, overdue);
      continue;
    }
    const userId = card.assignedTo.toString();
    const counts = byUser.get(userId) ?? emptyPerformance();
    addCard(counts, completed, overdue);
    byUser.set(userId, counts);
  }

  return { totals, unassigned, byUser };
}

function completedByColumn(columns: { _id: Types.ObjectId; name: string }[]) {
  const finished = new Set(finalColumns(columns).map(id => id.toString()));
  return (card: ReportCard) => finished.has(card.columnId.toString());
}

function completedByStatus(columns: { _id: Types.ObjectId; name: string }[]) {
  const isInFinalColumn = completedByColumn(columns);
  return (card: ReportCard) => card.status == null ? isInFinalColumn(card) : card.status === 'completada';
}

export class ReportRepository {
  async getBoardScope(boardId: string) {
    return BoardModel.findById(boardId).select('groupId endDate').lean();
  }

  async getBoardBreakdown(boardId: string, endDate?: Date | null) {
    const columns = await ColumnModel.find({ boardId }).select('_id name').lean();
    const cards = await CardModel.find({ columnId: { $in: columns.map(column => column._id) } })
      .sort({ completedAt: -1, updatedAt: -1, _id: -1 }).lean();
    const isCompleted = completedByStatus(columns);
    return {
      ...summarizeCards(cards, isCompleted, endDate),
      completed: cards.filter(isCompleted),
    };
  }

  private async getGroupColumns(groupId: string) {
    const boards = await BoardModel.find({ groupId }).select('_id').lean().exec();
    return ColumnModel.find({ boardId: { $in: boards.map(board => board._id) } })
      .select('_id name').lean().exec();
  }

  async getGroupPerformance(groupId: string): Promise<GroupPerformanceResponse> {
    return (await this.getGroupBreakdown(groupId)).totals;
  }

  async getGroupBreakdown(groupId: string) {
    const boards = await BoardModel.find({ groupId }).select('_id title endDate').lean();
    const sprintEnds = await boardSprintDeadlines(boards.map(board => board._id));
    const columns = await ColumnModel.find({ boardId: { $in: boards.map(board => board._id) } })
      .select('_id name boardId').lean();
    const cards = await CardModel.find({ columnId: { $in: columns.map(column => column._id) } })
      .select('columnId assignedTo dueDate status title completedAt').lean();
    const boardDetails = new Map(boards.map(board => {
      const id = board._id.toString();
      const sprintEnd = sprintEnds.get(id);
      const deadline = sprintEnd && (!board.endDate || sprintEnd < board.endDate) ? sprintEnd : board.endDate;
      return [id, { title: board.title, deadline }];
    }));
    const boardsByColumn = new Map(columns.map(column => [column._id.toString(), column.boardId.toString()]));
    const cardsWithDeadlines = cards.map(card => {
      const boardId = boardsByColumn.get(card.columnId.toString());
      const deadline = boardId ? boardDetails.get(boardId)?.deadline : undefined;
      return deadline && (!card.dueDate || deadline < card.dueDate) ? { ...card, dueDate: deadline } : card;
    });
    const isCompleted = completedByStatus(columns);
    const now = Date.now();
    const week = 7 * 24 * 60 * 60 * 1000;
    const upcoming = cardsWithDeadlines.flatMap(card => {
      if (isCompleted(card) || !card.dueDate || card.dueDate.getTime() < now || card.dueDate.getTime() > now + week) return [];
      const boardId = boardsByColumn.get(card.columnId.toString());
      const board = boardId && boardDetails.get(boardId);
      return boardId && board ? [{
        id: card._id.toString(), title: card.title, boardId, board: board.title, dueAt: card.dueDate.toISOString(),
      }] : [];
    }).sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.title.localeCompare(b.title));
    return {
      ...summarizeCards(cardsWithDeadlines, isCompleted),
      overview: {
        boards: boards.length,
        expiredBoards: [...boardDetails.values()].filter(board => board.deadline && board.deadline.getTime() <= now).length,
        inProgress: cardsWithDeadlines.filter(card => card.status === 'en_progreso').length,
        completedThisWeek: cardsWithDeadlines.filter(card => isCompleted(card) &&
          card.completedAt && card.completedAt.getTime() >= now - week && card.completedAt.getTime() <= now).length,
        dueThisWeek: upcoming.length,
        upcoming: upcoming.slice(0, 8),
      },
    };
  }

  async getUserPerformance(userId: string, startDate?: string, endDate?: string): Promise<UserPerformanceResponse> {
    const cards = await CardModel.find({
      assignedTo: new Types.ObjectId(userId),
      ...(startDate || endDate ? {
        createdAt: {
          ...(startDate ? { $gte: new Date(startDate) } : {}),
          ...(endDate ? { $lte: new Date(endDate) } : {}),
        },
      } : {}),
    }).select('columnId assignedTo dueDate').lean().exec();
    const columnIds = [...new Set(cards.map(card => card.columnId.toString()))];
    const columns = await ColumnModel.find({ _id: { $in: columnIds } }).select('_id name').lean().exec();
    return { userId, ...summarizeCards(cards, completedByColumn(columns)).totals };
    return { userId, ...summarizeCards(cards, completedByColumn(columns)).totals };
  }

  async getCompletedActivities(groupId: string): Promise<CompletedCard[]> {
    const columns = await this.getGroupColumns(groupId);
    return CardModel.find({ columnId: { $in: finalColumns(columns) } })
      .sort({ updatedAt: -1, _id: -1 }).lean().exec();
  }
}
