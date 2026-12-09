import z from 'zod';
import { mongoIdSchema } from './idValidator';

export const JwtPayloadSchema = z.object({
    userId: mongoIdSchema,
    tokenVersion: z.number().int().nonnegative().optional(),
});

export type JwtPayload = z.infer<typeof JwtPayloadSchema>;