import { randomUUID } from 'node:crypto';
import type { ClientSession } from 'mongoose';
import { EmailAddressChallenge } from '../models/EmailAddressChallenge';
import type { UserRepository } from '../repository/userRepository';
import type { PasswordEmailService } from './passwordEmailService';
import AppError from '../errors/AppError';
import { createEmailCode, emailCodeAttempts, emailCodeCooldown, emailCodeDigest, emailCodeLifetime } from '../utils/emailCode';

const invalidCode = () => new AppError('El código de este correo es incorrecto, venció o ya se utilizó.', 400);

export class EmailAddressVerificationService {
  constructor(private readonly users: UserRepository, private readonly mail: PasswordEmailService) {}

  async request(email: string, userId?: string) {
    this.mail.assertConfigured();
    if (await this.users.findByEmail(email)) {
      if (userId) throw new AppError('El correo electrónico ya está registrado.', 409);
      return { requestId: randomUUID() };
    }

    const { requestId, code } = createEmailCode();
    const scope = this.scope(email, userId);
    const now = Date.now();
    try {
      await EmailAddressChallenge.updateOne({
        _id: scope, requestedAt: { $lte: new Date(now - emailCodeCooldown) },
      }, { $set: {
        email, requestId, digest: emailCodeDigest(scope, requestId, code),
        requestedAt: new Date(now), expiresAt: new Date(now + emailCodeLifetime), remainingAttempts: emailCodeAttempts,
      } }, { upsert: true });
    } catch (error) {
      if ((error as { code?: number })?.code !== 11000) throw error;
      throw new AppError('Espera un minuto para solicitar otro código.', 429);
    }
    try {
      await this.mail.send(email, code, requestId);
    } catch {
      await EmailAddressChallenge.deleteOne({ _id: scope, requestId });
      throw new AppError('No se pudo enviar el código a ese correo. Revisa la dirección e inténtalo de nuevo.', 503);
    }
    return { requestId };
  }

  private scope(email: string, userId?: string) {
    return userId ? `email-change:${userId}` : `registration:${email.toLowerCase()}`;
  }

  async check(email: string, requestId?: string, code?: string, userId?: string) {
    if (!requestId || !code) throw new AppError('Confirma el código enviado a esa dirección.', 400);
    const scope = this.scope(email, userId);
    const filter = { _id: scope, email, requestId, remainingAttempts: { $gt: 0 } };
    const digest = emailCodeDigest(scope, requestId, code);
    const expiresAt = { $gt: new Date() };
    if (!(await EmailAddressChallenge.exists({ ...filter, expiresAt, digest }))) {
      await EmailAddressChallenge.updateOne({ ...filter, expiresAt, digest: { $ne: digest } }, { $inc: { remainingAttempts: -1 } });
      throw invalidCode();
    }
    return { ...filter, digest };
  }

  async consume(proof: Awaited<ReturnType<EmailAddressVerificationService['check']>>, session: ClientSession) {
    const consumed = await EmailAddressChallenge.deleteOne({ ...proof, expiresAt: { $gt: new Date() } }, { session });
    if (!consumed.deletedCount) throw invalidCode();
  }
}
