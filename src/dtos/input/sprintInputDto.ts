import { z } from 'zod';
import { mongoIdSchema } from '../../utils/idValidator';
import { dateRangeSchema, datesInOrder } from './dateRange';

<<<<<<< HEAD
const sprintFields = dateRangeSchema.extend({
  name: z.string().trim().min(2, { error: 'El nombre debe tener al menos 2 caracteres' }).max(100),
  goal: z.string().optional().default(''),
});

const sprintDateError = {
  error: 'La fecha de fin debe ser posterior a la fecha de inicio',
  path: ['endDate'],
};

export const createSprintInputSchema = sprintFields.extend({
    status: z.literal('planificado').optional().default('planificado'),
    groupId: mongoIdSchema,
  })
  .refine(datesInOrder, sprintDateError);
=======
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
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0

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
<<<<<<< HEAD
  z.object({ status: z.literal('completado'), columnId: z.never().optional(), templateId: z.never().optional(), retainPending: z.boolean().optional() }),
]);

export const carryoverSprintInputSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('existing'), sprintId: mongoIdSchema }),
  z.object({ mode: z.literal('new'), sprint: sprintFields.refine(datesInOrder, sprintDateError) }),
]);

export type CarryoverSprintInput = z.infer<typeof carryoverSprintInputSchema>;
=======
  z.object({ status: z.literal('completado'), columnId: z.never().optional(), templateId: z.never().optional() }),
]);
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
