import type { ClientSession, Types } from 'mongoose';
import { SprintModel, type ISprint } from '../models/Sprint';
import { CardPBModel } from '../models/CardPB';
import { CardModel } from '../models/Card';
import { ColumnModel } from '../models/Column';
import AppError from '../errors/AppError';

export async function closeExpiredSprints(groupId?: string) {
  await SprintModel.updateMany({
    ...(groupId && { groupId }),
    status: { $in: ['planificado', 'activo'] },
    endDate: { $lte: new Date() },
  }, { $set: { status: 'completado' } });
}

export function assertSprintDeadline(sprint: Pick<ISprint, 'endDate'> | null | undefined) {
  if (sprint && sprint.endDate <= new Date()) throw new AppError('El sprint venció y está en modo de solo lectura.', 409);
}

export async function boardSprint(boardId: string, session?: ClientSession) {
  return SprintModel.findOne({ boardId }).select('endDate status').sort({ endDate: 1 }).session(session ?? null).lean();
}

export async function boardSprintDeadline(boardId: string, session?: ClientSession) {
  return (await boardSprint(boardId, session))?.endDate ?? null;
}

export async function boardSprintDeadlines(boardIds: Types.ObjectId[]) {
  const sprints = await SprintModel.find({ boardId: { $in: boardIds } })
    .select('boardId endDate').sort({ endDate: 1 }).lean();
  const deadlines = new Map<string, Date>();
  for (const sprint of sprints) {
    const id = sprint.boardId?.toString();
    if (id && !deadlines.has(id)) deadlines.set(id, sprint.endDate);
  }
  return deadlines;
}

export async function assertBoardWritable(boardId: string, session?: ClientSession) {
  const endDate = await boardSprintDeadline(boardId, session);
  if (endDate) assertSprintDeadline({ endDate });
}

export async function assertCardWritable(boardId: string, sourceBacklogId?: string, session?: ClientSession) {
  await assertBoardWritable(boardId, session);
  if (!sourceBacklogId) return;
  const source = await CardPBModel.findById(sourceBacklogId).select('sprintId').session(session ?? null).lean();
  if (source?.sprintId) {
    const sprint = await SprintModel.findById(source.sprintId).select('endDate').session(session ?? null).lean();
    assertSprintDeadline(sprint);
  }
}

export async function frozenBacklogCards(ids: string[], session?: ClientSession) {
  const links = await CardModel.find({ sourceBacklogId: { $in: ids } }).select('sourceBacklogId columnId').session(session ?? null).lean();
  if (!links.length) return new Set<string>();
  const columns = await ColumnModel.find({ _id: { $in: links.map(link => link.columnId) } }).select('boardId').session(session ?? null).lean();
  const boardsByColumn = new Map(columns.map(column => [column._id.toString(), column.boardId.toString()]));
  const frozen = await SprintModel.distinct('boardId', {
    boardId: { $in: columns.map(column => column.boardId) }, endDate: { $lte: new Date() },
  }).session(session ?? null);
  const frozenBoards = new Set(frozen.map(boardId => boardId.toString()));
  return new Set(links.filter(link => frozenBoards.has(boardsByColumn.get(link.columnId.toString()) ?? ''))
    .map(link => link.sourceBacklogId!.toString()));
}
