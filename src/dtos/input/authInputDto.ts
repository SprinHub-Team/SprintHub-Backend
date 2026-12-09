import { z } from 'zod';
import { uploadFileInputRequestSchema } from '../../utils/FileDto';

export const newPasswordSchema = z.string().min(6, { error: 'La contraseña debe tener al menos 6 caracteres' })
  .refine(password => Buffer.byteLength(password, 'utf8') <= 72, { error: 'La contraseña supera el máximo de 72 bytes' });

export const passwordCodeSchema = z.object({
  requestId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/, 'Ingresa los 6 dígitos del código'),
});

export const passwordRecoveryRequestSchema = z.object({ email: z.email() });
export const passwordRecoveryConfirmSchema = passwordRecoveryRequestSchema.extend({
  ...passwordCodeSchema.shape,
  password: newPasswordSchema,
});

export const registerInputSchema = z.object({
  name: z.string().min(2, { error: 'El nombre debe tener al menos 2 caracteres' }).max(100),
  email: z.email({ error: 'Debe ser un correo electrónico válido' }),
  document: z.string().min(5, { error: 'El documento debe tener al menos 5 caracteres' }),
  password: newPasswordSchema,
  ...passwordCodeSchema.shape,
  profilePicture: uploadFileInputRequestSchema.optional()
});
export type RegisterInput = z.infer<typeof registerInputSchema>;

export const loginInputSchema = z.object({
  email: z.email({ error: 'Formato de correo inválido' }),
  password: z.string().min(1, { error: 'La contraseña es obligatoria' }),
});
export type LoginInput = z.infer<typeof loginInputSchema>;
