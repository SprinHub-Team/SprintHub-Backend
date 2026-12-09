import { assertBoardWritable, assertSprintDeadline, boardSprint, boardSprintDeadline, closeExpiredSprints } from './sprintAccess';
import { CardModel } from "../models/Card";
<<<<<<< HEAD
import { CardPBModel } from '../models/CardPB';
import { ColumnModel } from '../models/Column';
import { orderBoardColumns } from '../utils/templates';
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
import mongoose, { type ClientSession } from "mongoose";
import { BoardRepository } from '../repository/boardRepository';
import type { ISprint } from '../models/Sprint';
import type { CardPbWithUser } from '../dtos/response/cardPbResponseDto';
import { SprintModel } from "../models/Sprint";
import { getIo } from "../sockets/realtime";
import { SprintRepository } from "../repository/sprintRepository";
import { CardPBRepository } from "../repository/cardPBRepository";
import { CardRepository } from "../repository/cardRepository";
import { ColumnRepository } from "../repository/columnRepository";
import { GroupRepository } from "../repository/groupRepository";
import { SprintResponse } from "../dtos/response/sprintResponseDto";
import { CardPbResponse } from "../dtos/response/cardPbResponseDto";
import { CardDetailsResponse } from "../dtos/response/cardResponseDto";
import {
  CreateSprintInput,
  MoveCardToSprintInput,
  ExportToBoardInput,
  CarryoverSprintInput,
} from "../dtos/input/sprintInputDto";
import { SprintMapper } from "../mappers/sprintMapper";
import { CardPbMapper } from "../mappers/cardPbMapper";
import { CardMapper } from "../mappers/cardMapper";
import AppError from "../errors/AppError";
type BoardDates = { startDate?: Date | null; endDate?: Date | null };

function boardCardDates(board: BoardDates, sprint: ISprint | null) {
  const startDate = sprint && board.startDate && board.startDate > sprint.startDate ? board.startDate
    : sprint?.startDate ?? board.startDate;
  const dueDate = sprint && board.endDate && board.endDate < sprint.endDate ? board.endDate
    : sprint?.endDate ?? board.endDate;
  if (startDate && dueDate && startDate >= dueDate) {
    throw new AppError('Las fechas del tablero y del sprint no coinciden en ningún período', 409);
  }
  return { startDate, dueDate };
}

export class SprintService {
  constructor(
    private sprintRepository: SprintRepository,
    private cardPBRepository: CardPBRepository,
    private cardRepository: CardRepository,
    private readonly groupRepository: GroupRepository,
    private readonly columnRepository: ColumnRepository,
    private readonly boardRepository: BoardRepository,
  ) {}

  async createSprint(
    data: CreateSprintInput,
    userId: string,
  ): Promise<SprintResponse> {
    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      data.groupId,
      userId,
      ["admin", "collaborator"],
      { softwareOnly: true },
    );
    if (!hasPermission) {
      throw new AppError(
        "El usuario no tiene permiso para realizar esta acción o el grupo no existe",
        403,
      );
    }
    assertSprintDeadline(data);
    const sprint = await this.sprintRepository.create({
      ...data,
      status: "planificado",
    });
    return SprintMapper.toResponse(sprint);
  }

  async deleteSprint(id: string, userId: string): Promise<void> {
    const sprint = await this.sprintRepository.findById(id);
    if (!sprint) throw new AppError("Sprint no encontrado", 404);

    const groupId = sprint.groupId.toString();
    if (
      !(await this.groupRepository.isMemberAndRoleValid(groupId, userId, [
        "admin",
      ], { softwareOnly: true }))
    ) {
      throw new AppError(
        "Solo un administrador del grupo puede eliminar un sprint",
        403,
      );
    }

    await mongoose.connection.transaction(async (session) => {
      assertSprintDeadline(await this.sprintRepository.findById(id, session));
      if (sprint.boardId) await assertBoardWritable(sprint.boardId.toString(), session);
      const deleted = await this.sprintRepository.delete(id, groupId, session);
      if (!deleted) throw new AppError("Sprint no encontrado", 404);
      await this.cardPBRepository.returnSprintIssuesToBacklog(
        groupId,
        id,
        session,
      );
    });
  }

  async getSprintsByGroup(
    groupId: string,
    userId: string,
  ): Promise<SprintResponse[]> {
    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      groupId,
      userId,
      ["admin", "collaborator"],
      { softwareOnly: true },
    );
    if (!hasPermission) {
      throw new AppError(
        "El usuario no tiene permiso para realizar esta acción o el grupo no existe",
        403,
      );
    }
    await closeExpiredSprints(groupId);
    const sprints = await this.sprintRepository.findByGroup(groupId);
    return sprints.map((sprint) => SprintMapper.toResponse(sprint));
  }

  async moveCardToSprint(
    data: MoveCardToSprintInput,
    userId: string,
  ): Promise<CardPbResponse> {
    const cardPb = await this.cardPBRepository.findById(data.cardId);
    if (!cardPb) throw new AppError("Actividad no encontrada", 404);
    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      cardPb.groupId.toString(),
      userId,
      ["admin", "collaborator"],
      { softwareOnly: true },
    );
    if (!hasPermission) {
      throw new AppError(
        "El usuario no tiene permiso para realizar esta acción o el grupo no existe",
        403,
      );
    }
<<<<<<< HEAD
    const origin = cardPb.sprintId ? await this.sprintRepository.findById(cardPb.sprintId.toString()) : null;
    assertSprintDeadline(origin);
    if (origin?.status === 'completado') throw new AppError('El sprint de origen ya está cerrado', 409);
=======
    if (
      cardPb.sprintId &&
      (await this.sprintRepository.findById(cardPb.sprintId.toString()))
        ?.status === "completado"
    )
      throw new AppError("El sprint de origen ya está cerrado", 409);
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
    const sprint = data.sprintId ? await this.sprintRepository.findById(data.sprintId) : null;
    if (data.sprintId) {
      if (!sprint) throw new AppError("El sprint destino no existe", 404);
      assertSprintDeadline(sprint);
      if (sprint.status === "completado")
        throw new AppError("El sprint destino ya está cerrado", 409);
      if (sprint.groupId.toString() !== cardPb.groupId.toString()) {
        throw new AppError(
          "El sprint destino no pertenece al grupo de la actividad",
          400,
        );
      }
    }
    const result = await mongoose.connection.transaction(async session => {
<<<<<<< HEAD
      assertSprintDeadline(origin);
      assertSprintDeadline(sprint);
      if (origin?.boardId) await assertBoardWritable(origin.boardId.toString(), session);
      if (sprint?.boardId) await assertBoardWritable(sprint.boardId.toString(), session);
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
      const updatedCard = await this.cardPBRepository.updateSprint(data.cardId, data.sprintId, sprint, session);
      if (!updatedCard) throw new AppError('Tarjeta no encontrada', 404);
      const linked = await CardModel.findOne({ sourceBacklogId: data.cardId }).session(session);
      if (!linked) return { updatedCard, link: null };
      const context = await this.columnRepository.getColumnContext(linked.columnId.toString(), session);
      if (!context) throw new AppError('El tablero de la tarjeta vinculada ya no existe', 409);
<<<<<<< HEAD
      await assertBoardWritable(context.boardId, session);
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
      await linked.set(boardCardDates(context, sprint)).save({ session });
      return {
        updatedCard: { ...updatedCard, files: linked.files, subtasks: linked.subtasks, completedAt: linked.completedAt },
        link: { id: linked.id, boardId: context.boardId },
      };
    });
    if (result.link) await this.publishCard(result.link.id, result.link.boardId, false);
    return CardPbMapper.toResponse(result.updatedCard, sprint);
  }

  async getCardsInSprint(
    sprintId: string,
    userId: string,
  ): Promise<CardPbResponse[]> {
    const sprint = await this.sprintRepository.findById(sprintId);
    if (!sprint) throw new AppError("El sprint consultado no existe", 404);
    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      sprint.groupId.toString(),
      userId,
      ["admin", "collaborator"],
      { softwareOnly: true },
    );
    if (!hasPermission) {
      throw new AppError(
        "El usuario no tiene permiso para realizar esta acción o el grupo no existe",
        403,
      );
    }
    const cards = await this.cardPBRepository.findBySprint(sprintId);
    return cards.map((card) => CardPbMapper.toResponse(card, sprint));
  }

  async exportToBoard(
    data: ExportToBoardInput,
    userId: string,
  ): Promise<CardDetailsResponse> {
    const cardPb = await this.cardPBRepository.findById(data.cardId);
    if (!cardPb)
      throw new AppError("La actividad no existe en el Sprint/Backlog", 404);
    const hasPermission = await this.groupRepository.isMemberAndRoleValid(
      cardPb.groupId.toString(),
      userId,
      ["admin", "collaborator"],
      { softwareOnly: true },
    );
    if (!hasPermission) {
      throw new AppError(
        "El usuario no tiene permiso para realizar esta acción o el grupo no existe",
        403,
      );
    }
    const columnContext = await this.columnRepository.getColumnContext(
      data.columnId,
    );
    if (!columnContext) throw new AppError("La columna destino no existe", 404);
    if (columnContext.groupId !== cardPb.groupId.toString()) {
      throw new AppError(
        "La columna destino no pertenece al grupo de la actividad",
        400,
      );
    }
    const linked = await mongoose.connection.transaction(async session => {
      const current = await this.cardPBRepository.findById(data.cardId, session);
      if (!current) throw new AppError('Tarjeta no encontrada', 404);
      const currentSprint = current.sprintId ? await this.sprintRepository.findById(current.sprintId.toString(), session) : null;
<<<<<<< HEAD
      assertSprintDeadline(currentSprint);
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
      if (currentSprint?.status === 'completado') throw new AppError('El sprint ya está cerrado', 409);
      return this.linkCard(current, columnContext, data.columnId, currentSprint, session);
    }).catch(error => {
      if (error?.code === 11000) throw new AppError('La tarjeta ya fue vinculada. Actualiza el Product Backlog.', 409);
      throw error;
    });
    const card = await this.publishCard(linked.id, columnContext.boardId, linked.created);
    if (!card) throw new AppError('No se pudo vincular la tarjeta', 500);
    return card;
  }

  private async linkCard(
    card: CardPbWithUser,
    board: BoardDates & { boardId: string },
    columnId: string,
    sprint: ISprint | null,
    session: ClientSession,
  ) {
<<<<<<< HEAD
    assertSprintDeadline(sprint);
    await assertBoardWritable(board.boardId, session);
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
    const dates = boardCardDates(board, sprint);
    const existing = await CardModel.findOne({ sourceBacklogId: card._id }).session(session);
    if (existing) {
      const context = await this.columnRepository.getColumnContext(existing.columnId.toString(), session);
      if (context?.boardId !== board.boardId) {
        throw new AppError('Hay tarjetas vinculadas a otro tablero. Usa ese tablero o elimina el vínculo antes de importar.', 409);
      }
      if (sprint) await existing.set(dates).save({ session });
      return { id: existing.id, created: false };
    }
    const linked = await new CardModel({
      sourceBacklogId: card._id,
      columnId,
      title: card.title,
      description: card.description,
      assignedTo: card.assignedTo?._id,
      ...dates,
      priority: card.priority,
      status: card.status,
      completedAt: card.completedAt,
      files: card.files ?? [],
      subtasks: card.subtasks ?? [],
    }).save({ session });
    return { id: linked.id, created: true };
  }

  private async publishCard(cardId: string, boardId: string, created: boolean) {
    const card = await this.cardRepository.findById(cardId);
    if (!card) return null;
    const response = CardMapper.toDetailsResponse(card);
    getIo().to('board:' + boardId).emit(created ? 'card:created' : 'card:updated', response);
    return response;
  }

<<<<<<< HEAD
  private async carryoverSource(id: string, userId: string) {
    const sprint = await this.sprintRepository.findById(id);
    if (!sprint) throw new AppError('Sprint no encontrado', 404);
    if (!(await this.groupRepository.isMemberAndRoleValid(sprint.groupId.toString(), userId, ['admin', 'collaborator'], { softwareOnly: true }))) {
      throw new AppError('Sin acceso al grupo', 403);
    }
    return sprint;
  }

  async getCarryover(id: string, userId: string) {
    const source = await this.carryoverSource(id, userId);
    const { boardId } = source;
    const now = new Date();
    if (!boardId || (source.status !== 'completado' && source.endDate > now)) {
      throw new AppError('Solo puedes exportar pendientes de un sprint con tablero que ya terminó.', 409);
    }
    if (source.carryover) {
      return { sourceName: source.name, pendingCount: 0, exportedCount: source.carryover.count, destinations: [] };
    }
    const [cards, sprints] = await Promise.all([
      this.cardPBRepository.findUnfinishedForCarryover(id, boardId.toString()),
      this.sprintRepository.findByGroup(source.groupId.toString()),
    ]);
    return {
      sourceName: source.name,
      pendingCount: cards.length,
      exportedCount: 0,
      destinations: sprints.filter(sprint =>
        sprint._id.toString() !== id && sprint.status !== 'completado' && sprint.endDate > now &&
        (sprint.status !== 'activo' || (sprint.boardId && !sprint.boardId.equals(boardId))),
      ).map(SprintMapper.toResponse),
    };
  }

  async carryOverPending(id: string, data: CarryoverSprintInput, userId: string) {
    const { groupId } = await this.carryoverSource(id, userId);
    const result = await mongoose.connection.transaction(async session => {
      const source = await this.sprintRepository.findById(id, session);
      if (!source?.boardId || (source.status !== 'completado' && source.endDate > new Date())) {
        throw new AppError('Solo puedes exportar pendientes de un sprint con tablero que ya terminó.', 409);
      }
      if (source.carryover) throw new AppError('Los pendientes de este sprint ya fueron exportados.', 409);

      const pending = await this.cardPBRepository.findUnfinishedForCarryover(id, source.boardId.toString(), session);
      if (!pending.length) throw new AppError('Este sprint no tiene tarjetas pendientes para exportar.', 409);

      let destination: ISprint;
      if (data.mode === 'new') {
        assertSprintDeadline(data.sprint);
        destination = await this.sprintRepository.create({
          ...data.sprint, groupId: groupId.toString(), status: 'planificado',
        }, session);
      } else {
        const target = await this.sprintRepository.findById(data.sprintId, session);
        if (!target || target._id.toString() === id || !target.groupId.equals(groupId)) {
          throw new AppError('Elige otro sprint del mismo grupo.', 400);
        }
        assertSprintDeadline(target);
        if (target.status === 'completado') throw new AppError('El sprint destino ya está cerrado.', 409);
        // Serialize with import, closure, and deletion of the destination.
        await this.sprintRepository.update(target._id.toString(), { status: target.status }, session);
        destination = target;
      }

      const newIssues = await CardPBModel.insertMany(pending.map(card => ({
        groupId, sprintId: destination._id, startDate: destination.startDate, dueDate: destination.endDate,
        title: card.title, description: card.description, priority: card.priority, status: card.status,
        assignedTo: card.assignedTo, files: card.files, subtasks: card.subtasks,
      })), { session });

      const boardId = destination.status === 'activo' ? destination.boardId?.toString() : undefined;
      let cardIds: string[] = [];
      if (destination.status === 'activo') {
        if (!boardId || source.boardId.equals(boardId)) throw new AppError('El sprint destino debe tener otro tablero.', 409);
        await assertBoardWritable(boardId, session);
        const columns = await ColumnModel.find({ boardId }).session(session).lean();
        const column = orderBoardColumns(columns)[0];
        if (!column) throw new AppError('El tablero destino necesita una columna para recibir las tarjetas.', 409);
        const context = await this.columnRepository.getColumnContext(column._id.toString(), session);
        if (!context || context.groupId !== groupId.toString()) throw new AppError('El tablero destino no pertenece al grupo.', 409);
        const dates = boardCardDates(context, destination);
        const boardCards = await CardModel.insertMany(newIssues.map(issue => ({
          columnId: column._id, sourceBacklogId: issue._id, ...dates,
          title: issue.title, description: issue.description, priority: issue.priority,
          status: issue.status, assignedTo: issue.assignedTo, files: issue.files, subtasks: issue.subtasks,
        })), { session });
        cardIds = boardCards.map(card => card.id);
      }

      await this.sprintRepository.update(id, {
        status: 'completado', carryover: { sprintId: destination._id, count: newIssues.length },
      }, session);
      return { sprint: destination, boardId, cardIds, count: newIssues.length };
    });
    if (result.boardId) {
      const boardId = result.boardId;
      await Promise.all(result.cardIds.map(cardId => this.publishCard(cardId, boardId, true)));
    }
    return { sprint: SprintMapper.toResponse(result.sprint), count: result.count };
  }

  async transition(id: string, status: 'activo' | 'completado', userId: string, columnId?: string, templateId?: string, retainPending?: boolean) {
=======
  async transition(id: string, status: 'activo' | 'completado', userId: string, columnId?: string, templateId?: string) {
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
    const previous = await this.sprintRepository.findById(id);
    if (!previous) throw new AppError('Sprint no encontrado', 404);
    const groupId = previous.groupId.toString();
    if (!(await this.groupRepository.isMemberAndRoleValid(groupId, userId, ['admin', 'collaborator'], { softwareOnly: true }))) {
      throw new AppError('Sin acceso al grupo', 403);
    }
<<<<<<< HEAD
    await closeExpiredSprints(groupId);
    const result = await mongoose.connection.transaction(async session => {
      const sprint = await this.sprintRepository.findById(id, session);
      if (!sprint) throw new AppError('Sprint no encontrado', 404);
      assertSprintDeadline(sprint);
      if (status === 'completado') {
        if (sprint.status !== 'activo') throw new AppError('Solo puedes completar un sprint activo', 409);
        if (!retainPending || !sprint.boardId) {
          await this.cardPBRepository.returnSprintIssuesToBacklog(groupId, id, session, true);
        }
        const updated = await this.sprintRepository.update(id, { status }, session);
        if (!updated) throw new AppError('Sprint no encontrado', 404);
        return { sprint: updated, boardId: sprint.boardId?.toString() ?? null, links: [] };
=======
    const result = await mongoose.connection.transaction(async session => {
      const sprint = await this.sprintRepository.findById(id, session);
      if (!sprint) throw new AppError('Sprint no encontrado', 404);
      if (status === 'completado') {
        if (sprint.status !== 'activo') throw new AppError('Solo puedes completar un sprint activo', 409);
        await this.cardPBRepository.returnSprintIssuesToBacklog(groupId, id, session, true);
        const updated = await this.sprintRepository.update(id, { status }, session);
        if (!updated) throw new AppError('Sprint no encontrado', 404);
        return { sprint: updated, boardId: null, links: [] };
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
      }

      if (sprint.status !== 'planificado') throw new AppError('Solo puedes iniciar un sprint planificado', 409);
      if (await SprintModel.exists({ groupId, status: 'activo' }).session(session)) {
        throw new AppError('Completa primero el sprint activo', 409);
      }
      const cards = await this.cardPBRepository.findBySprint(id, session);
      if (!cards.length) throw new AppError('Añade al menos una tarjeta al sprint', 400);
      let destination;
      let destinationColumnId;
      if (columnId) {
        destination = await this.columnRepository.getColumnContext(columnId, session);
        if (!destination || destination.groupId !== groupId) throw new AppError('Destino inválido', 400);
<<<<<<< HEAD
        const priorDeadline = await boardSprintDeadline(destination.boardId, session);
        if (priorDeadline && priorDeadline < sprint.endDate) {
          throw new AppError('El tablero quedará en solo lectura antes de que termine este sprint.', 409);
        }
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
        destinationColumnId = columnId;
      } else {
        const board = await this.boardRepository.createWithTemplate({
          title: sprint.name, description: sprint.goal, groupId,
          startDate: sprint.startDate, endDate: sprint.endDate,
        }, templateId, session);
        destination = { boardId: board._id.toString(), startDate: board.startDate, endDate: board.endDate };
        destinationColumnId = board.columns[0]._id.toString();
      }
      const links = [];
      for (const card of cards) links.push(await this.linkCard(card, destination, destinationColumnId, sprint, session));
      const updated = await this.sprintRepository.update(id, {
        status, boardId: new mongoose.Types.ObjectId(destination.boardId),
      }, session);
      if (!updated) throw new AppError('Sprint no encontrado', 404);
      return { sprint: updated, boardId: destination.boardId, links };
    }).catch(error => {
      if (error?.code === 11000) throw new AppError('El sprint o sus tarjetas ya están vinculados. Actualiza la planificación.', 409);
      throw error;
    });

    if (result.boardId) {
      const boardId = result.boardId;
<<<<<<< HEAD
      const sprint = await boardSprint(boardId);
      getIo().to('board:' + boardId).emit('board:sprintDeadline', {
        boardId, sprintEndDate: sprint?.endDate.toISOString() ?? null,
        sprintId: sprint?._id.toString() ?? null, sprintCompleted: sprint?.status === 'completado',
      });
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
      await Promise.all(result.links.map(link => this.publishCard(link.id, boardId, link.created)));
    }
    return SprintMapper.toResponse(result.sprint);
  }
}
