import { z } from 'zod';
import { newPasswordSchema, passwordCodeSchema } from './authInputDto';
import { mongoIdSchema } from '../../utils/idValidator';
import { uploadFileInputRequestSchema } from '../../utils/FileDto';

export const updateUserInputSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  email: z.email().optional(),
  document: z.string().min(5).optional(),
  password: newPasswordSchema.optional(),
  requestId: passwordCodeSchema.shape.requestId.optional(),
  code: passwordCodeSchema.shape.code.optional(),
  emailRequestId: passwordCodeSchema.shape.requestId.optional(),
  emailCode: passwordCodeSchema.shape.code.optional(),
  profilePicture: uploadFileInputRequestSchema.optional()
});
export type UpdateUserInput = z.infer<typeof updateUserInputSchema>;

export const deleteUserInputSchema = mongoIdSchema;
export type DeleteUserInput = z.infer<typeof deleteUserInputSchema>;

export const getUserByIdInputSchema = mongoIdSchema;
export type GetUserByIdInput = z.infer<typeof getUserByIdInputSchema>;
