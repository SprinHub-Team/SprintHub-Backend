import { assertBoardWritable, boardSprint, boardSprintDeadlines } from './sprintAccess';
import mongoose from 'mongoose';
import { BoardDetailsResponse, BoardResponse } from '../dtos/response/boardResponseDto';
import { ApplyBoardTemplateInput, CreateBoardInput, UpdateBoardInput } from '../dtos/input/boardInputDto';
import SupabaseStorageService from './storage/supabaseStorageService';
import { ColumnRepository } from '../repository/columnRepository';
import { BoardRepository} from '../repository/boardRepository';
import { GroupRepository } from '../repository/groupRepository';
import ValidationError from '../errors/ValidationError';
import { BOARD_TEMPLATES } from '../utils/templates';

import { BoardMapper } from '../mappers/boardMapper';
import AppError from '../errors/AppError';


export class BoardService{

    constructor(
        private readonly boardRepository: BoardRepository,
        private readonly groupRepository: GroupRepository,
        private readonly columnRepository: ColumnRepository,
        private readonly supabaseStorageService: SupabaseStorageService
    ){}

    async findByGroupId(groupId: string, userId: string): Promise<BoardResponse[]>{

        const hasPermission = await this.groupRepository.isMemberAndRoleValid(
          groupId,
          userId,
          ['admin', 'collaborator'],
        );

        if(!hasPermission){
            throw new AppError('El usuario no tiene permiso para realizar esta acción o el grupo no existe', 403);
        }

        const boards = await this.boardRepository.findByGroupId(groupId);
        
        const deadlines = await boardSprintDeadlines(boards.map(board => board._id));
        return boards.map(board => BoardMapper.toResponse(board, deadlines.get(board._id.toString())));

    }

    async findBoardById(boardId: string, userId: string): Promise<BoardDetailsResponse> {

        const groupId = await this.boardRepository.getGroupIdByBoardId(boardId);
        if(!groupId){
            throw new ValidationError('El tablero que se intenta obtener no existe');
        }

        const hasPermission = await this.groupRepository.isMemberAndRoleValid(
          groupId,
          userId,
          ['admin', 'collaborator'],
        );

        if(!hasPermission){
            throw new ValidationError('El usuario no tiene permiso para realizar esta acción o el grupo no existe');
        }

        const board = await this.boardRepository.findById(boardId);
        if(!board){
            throw new ValidationError('El tablero que se intenta obtener no existe');
        }

        return BoardMapper.toDetailsResponse(board, await boardSprint(boardId));
    }



    async create(data: CreateBoardInput, userId: string): Promise<BoardDetailsResponse>{

        const hasPermission  = await this.groupRepository.isMemberAndRoleValid(
          data.groupId,
          userId,
          ['admin', 'collaborator']
        );

         if(!hasPermission){
            throw new AppError('El usuario no tiene permiso para realizar esta acción o el grupo u usuario no existen', 403);
        }

        const { templateId, ...boardData } = data;
        const board = await mongoose.connection.transaction(session =>
            this.boardRepository.createWithTemplate(boardData, templateId, session)
        );
        return BoardMapper.toDetailsResponse(board);
        const { templateId, ...boardData } = data;
        const board = await mongoose.connection.transaction(session =>
            this.boardRepository.createWithTemplate(boardData, templateId, session)
        );
        return BoardMapper.toDetailsResponse(board);

    }

    async update(data: UpdateBoardInput, userId: string): Promise<BoardDetailsResponse>{

        const groupId = await this.boardRepository.getGroupIdByBoardId(data.id);
        if(!groupId){
            throw new AppError('El tablero que se intenta actualizar no existe', 404);
        }

        const hasPermission = await this.groupRepository.isMemberAndRoleValid(
          groupId,
          userId,
          ['admin', 'collaborator'],
        );

        if(!hasPermission){
            throw new AppError('El usuario no tiene permiso para realizar esta acción', 403);
        }

        await assertBoardWritable(data.id);
        const board = await this.boardRepository.update(data.id,
            {title: data.title,
            description: data.description
        });

        if(!board){
            throw new AppError('El tablero no se ha podido actualizar.', 500);
        }

        return BoardMapper.toDetailsResponse(board, await boardSprint(data.id));
    }

    async delete(id: string, userId: string): Promise<void>{

        const groupId = await this.boardRepository.getGroupIdByBoardId(id);
        if(!groupId){
            throw new AppError('El tablero que se intenta eliminar no existe', 404);
        }

        const hasPermission = await this.groupRepository.isMemberAndRoleValid(
          groupId,
          userId,
          ['admin'],
        );

        if(!hasPermission){
            throw new AppError('El usuario no tiene permiso para realizar esta acción', 403);
        }

        await assertBoardWritable(id);
        const cardsfilePaths = await this.columnRepository.getCardFilesPathByBoardId(id);

        const eliminado = await this.boardRepository.delete(id);

        if(!eliminado){
            throw new AppError('El tablero que se intenta eliminar no existe', 404);
        }

        if(cardsfilePaths.length > 0){
        await this.supabaseStorageService.deleteUnreferencedCardFiles(cardsfilePaths);
        await this.supabaseStorageService.deleteUnreferencedCardFiles(cardsfilePaths);
        }

    }

    async applyTemplate(data: ApplyBoardTemplateInput, userId: string): Promise<void> {

        const board = await this.boardRepository.findById(data.boardId);
        if (!board) throw new AppError('Tablero no encontrado', 404);

        const groupId = board.groupId._id ? board.groupId._id.toString() : board.groupId.toString();

        const hasPermission = await this.groupRepository.isMemberAndRoleValid(
            groupId,
            userId,
            ['admin', 'collaborator']
        );

        if (!hasPermission) throw new AppError('El usuario no tiene permiso para realizar esta acción', 403);

        await assertBoardWritable(data.boardId);
        const template = BOARD_TEMPLATES.find(t => t.id === data.templateId);
        if (!template) throw new AppError('Plantilla no encontrada', 404);

        for (const column of [...template.columns].sort((a, b) => a.order - b.order)) {
            await this.columnRepository.create({ name: column.title, boardId: data.boardId });
        }
    }
    
}
