import { assertBoardWritable, assertSprintDeadline, closeExpiredSprints, frozenBacklogCards } from './sprintAccess';
import mongoose, { type ClientSession } from 'mongoose';
import { CardModel } from '../models/Card';
import { SprintModel } from '../models/Sprint';
import { getIo } from '../sockets/realtime';
import { CardRepository } from '../repository/cardRepository';
import { CardMapper } from '../mappers/cardMapper';
import { CardPBRepository } from '../repository/cardPBRepository';
import { GroupRepository } from '../repository/groupRepository';
import { CardPbResponse, CardPbWithUser } from '../dtos/response/cardPbResponseDto';
import { CreateCardPbInput, GetBacklogInput, UpdateCardPbInput } from '../dtos/input/cardPbInputDto';
import type { UploadFileInputRequest } from '../utils/FileDto';
import { CardPbMapper } from '../mappers/cardPbMapper';
import AppError from '../errors/AppError';
import type SupabaseStorageService from './storage/supabaseStorageService';

export class CardPBService {
  constructor(
    private readonly cardPBRepository: CardPBRepository,
    private readonly cardPBRepository: CardPBRepository,
    private readonly groupRepository: GroupRepository,
    private readonly cardRepository: CardRepository,
    private readonly storage: SupabaseStorageService,
  ) {}

  private async authorize(groupId: string, userId: string, adminOnly = false) {
    const roles = adminOnly ? ['admin'] as const : ['admin', 'collaborator'] as const;
    if (!(await this.groupRepository.isMemberAndRoleValid(groupId, userId, [...roles], { softwareOnly: true }))) {
      throw new AppError('No tienes permiso para realizar esta acción en el grupo', 403);
    }
  }

  private async openSprint(groupId: string, sprintId?: string | null, session?: ClientSession) {
    if (!sprintId) return null;
    const sprint = await SprintModel.findById(sprintId).session(session ?? null);
    if (!sprint || sprint.groupId.toString() !== groupId) throw new AppError('El sprint no pertenece al grupo', 404);
    assertSprintDeadline(sprint);
    if (sprint.status === 'completado') throw new AppError('El sprint ya está cerrado', 409);
    if (sprint.boardId) await assertBoardWritable(sprint.boardId.toString(), session);
    return sprint;
  }

  private async editableCard(id: string, userId: string, session?: ClientSession) {
    const card = await this.cardPBRepository.findById(id, session);
    if (!card) throw new AppError('Tarjeta no encontrada', 404);
    await this.authorize(card.groupId.toString(), userId);
    await this.openSprint(card.groupId.toString(), card.sprintId?.toString(), session);
    if ((await frozenBacklogCards([id], session)).has(id)) throw new AppError('El tablero del sprint es de solo lectura', 409);
    return card;
  }

  private async validateAssignee(groupId: string, assignedTo?: string | null) {
    if (assignedTo && !(await this.groupRepository.isMember(groupId, assignedTo))) {
      throw new AppError('El responsable debe pertenecer al grupo', 400);
    }
  }

  private async publishUpdate(id: string, linkedId?: string) {
    const card = await this.cardPBRepository.findById(id);
    if (!card) throw new AppError('Tarjeta no encontrada', 404);
    const sprint = card.sprintId ? await SprintModel.findById(card.sprintId) : null;
    const linked = linkedId ? await this.cardRepository.findById(linkedId) : null;
    if (linked && linkedId) {
      const context = await this.cardRepository.getCardContext(linkedId);
      if (context) getIo().to('board:' + context.boardId).emit('card:updated', CardMapper.toDetailsResponse(linked));
      return CardPbMapper.toResponse({ ...card, files: linked.files, subtasks: linked.subtasks, completedAt: linked.completedAt }, sprint);
    }
    return CardPbMapper.toResponse(card, sprint);
  }

  async getPlanning(groupId: string, userId: string) {
    await this.authorize(groupId, userId);
    await closeExpiredSprints(groupId);
    return this.cardPBRepository.planning(groupId);
  }

  async reorder(groupId: string, sprintId: string | null, ids: string[], userId: string) {
    await this.authorize(groupId, userId);
    await this.openSprint(groupId, sprintId);
  async reorder(groupId: string, sprintId: string | null, ids: string[], userId: string) {
    await this.authorize(groupId, userId);
    await this.openSprint(groupId, sprintId);
    const current = sprintId
      ? await this.cardPBRepository.findBySprint(sprintId)
      : await this.cardPBRepository.findBacklogByGroup(groupId);
    const existing = new Set(current.map(card => card._id.toString()));
    if (existing.size !== ids.length || ids.some(id => !existing.has(id))) {
      throw new AppError('El backlog cambió. Actualiza la vista antes de reordenar', 409);
    }
    const frozen = await frozenBacklogCards(ids);
    await this.cardPBRepository.reorder(groupId, sprintId, ids, frozen);
  }

  async create(data: CreateCardPbInput, userId: string): Promise<CardPbResponse> {
    await this.authorize(data.groupId, userId);
    await this.validateAssignee(data.groupId, data.assignedTo);
    const sprint = await this.openSprint(data.groupId, data.sprintId);

  async create(data: CreateCardPbInput, userId: string): Promise<CardPbResponse> {
    await this.authorize(data.groupId, userId);
    await this.validateAssignee(data.groupId, data.assignedTo);
    const sprint = await this.openSprint(data.groupId, data.sprintId);
    const card = await this.cardPBRepository.create({
      ...data,
      rank: data.rank ?? Date.now(),
      startDate: sprint?.startDate,
      dueDate: sprint?.endDate,
      completedAt: data.status === 'completada' ? new Date() : null,
      startDate: sprint?.startDate,
      dueDate: sprint?.endDate,
      completedAt: data.status === 'completada' ? new Date() : null,
    });
    return CardPbMapper.toResponse(card, sprint);
    return CardPbMapper.toResponse(card, sprint);
  }

  async update(id: string, data: UpdateCardPbInput, userId: string): Promise<CardPbResponse> {
    const linkedId = await mongoose.connection.transaction(async session => {
      const previous = await this.editableCard(id, userId, session);
      await this.validateAssignee(previous.groupId.toString(), data.assignedTo);
      const { rank, subtask, ...fields } = data;
      const completedAt = fields.status === undefined ? undefined
        : fields.status === 'completada' ? previous.completedAt ?? new Date() : null;
      if (subtask) await this.cardPBRepository.changeSubtask(id, subtask, session);
      const linked = await this.cardPBRepository.updateLinked(id,
        { $set: { ...fields, rank, completedAt } }, { $set: { ...fields, completedAt } }, session);
      return linked?.id;
    });
    return this.publishUpdate(id, linkedId);
  }

  async addFile(id: string, data: UploadFileInputRequest, userId: string) {
    await this.editableCard(id, userId);
    const file = await this.storage.upload({ ...data, path: 'CardsFiles' });
    let linkedId: string | undefined;
    try {
      linkedId = await mongoose.connection.transaction(async session => {
        await this.editableCard(id, userId, session);
        const update = { $push: { files: file } };
        return (await this.cardPBRepository.updateLinked(id, update, update, session))?.id;
      });
    } catch (error) {
      await this.storage.deleteUnreferencedCardFiles([file.path]);
      throw error;
    }
    return this.publishUpdate(id, linkedId);
  }

  async removeFile(id: string, filePath: string, userId: string) {
    const linkedId = await mongoose.connection.transaction(async session => {
      const card = await this.editableCard(id, userId, session);
      const linked = await CardModel.exists({ sourceBacklogId: id, 'files.path': filePath }).session(session);
      if (!linked && !card.files?.some(file => file.path === filePath)) throw new AppError('Archivo no encontrado', 404);
      const update = { $pull: { files: { path: filePath } } };
      return (await this.cardPBRepository.updateLinked(id, update, update, session))?.id;
    });
    await this.storage.deleteUnreferencedCardFiles([filePath]);
    return this.publishUpdate(id, linkedId);

  async update(id: string, data: UpdateCardPbInput, userId: string): Promise<CardPbResponse> {
    const linkedId = await mongoose.connection.transaction(async session => {
      const previous = await this.editableCard(id, userId, session);
      await this.validateAssignee(previous.groupId.toString(), data.assignedTo);
      const { rank, subtask, ...fields } = data;
      const completedAt = fields.status === undefined ? undefined
        : fields.status === 'completada' ? previous.completedAt ?? new Date() : null;
      if (subtask) await this.cardPBRepository.changeSubtask(id, subtask, session);
      const linked = await this.cardPBRepository.updateLinked(id,
        { $set: { ...fields, rank, completedAt } }, { $set: { ...fields, completedAt } }, session);
      return linked?.id;
    });
    return this.publishUpdate(id, linkedId);
  }

  async addFile(id: string, data: UploadFileInputRequest, userId: string) {
    await this.editableCard(id, userId);
    const file = await this.storage.upload({ ...data, path: 'CardsFiles' });
    let linkedId: string | undefined;
    try {
      linkedId = await mongoose.connection.transaction(async session => {
        await this.editableCard(id, userId, session);
        const update = { $push: { files: file } };
        return (await this.cardPBRepository.updateLinked(id, update, update, session))?.id;
      });
    } catch (error) {
      await this.storage.deleteUnreferencedCardFiles([file.path]);
      throw error;
    }
    return this.publishUpdate(id, linkedId);
  }

  async removeFile(id: string, filePath: string, userId: string) {
    const linkedId = await mongoose.connection.transaction(async session => {
      const card = await this.editableCard(id, userId, session);
      const linked = await CardModel.exists({ sourceBacklogId: id, 'files.path': filePath }).session(session);
      if (!linked && !card.files?.some(file => file.path === filePath)) throw new AppError('Archivo no encontrado', 404);
      const update = { $pull: { files: { path: filePath } } };
      return (await this.cardPBRepository.updateLinked(id, update, update, session))?.id;
    });
    await this.storage.deleteUnreferencedCardFiles([filePath]);
    return this.publishUpdate(id, linkedId);
  }

  async getBacklog(data: GetBacklogInput, userId: string): Promise<CardPbResponse[]> {
    await this.authorize(data.groupId, userId);
    const cards = await this.cardPBRepository.findBacklogByGroup(data.groupId, data.search, data.assignedTo);
    return cards.map(card => CardPbMapper.toResponse(card));

  async getBacklog(data: GetBacklogInput, userId: string): Promise<CardPbResponse[]> {
    await this.authorize(data.groupId, userId);
    const cards = await this.cardPBRepository.findBacklogByGroup(data.groupId, data.search, data.assignedTo);
    return cards.map(card => CardPbMapper.toResponse(card));
  }

  async delete(id: string, userId: string): Promise<CardPbResponse> {
    const card = await this.cardPBRepository.findById(id);
    if (!card) throw new AppError('Tarjeta no encontrada', 404);
    await this.authorize(card.groupId.toString(), userId, true);
    await this.openSprint(card.groupId.toString(), card.sprintId?.toString());
    if (await CardModel.exists({ sourceBacklogId: id })) {
      throw new AppError('Elimina primero la tarjeta vinculada del tablero', 409);
    }
    const deleted = await this.cardPBRepository.delete(id);
    if (!deleted) throw new AppError('Tarjeta no encontrada', 404);
    await this.storage.deleteUnreferencedCardFiles((deleted.files ?? []).map(file => file.path));
    if (!deleted) throw new AppError('Tarjeta no encontrada', 404);
    await this.storage.deleteUnreferencedCardFiles((deleted.files ?? []).map(file => file.path));
    return CardPbMapper.toResponse(deleted);
  }

  async exportBacklogToCsv(groupId: string, userId: string): Promise<string> {
    await this.authorize(groupId, userId);
    await this.authorize(groupId, userId);
    const cards = await this.cardPBRepository.findBacklogByGroup(groupId);
    const cell = (value: string) => '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : "") + value.replace(/"/g, '""') + '"';
    const rows = cards.map(card =>
      [card.title, card.description ?? '', card.priority, card.assignedTo?.name ?? 'Sin asignar'].map(cell).join(','));
    return 'Titulo,Descripcion,Prioridad,Asignado\n' + rows.join('\n');
    const cell = (value: string) => '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : "") + value.replace(/"/g, '""') + '"';
    const rows = cards.map(card =>
      [card.title, card.description ?? '', card.priority, card.assignedTo?.name ?? 'Sin asignar'].map(cell).join(','));
    return 'Titulo,Descripcion,Prioridad,Asignado\n' + rows.join('\n');
  }
}
