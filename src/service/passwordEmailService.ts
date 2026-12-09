import nodemailer from 'nodemailer';
import env from '../config/env';
import AppError from '../errors/AppError';
import { emailCodeLifetime } from '../utils/emailCode';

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
  private readonly smtpFrom = env.smtpFromEmail
    ? { name: env.smtpFromName ?? 'SprintHub', address: env.smtpFromEmail }
    : env.otpFromEmail || (env.smtpUser && env.smtpHost?.toLowerCase() !== 'smtp-relay.brevo.com'
      ? { name: env.smtpFromName ?? 'SprintHub', address: env.smtpUser }
      : undefined);

  assertConfigured() {
    const configured = this.provider === 'smtp' ? this.smtp && this.smtpFrom : env.resendApiKey && env.otpFromEmail;
    if (!configured) throw new AppError('El envío de códigos por correo aún no está configurado.', 503);
  }

  async send(email: string, code: string, requestId: string) {
    this.assertConfigured();
    const subject = 'Tu código de verificación de SprintHub';
    const minutes = emailCodeLifetime / 60_000;
    const text = `Tu código de SprintHub es ${code}. Vence en ${minutes} minutos. Si no lo solicitaste, ignora este mensaje.`;
    const safeCode = code.replace(/[^0-9]/g, '');
    const html = `<!doctype html>
<html lang="es">
<body style="margin:0;background:#f1f5f9;color:#0f172a;font-family:Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9">
    <tr><td align="center" style="padding:32px 16px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #cbd5e1;border-radius:16px">
        <tr><td style="padding:24px 28px;background:#0f172a;color:#ffffff;border-radius:15px 15px 0 0;font-size:22px;font-weight:bold">SprintHub</td></tr>
        <tr><td style="padding:28px">
          <h1 style="margin:0 0 16px;font-size:24px">Tu código de verificación</h1>
          <p style="margin:0 0 20px;line-height:1.5">Ingresa este código en SprintHub para continuar.</p>
          <p style="margin:0 0 20px;padding:16px;text-align:center;background:#eff6ff;color:#1d4ed8;border-radius:12px;font-family:monospace;font-size:32px;font-weight:bold;letter-spacing:6px">${safeCode}</p>
          <p style="margin:0 0 12px;line-height:1.5">Vence en <strong>${minutes} minutos</strong>. No compartas este código.</p>
          <p style="margin:0;color:#475569;line-height:1.5">Si no solicitaste este código, puedes ignorar el mensaje.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
    await this.sendMessage({ email, requestId, subject, text, html });
  }

  async sendMessage({ email, requestId, subject, text, html }: {
    email: string;
    requestId: string;
    subject: string;
    text: string;
    html: string;
  }) {
    this.assertConfigured();
    try {
      if (this.smtp) {
        await this.smtp.sendMail({
          from: this.smtpFrom,
          to: email,
          subject,
          text,
          html,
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
        body: JSON.stringify({ from: env.otpFromEmail, to: [email], subject, text, html }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) throw new Error('El proveedor rechazó el mensaje');
    } catch {
      throw new AppError('No se pudo enviar el correo. Inténtalo de nuevo.', 503);
    }
  }
}
