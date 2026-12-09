<<<<<<< HEAD
import { assertBoardWritable, assertCardWritable } from './sprintAccess';
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
import mongoose from 'mongoose';
import { CardPBModel } from '../models/CardPB';
import { CardDetailsResponse } from '../dtos/response/cardResponseDto';
import { CreateCardInput, RemoveCardFileInput, UpdateCardInput } from '../dtos/input/cardInputDto';
import SupabaseStorageService from './storage/supabaseStorageService';
import { UploadFileInputRequest } from '../utils/FileDto';
import { ColumnRepository } from '../repository/columnRepository';
import { GroupRepository } from '../repository/groupRepository';
import { CardRepository } from '../repository/cardRepository';
import { UserRepository} from '../repository/userRepository';
import ValidationError from '../errors/ValidationError';
import { isFinalColumn } from '../utils/templates';
import { CardMapper } from '../mappers/cardMapper';



export class CardService{

    constructor(
        private readonly cardRepository: CardRepository,
        private readonly columnRepository: ColumnRepository,
        private readonly userRepository: UserRepository,
        private readonly groupRepository: GroupRepository,
        private readonly supabaseStorageService: SupabaseStorageService,
    ){}

    async create(data: CreateCardInput, userId: string): Promise<{card: CardDetailsResponse, boardId: string}>{

        const columnContext = await this.columnRepository.getColumnContext(data.columnId);
        if(!columnContext){
            throw new ValidationError('la columna relacionada no existe');
        }

        const hasPermission = await this.groupRepository.isMemberAndRoleValid(
        columnContext.groupId,
        userId,
        ['admin', 'collaborator'],
        );

        if(!hasPermission){
            throw new ValidationError('El usuario no tiene permiso para realizar esta acción');
        }

        if (data.assignedTo && !await this.groupRepository.isMember(columnContext.groupId, data.assignedTo)) {
            throw new ValidationError('El responsable debe pertenecer al grupo');
        }
        await assertBoardWritable(columnContext.boardId);
        try{

        const card = await this.cardRepository.create({
            title: data.title,
            description: data.description,
            columnId: data.columnId,
            assignedTo: data.assignedTo,
            priority: data.priority,
            startDate: columnContext.startDate,
            dueDate: columnContext.endDate,
        }); 

        return {card: CardMapper.toDetailsResponse(card), boardId: columnContext.boardId}

        }catch(error: unknown){

            const errorMessage = error instanceof Error ? error.message : 'Error desconocido';
            throw new ValidationError(`No se ha podido crear la tarjeta ${errorMessage}`);

        }

    }

    async update(data: UpdateCardInput, userId: string): Promise<{card: CardDetailsResponse, boardId: string}>{

        const cardContext = await this.cardRepository.getCardContext(data.cardId);
        if(!cardContext){
            throw new ValidationError('La card que se intenta actualizar no existe');
        }

        const hasPermission = await this.groupRepository.isMemberAndRoleValid(
        cardContext.groupId,
        userId,
        ['admin', 'collaborator'],
        );

        if(!hasPermission){
            throw new ValidationError('El usuario no tiene permiso para realizar esta acción');
        }

        if (data.assignedTo && !await this.groupRepository.isMember(cardContext.groupId, data.assignedTo)) {
            throw new ValidationError('El responsable debe pertenecer al grupo');
        }
        const destination = await this.columnRepository.getColumnContext(data.columnId);
        if (!destination || destination.boardId !== cardContext.boardId) {
            throw new ValidationError('La columna destino debe pertenecer al mismo tablero');
        }
        const card = await mongoose.connection.transaction(async session => {
<<<<<<< HEAD
            await assertCardWritable(cardContext.boardId, cardContext.sourceBacklogId, session);
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
            const previous = await this.cardRepository.findById(data.cardId, session);
            if (!previous) throw new ValidationError('Tarjeta no encontrada');
            let status = data.status;
            if (status === undefined && previous.columnId.toString() !== data.columnId) {
                if (isFinalColumn(destination.name)) {
                    status = 'completada';
                } else if (previous.status === 'completada') {
                    const origin = await this.columnRepository.getColumnContext(previous.columnId.toString(), session);
                    if (origin && isFinalColumn(origin.name)) status = 'pendiente';
                }
            }
            if (data.subtask) await this.cardRepository.changeSubtask(data.cardId, data.subtask, session);
            const fields = {
                description: data.description,
                title: data.title,
                assignedTo: data.assignedTo,
                priority: data.priority,
                status,
                completedAt: status === undefined ? undefined : status === 'completada' ? previous.completedAt ?? new Date() : null,
            };
            const updated = await this.cardRepository.update(data.cardId, { ...fields, columnId: data.columnId }, session);
            if (!updated) throw new ValidationError('No se pudo actualizar la tarjeta');
            if (updated.sourceBacklogId) {
                await CardPBModel.updateOne({ _id: updated.sourceBacklogId }, {
                    ...fields,
                    subtasks: data.subtask ? updated.subtasks : undefined,
                }, { session });
            }
            return updated;
        });
        return { card: CardMapper.toDetailsResponse(card), boardId: cardContext.boardId };
    }

    async delete(id: string, userId: string): Promise<string>{

        const cardContext = await this.cardRepository.getCardContext(id);
        if(!cardContext){
            throw new ValidationError('La card que se intenta eliminar no existe');
        }

        const hasPermission = await this.groupRepository.isMemberAndRoleValid(
        cardContext.groupId,
        userId,
        ['admin'],
        );

        if(!hasPermission){
            throw new ValidationError('El usuario no tiene permiso para realizar esta acción');
        }
        
        await assertCardWritable(cardContext.boardId, cardContext.sourceBacklogId);
        const filesPath = await this.cardRepository.getFilesPathByCardId(id);

        const eliminado = await this.cardRepository.delete(id);

        if(!eliminado){
            throw new ValidationError('La tarjeta que se intenta elminar no existe');
        }

        if(filesPath.length > 0){

        await this.supabaseStorageService.deleteUnreferencedCardFiles(filesPath);

        }

        return cardContext.boardId;

    }

    async addFile(cardId: string, fileData: UploadFileInputRequest, userId: string): Promise<{card: CardDetailsResponse, boardId: string}> {
        
        const cardContext = await this.cardRepository.getCardContext(cardId);
        if(!cardContext){
            throw new ValidationError('La card a la que se intenta adjuntar un archivo no existe');
        }

        const hasPermission = await this.groupRepository.isMemberAndRoleValid(
        cardContext.groupId,
        userId,
        ['admin', 'collaborator'],
        );

        if(!hasPermission){
            throw new ValidationError('El usuario no tiene permiso para realizar esta acción');
        }

<<<<<<< HEAD
        await assertCardWritable(cardContext.boardId, cardContext.sourceBacklogId);
        const file = await this.supabaseStorageService.upload({ ...fileData, path: 'CardsFiles' });
        try {
            const card = await mongoose.connection.transaction(async session => {
                await assertCardWritable(cardContext.boardId, cardContext.sourceBacklogId, session);
=======
        const file = await this.supabaseStorageService.upload({ ...fileData, path: 'CardsFiles' });
        try {
            const card = await mongoose.connection.transaction(async session => {
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
                const updated = await this.cardRepository.addFile(cardId, file, session);
                if (!updated) throw new ValidationError('No se pudo adjuntar el archivo');
                if (updated.sourceBacklogId) {
                    await CardPBModel.updateOne({ _id: updated.sourceBacklogId }, { $push: { files: file } }, { session });
                }
                return updated;
            });
            return { card: CardMapper.toDetailsResponse(card), boardId: cardContext.boardId };
        } catch (error) {
            await this.supabaseStorageService.deleteUnreferencedCardFiles([file.path]);
            throw error;
        }
    }

    async removeFile(data: RemoveCardFileInput, userId: string): Promise<{card: CardDetailsResponse, boardId: string}> {

        const cardContext = await this.cardRepository.getCardContext(data.cardId);
        if(!cardContext){
            throw new ValidationError('La card a la que se eliminar un archivo no existe');
        }

        const hasPermission = await this.groupRepository.isMemberAndRoleValid(
        cardContext.groupId,
        userId,
        ['admin', 'collaborator'],
        );

        if(!hasPermission){
            throw new ValidationError('El usuario no tiene permiso para realizar esta acción');
        }
        
        const card = await mongoose.connection.transaction(async session => {
<<<<<<< HEAD
            await assertCardWritable(cardContext.boardId, cardContext.sourceBacklogId, session);
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
            const updated = await this.cardRepository.removeFile(data, session);
            if (!updated) throw new ValidationError('No se pudo retirar el archivo');
            if (updated.sourceBacklogId) {
                await CardPBModel.updateOne(
                    { _id: updated.sourceBacklogId }, { $pull: { files: { path: data.filePath } } }, { session },
                );
            }
            return updated;
        });
        await this.supabaseStorageService.deleteUnreferencedCardFiles([data.filePath]);

        return {card: CardMapper.toDetailsResponse(card), boardId: cardContext.boardId}
    }
}