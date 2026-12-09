import dotenv from 'dotenv';
import { EnvDto, envSchema } from '../utils/EnvDto';
import { ZodError } from 'zod';
dotenv.config();

let env: EnvDto;

try {

  env = envSchema.parse({
    port: process.env.PORT,
    mongodburi: process.env.MONGODB_URI,
    jwtsecret: process.env.JWT_SECRET,
    corsOrigin: process.env.CORS_ORIGIN,
    frontendUrl: process.env.FRONTEND_URL || undefined,
    serverUrl: process.env.SERVER_URL,
    supabaseUrl: process.env.SUPABASE_URL,
    supabaseKey: process.env.SUPABASE_SECRET_KEY,
    cloudinaryName: process.env.CLOUDINARY_CLOUD_NAME,
    cloudinaryApiKey: process.env.CLOUDINARY_API_KEY,
    otpEmailProvider: process.env.OTP_EMAIL_PROVIDER || undefined,
    smtpHost: process.env.SMTP_HOST,
    smtpPort: process.env.SMTP_PORT || undefined,
    smtpSecure: process.env.SMTP_SECURE || undefined,
    smtpUser: process.env.SMTP_USER,
    smtpPassword: process.env.SMTP_PASSWORD,
    smtpFromEmail: process.env.SMTP_FROM_EMAIL?.trim() || undefined,
    smtpFromName: process.env.SMTP_FROM_NAME?.trim() || undefined,
    resendApiKey: process.env.RESEND_API_KEY,
    otpFromEmail: process.env.OTP_FROM_EMAIL,
    cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET,
  });

} catch (error: unknown) {
  
  const errorMessage = error instanceof ZodError ? error.message : 'Error desconocido';
  throw new Error(`Variables de entorno no configuradas ${errorMessage}`);

}

export default env;
