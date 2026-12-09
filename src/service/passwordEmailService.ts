import nodemailer from 'nodemailer';
import env from '../config/env';
import AppError from '../errors/AppError';

export function createOtpSmtpTransport() {
  const { smtpHost, smtpPort, smtpUser, smtpPassword } = env;
  if (!smtpHost || !smtpUser || !smtpPassword) return null;

  const secure = env.smtpSecure ?? smtpPort === 465;
  const password = smtpHost.toLowerCase() === 'smtp.gmail.com'
    ? smtpPassword.replace(/\s+/g, '')
    : smtpPassword;
  if (!password) return null;

  return nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure,
    requireTLS: !secure,
    auth: { user: smtpUser, pass: password },
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 10_000,
  });
}

export class PasswordEmailService {
  private readonly provider = env.otpEmailProvider ?? (env.smtpHost ? 'smtp' : 'resend');
  private readonly smtp = this.provider === 'smtp' ? createOtpSmtpTransport() : null;

  assertConfigured() {
    const configured = this.provider === 'smtp' ? this.smtp !== null : env.resendApiKey && env.otpFromEmail;
    if (!configured) throw new AppError('El envío de códigos por correo aún no está configurado.', 503);
  }

  async send(email: string, code: string, requestId: string) {
    this.assertConfigured();
    const subject = 'Tu código de verificación de SprintHub';
    const text = `Tu código de SprintHub es ${code}. Vence en 10 minutos. Si no lo solicitaste, ignora este mensaje.`;

    try {
      if (this.smtp) {
        await this.smtp.sendMail({
          from: env.otpFromEmail || { name: 'SprintHub', address: env.smtpUser! },
          to: email,
          subject,
          text,
        });
        return;
      }

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + env.resendApiKey,
          'Content-Type': 'application/json',
          'Idempotency-Key': requestId,
        },
        body: JSON.stringify({ from: env.otpFromEmail, to: [email], subject, text }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error('El proveedor rechazó el mensaje');
    } catch {
      throw new AppError('No se pudo enviar el código. Inténtalo de nuevo.', 503);
    }
  }
}
