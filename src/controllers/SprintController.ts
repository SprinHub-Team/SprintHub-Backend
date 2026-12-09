import { mongoIdSchema } from '../utils/idValidator';
import { Request, Response, NextFunction } from 'express';
import { SprintService } from '../service/sprintService';
import {
  createSprintInputSchema,
  getSprintsByGroupInputSchema,
  moveCardToSprintInputSchema,
  getSprintCardsInputSchema,
  exportToBoardInputSchema,
  transitionSprintInputSchema,
<<<<<<< HEAD
  carryoverSprintInputSchema,
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
} from '../dtos/input/sprintInputDto';
export class SprintController{

    constructor(private sprintService: SprintService){}

    async delete(req: Request, res: Response, next: NextFunction) {
        try {
            await this.sprintService.deleteSprint(mongoIdSchema.parse(req.params.sprintId), req.user.userId);
            res.status(204).end();
        } catch (error) { next(error); }
    }

    async transition(req: Request, res: Response, next: NextFunction) {
        try {
            const data = transitionSprintInputSchema.parse(req.body);
<<<<<<< HEAD
            res.json(await this.sprintService.transition(mongoIdSchema.parse(req.params.sprintId), data.status, req.user.userId, data.columnId, data.templateId, 'retainPending' in data ? data.retainPending : undefined));
        } catch (error) { next(error); }
    }

    async getCarryover(req: Request, res: Response, next: NextFunction) {
        try {
            res.json(await this.sprintService.getCarryover(mongoIdSchema.parse(req.params.sprintId), req.user.userId));
        } catch (error) { next(error); }
    }

    async carryOverPending(req: Request, res: Response, next: NextFunction) {
        try {
            const data = carryoverSprintInputSchema.parse(req.body);
            res.json(await this.sprintService.carryOverPending(mongoIdSchema.parse(req.params.sprintId), data, req.user.userId));
=======
            res.json(await this.sprintService.transition(mongoIdSchema.parse(req.params.sprintId), data.status, req.user.userId, data.columnId, data.templateId));
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
        } catch (error) { next(error); }
    }
    async create(req: Request, res: Response, next: NextFunction){
        try{
            const userId = req.user.userId;
            const data = createSprintInputSchema.parse(req.body);
            const sprint = await this.sprintService.createSprint(data, userId);
            return res.status(201).json(sprint);
        } catch (error){
            next(error);
        }
    }

    async getByGroup(req: Request, res: Response, next: NextFunction){
        try{
            const userId = req.user.userId;
            const { groupId } = getSprintsByGroupInputSchema.parse(req.params);
            const sprints = await this.sprintService.getSprintsByGroup(groupId, userId);
            return res.status(200).json(sprints);
        } catch (error){
            next(error);
        }
    }

    async moveCard(req: Request, res: Response, next: NextFunction){
        try{
            const userId = req.user.userId;
            const data = moveCardToSprintInputSchema.parse({
                cardId: req.params.cardId,
                sprintId: req.body.sprintId,
            });
            const card = await this.sprintService.moveCardToSprint(data, userId);
            return res.status(200).json(card);
        } catch (error){
            next(error);
        }
    }

    async getSprintCards(req: Request, res: Response, next: NextFunction){
        try{
            const userId = req.user.userId;
            const { sprintId } = getSprintCardsInputSchema.parse(req.params);
            const cards = await this.sprintService.getCardsInSprint(sprintId, userId);
            return res.status(200).json(cards);
        } catch (error) {
            next(error);
        }
    }

    async exportToBoard(req: Request, res: Response, next: NextFunction){
        try{
            const userId = req.user.userId;
            const data = exportToBoardInputSchema.parse({
                cardId: req.params.cardId,
                columnId: req.body.columnId,
            });
            const newCard = await this.sprintService.exportToBoard(data, userId);
            return res.status(200).json({message: 'actividad exportada correctamente al tablero exitosamente', data: newCard});
        } catch (error){
            next(error);
        }
    }
    
}
