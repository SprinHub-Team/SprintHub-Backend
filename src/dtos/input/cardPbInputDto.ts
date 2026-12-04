import { z } from 'zod';
import { mongoIdSchema } from '../../utils/idValidator';
import { createCardInputSchema, updateCardInputSchema } from './cardInputDto';

const titleSchema = z.string().trim().min(2).max(150);

export const createCardPbInputSchema = createCardInputSchema.omit({ columnId: true }).extend({
  title: titleSchema,
  status: updateCardInputSchema.shape.status,
  groupId: mongoIdSchema,
  sprintId: mongoIdSchema.nullable().optional(),
  rank: z.number().finite().optional(),
});
export type CreateCardPbInput = z.infer<typeof createCardPbInputSchema>;

export const updateCardPbInputSchema = updateCardInputSchema.omit({ cardId: true, columnId: true }).extend({
  title: titleSchema.optional(),
  rank: z.number().finite().optional(),
});
export type UpdateCardPbInput = z.infer<typeof updateCardPbInputSchema>;

const optionalNonEmptyString = z.string().optional().transform(value => value?.trim() || undefined);
export const getBacklogInputSchema = z.object({
  groupId: mongoIdSchema,
  search: optionalNonEmptyString,
  assignedTo: optionalNonEmptyString.pipe(mongoIdSchema.optional()),
});
export type GetBacklogInput = z.infer<typeof getBacklogInputSchema>;

export const deleteCardPbInputSchema = mongoIdSchema;
export const exportBacklogCsvInputSchema = mongoIdSchema;

export const reorderBacklogInputSchema = z.object({
  groupId: mongoIdSchema,
  sprintId: mongoIdSchema.nullable(),
  ids: z.array(mongoIdSchema).min(1).max(5000).refine(ids => new Set(ids).size === ids.length, 'Hay tarjetas duplicadas'),
});
