import { randomUUID } from 'node:crypto';
import { createEmailCode, emailCodeAttempts, emailCodeCooldown, emailCodeDigest, emailCodeLifetime } from '../utils/emailCode';
import bcrypt from 'bcrypt';
import { disconnectUserSessions } from '../sockets/realtime';
import type { ClientSession, QueryFilter } from 'mongoose';
import { UserModel, type IUser, type PasswordChallengePurpose } from '../models/User';
import { UserRepository } from '../repository/userRepository';
import type { PasswordEmailService } from './passwordEmailService';
import AppError from '../errors/AppError';

const codeError = () => new AppError('El código es incorrecto, venció o ya se utilizó.', 400);
type Account = Pick<IUser, '_id' | 'email'>;

export class PasswordVerificationService {
  constructor(private readonly users: UserRepository, private readonly mail: PasswordEmailService) {}

  private digest(userId: string, purpose: PasswordChallengePurpose, requestId: string, code: string) {
    return emailCodeDigest(`${userId}:${purpose}`, requestId, code);
  }

  private async issue(account: Account, purpose: PasswordChallengePurpose) {
    const { requestId, code } = createEmailCode();
    const now = Date.now();
    const result = await UserModel.updateOne({
      _id: account._id, email: account.email,
      $or: [{ passwordChallengeRequestedAt: { $exists: false } },
        { passwordChallengeRequestedAt: { $lte: new Date(now - emailCodeCooldown) } }],
    }, { $set: {
      passwordChallengeRequestedAt: new Date(now),
      passwordChallenge: {
        requestId, purpose, digest: this.digest(account._id.toString(), purpose, requestId, code),
        expiresAt: new Date(now + emailCodeLifetime), remainingAttempts: emailCodeAttempts,
      },
    } });
    if (!result.modifiedCount) {
      if (purpose === 'profile') throw new AppError('Espera un minuto para solicitar otro código.', 429);
      return { requestId };
    }

    const deliver = async () => {
      try {
        await this.mail.send(account.email, code, requestId);
      } catch {
        await UserModel.updateOne({ _id: account._id, 'passwordChallenge.requestId': requestId }, {
          $unset: { passwordChallenge: 1, passwordChallengeRequestedAt: 1 },
        });
        if (purpose === 'profile') throw new AppError('No se pudo enviar el código. Inténtalo de nuevo.', 503);
      }
    };
    if (purpose === 'profile') await deliver();
    else void deliver().catch(() => console.error('No se pudo registrar el resultado del correo de recuperación.'));
    return { requestId };
  }

  async requestProfile(userId: string) {
    this.mail.assertConfigured();
    const account = await this.users.findById(userId);
    if (!account) throw new AppError('Usuario no encontrado.', 404);
    return this.issue(account, 'profile');
  }

  async requestRecovery(email: string) {
    this.mail.assertConfigured();
    const account = await this.users.findByEmail(email);
    return account ? this.issue(account, 'recovery') : { requestId: randomUUID() };
  }

  async check(account: Account, purpose: PasswordChallengePurpose, requestId?: string, code?: string) {
    if (!requestId || !code) throw new AppError('Confirma los cambios con el código enviado a tu correo actual.', 400);
    const filter: QueryFilter<IUser> = {
      _id: account._id,
      email: account.email,
      'passwordChallenge.requestId': requestId,
      'passwordChallenge.purpose': purpose,
      'passwordChallenge.remainingAttempts': { $gt: 0 },
    };
    const digest = this.digest(account._id.toString(), purpose, requestId, code);
    const valid = await UserModel.exists({ ...filter, 'passwordChallenge.expiresAt': { $gt: new Date() }, 'passwordChallenge.digest': digest });
    if (!valid) {
      await UserModel.updateOne({
        ...filter, 'passwordChallenge.expiresAt': { $gt: new Date() }, 'passwordChallenge.digest': { $ne: digest },
      }, { $inc: { 'passwordChallenge.remainingAttempts': -1 } });
      throw codeError();
    }
    return { filter, digest };
  }

  async apply(
    proof: Awaited<ReturnType<PasswordVerificationService['check']>>,
    fields: Partial<Pick<IUser, 'name' | 'email' | 'document' | 'passwordHash' | 'profilePicture'>>,
    session?: ClientSession,
  ) {
    const updated = await UserModel.findOneAndUpdate({
      ...proof.filter, 'passwordChallenge.expiresAt': { $gt: new Date() }, 'passwordChallenge.digest': proof.digest,
    }, {
      $set: fields,
      $inc: { tokenVersion: 1 },
      $unset: { passwordChallenge: 1 },
    }, { returnDocument: 'after', runValidators: true, session }).select('-passwordHash').lean();
    if (!updated) throw codeError();
    if (!session) disconnectUserSessions(updated._id.toString());
    return updated;
  }

  async recover(email: string, requestId: string, code: string, password: string) {
    const account = await this.users.findByEmail(email);
    if (!account) throw codeError();
    const proof = await this.check(account, 'recovery', requestId, code);
    await this.apply(proof, { passwordHash: await bcrypt.hash(password, 10) });
  }
}
