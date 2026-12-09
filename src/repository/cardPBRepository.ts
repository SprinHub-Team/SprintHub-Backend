import { orderBoardColumns } from '../utils/templates';
import { BoardModel } from '../models/Board';
import { ColumnModel } from '../models/Column';
import { CardModel } from '../models/Card';
import { SprintModel } from '../models/Sprint';
import { CardPbMapper } from '../mappers/cardPbMapper';
import { SprintMapper } from '../mappers/sprintMapper';
import { CardPBModel } from '../models/CardPB';
import type mongoose from 'mongoose';
import type { ClientSession, UpdateQuery } from 'mongoose';
import type { ICardPB } from '../models/CardPB';
import type { ICard } from '../models/Card';
import { subtaskChange } from './subtaskChange';
import { CardPbWithUser } from '../dtos/response/cardPbResponseDto';
import { CreateCardPbInput } from '../dtos/input/cardPbInputDto';
export class CardPBRepository {
  async findUnfinishedForCarryover(sprintId: string, boardId: string, session?: ClientSession) {
    const columns = await ColumnModel.find({ boardId }).select('_id').session(session ?? null).lean();
    const boardCards = await CardModel.find({ columnId: { $in: columns.map(column => column._id) } })
      .sort({ createdAt: 1, _id: 1 }).session(session ?? null).lean();
    const backlogOnly = await CardPBModel.find({
      sprintId,
      status: { $ne: 'completada' },
      _id: { $nin: boardCards.flatMap(card => card.sourceBacklogId ? [card.sourceBacklogId] : []) },
    }).sort({ rank: 1, createdAt: 1, _id: 1 }).session(session ?? null).lean();

    return [...boardCards.filter(card => card.status !== 'completada'), ...backlogOnly];
  }

  async planning(groupId: string) {
    const [cards, sprints, boards] = await Promise.all([
      CardPBModel.find({ groupId })
        .populate("assignedTo", "name email profilePicture")
        .sort({ rank: 1, createdAt: 1, _id: 1 }),
      SprintModel.find({ groupId }).sort({ createdAt: -1 }),
      BoardModel.find({ groupId }).select('title').sort({ title: 1, _id: 1 }).lean(),
    ]);
    const columns = await ColumnModel.find({
      boardId: { $in: boards.map((b) => b._id) },
    }).sort({ createdAt: 1, _id: 1 }).lean();
    const links = await CardModel.find({
      sourceBacklogId: { $in: cards.map((c) => c._id) },
    })
      .select("sourceBacklogId columnId files subtasks completedAt")
      .lean();
    const sprintsById = new Map(sprints.map(sprint => [sprint.id, sprint]));
    const linksBySource = new Map(links.map(link => [link.sourceBacklogId?.toString(), link]));
    const columnsById = new Map(columns.map(column => [column._id.toString(), column]));
    return {
      cards: cards.map((c) => {
        const card = c.toObject() as unknown as CardPbWithUser;
        const link = linksBySource.get(c.id);
        return {
          ...CardPbMapper.toResponse(
            link ? { ...card, files: link.files, subtasks: link.subtasks, completedAt: link.completedAt } : card,
            card.sprintId ? sprintsById.get(card.sprintId.toString()) : null,
          ),
          linkedCardId: link?._id.toString() ?? null,
          boardId: link ? columnsById.get(link.columnId.toString())?.boardId.toString() ?? null : null,
        };
      }),
      sprints: sprints.map(SprintMapper.toResponse),
      boards: boards.map(board => ({ id: board._id.toString(), title: board.title })),
      destinations: boards.flatMap(board =>
        orderBoardColumns(columns.filter(column => column.boardId.equals(board._id))).map(column => ({
          id: column._id.toString(),
          name: column.name,
          boardId: board._id.toString(),
          boardName: board.title,
        })),
      ),
    };
  }


  async returnSprintIssuesToBacklog(groupId: string, sprintId: string, session: ClientSession, onlyUnfinished = false): Promise<void> {
    const filter: mongoose.QueryFilter<ICardPB> = { groupId, sprintId, ...(onlyUnfinished ? { status: { $ne: 'completada' } } : {}) };
    await CardPBModel.updateMany(filter, { $set: { sprintId: null }, $unset: { startDate: 1, dueDate: 1 } }, { session });
  }

  
  async reorder(groupId: string, sprintId: string | null, ids: string[], frozen: Set<string>) {
    const writes = ids.flatMap((id, index) => frozen.has(id) ? [] : [{
      updateOne: { filter: { _id: id, groupId, sprintId }, update: { $set: { rank: (index + 1) * 1024 } } },
    }]);
    if (writes.length) await CardPBModel.bulkWrite(writes);
  }
  async updateLinked(
    id: string,
    backlogUpdate: UpdateQuery<ICardPB>,
    boardUpdate: UpdateQuery<ICard>,
    session: ClientSession,
  ) {
    await CardPBModel.updateOne({ _id: id }, backlogUpdate, { runValidators: true, session });
    return CardModel.findOneAndUpdate({ sourceBacklogId: id }, boardUpdate, { returnDocument: 'after', runValidators: true, session }).select('_id');
  }

  async changeSubtask(id: string, change: NonNullable<import('../dtos/input/cardPbInputDto').UpdateCardPbInput['subtask']>, session: ClientSession) {
    const linked = await CardModel.findOne({ sourceBacklogId: id }).select('subtasks').session(session);
    if (linked) {
      const operation = subtaskChange(linked.id, change);
      await CardModel.updateOne(operation.filter, operation.update, { runValidators: true, session });
      const updated = await CardModel.findById(linked.id).select('subtasks').session(session).orFail();
      await CardPBModel.updateOne({ _id: id }, { $set: { subtasks: updated.subtasks } }, { session });
      return;
    }
    const operation = subtaskChange(id, change);
    await CardPBModel.updateOne(operation.filter, operation.update, { runValidators: true, session });
  }

  async create(cardData: CreateCardPbInput & Pick<ICardPB, 'startDate' | 'dueDate' | 'completedAt'>): Promise<CardPbWithUser> {
    const card = await CardPBModel.create(cardData);
    await card.populate('assignedTo', 'name email profilePicture');
    return card.toObject() as unknown as CardPbWithUser;
  }

  async findBacklogByGroup(groupId: string, search?: string, assignedTo?: string): Promise<CardPbWithUser[]> {
    const filter: mongoose.QueryFilter<ICardPB> = {
      groupId,
      sprintId: null
    };
    if (assignedTo) {
      filter.assignedTo = assignedTo;
    }
    if (search) {
      filter.$or = [
        { title: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
        { description: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }
      ];
    }
    return (await CardPBModel.find(filter).sort({ rank: 1, createdAt: 1, _id: 1 }).populate('assignedTo', 'name email profilePicture').lean()) as unknown as CardPbWithUser[];
  }

  async delete(id: string): Promise<CardPbWithUser | null> {
    return (await CardPBModel.findByIdAndDelete(id).populate(
      'assignedTo',
      'name email profilePicture'
    ).lean()) as unknown as CardPbWithUser | null;
  }

  async updateSprint(cardId: string, sprintId: string | null, sprint: { startDate: Date; endDate: Date } | null, session: ClientSession): Promise<CardPbWithUser | null> {
    return (await CardPBModel.findByIdAndUpdate(
      cardId,
      sprint ? { $set: { sprintId, startDate: sprint.startDate, dueDate: sprint.endDate } }
        : { $set: { sprintId }, $unset: { startDate: 1, dueDate: 1 } },
      { returnDocument: 'after', session }
    ).populate('assignedTo', 'name email profilePicture').lean()) as unknown as CardPbWithUser | null;
  }

  async findBySprint(sprintId: string, session?: ClientSession): Promise<CardPbWithUser[]> {
    return (await CardPBModel.find({ sprintId }).session(session ?? null).sort({ rank: 1, createdAt: 1, _id: 1 }).populate(
      'assignedTo',
      'name email profilePicture'
    ).lean()) as unknown as CardPbWithUser[];
  }

  async getFilePathsByGroupId(groupId: string): Promise<string[]> {
    const cards = await CardPBModel.find({ groupId, 'files.path': { $exists: true } }).select('files.path').lean();
    return cards.flatMap(card => (card.files ?? []).map(file => file.path));
  }

  async findById(id: string, session?: ClientSession): Promise<CardPbWithUser | null> {
    return CardPBModel.findById(id).session(session ?? null)
      .populate('assignedTo', 'name email profilePicture').lean() as unknown as Promise<CardPbWithUser | null>;
  }


}
