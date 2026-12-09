import { z } from 'zod';
import { mongoIdSchema } from '../../utils/idValidator';
import { IBoard } from '../../models/Board';
import { dateRangeSchema, datesInOrder } from './dateRange';

export const createBoardInputSchema = dateRangeSchema.extend({
  title: z.string().min(2, { error: 'El título debe tener al menos 2 caracteres' }).max(150),
  description: z.string().optional().default(''),
  groupId: mongoIdSchema,
  templateId: z.string().optional(),
}).refine(datesInOrder, {
  error: 'La fecha de vencimiento debe ser posterior a la fecha de inicio',
  path: ['endDate'],
});
export type CreateBoardInput = z.infer<typeof createBoardInputSchema>;

export const updateBoardInputSchema = z.object({
  id: mongoIdSchema,
  title: z.string().min(2).max(150).optional(),
  description: z.string().optional(),
});
export type UpdateBoardInput = z.infer<typeof updateBoardInputSchema>;

export const applyBoardTemplateInputSchema = z.object({
  boardId: mongoIdSchema,
  templateId: z.string().min(1),
});
export type ApplyBoardTemplateInput = z.infer<typeof applyBoardTemplateInputSchema>;

export const deleteBoardInputSchema = mongoIdSchema;
export type DeleteBoardInput = z.infer<typeof deleteBoardInputSchema>;

export type CreateBoardDatabase = Pick<IBoard,
'description' |
'title' | 'startDate' | 'endDate'>&
{
  groupId: string
};

export type UpdateBoardDatabase = Partial<Pick<IBoard, 'description' | 'title'>>;