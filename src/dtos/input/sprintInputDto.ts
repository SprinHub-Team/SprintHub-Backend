import { z } from 'zod';
import { mongoIdSchema } from '../../utils/idValidator';
import { dateRangeSchema, datesInOrder } from './dateRange';

export const createSprintInputSchema = dateRangeSchema
  .extend({
    name: z.string().min(2, { error: 'El nombre debe tener al menos 2 caracteres' }).max(100),
    goal: z.string().optional().default(''),
    status: z.literal('planificado').optional().default('planificado'),
    groupId: mongoIdSchema,
  })
  .refine(datesInOrder, {
    error: 'La fecha de fin debe ser posterior a la fecha de inicio',
    path: ['endDate'],
  });

export type CreateSprintInput = z.infer<typeof createSprintInputSchema>;

export const getSprintsByGroupInputSchema = z.object({
  groupId: mongoIdSchema,
});

export type GetSprintsByGroupInput = z.infer<typeof getSprintsByGroupInputSchema>;

export const moveCardToSprintInputSchema = z.object({
  cardId: mongoIdSchema,
  sprintId: mongoIdSchema.nullish().transform(value => value ?? null),
});

export type MoveCardToSprintInput = z.infer<typeof moveCardToSprintInputSchema>;

export const getSprintCardsInputSchema = z.object({
  sprintId: mongoIdSchema,
});

export type GetSprintCardsInput = z.infer<typeof getSprintCardsInputSchema>;

export const exportToBoardInputSchema = z.object({
  cardId: mongoIdSchema,
  columnId: mongoIdSchema,
});

export type ExportToBoardInput = z.infer<typeof exportToBoardInputSchema>;

export const transitionSprintInputSchema = z.union([
  z.object({ status: z.literal('activo'), columnId: mongoIdSchema, templateId: z.never().optional() }),
  z.object({ status: z.literal('activo'), columnId: z.never().optional(), templateId: z.string().optional() }),
  z.object({ status: z.literal('completado'), columnId: z.never().optional(), templateId: z.never().optional() }),
]);