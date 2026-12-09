import jwt from 'jsonwebtoken';
import env from '../config/env';
import AppError from '../errors/AppError';
import { UserModel } from '../models/User';
import { JwtPayloadSchema } from '../utils/JwtPayload';

export async function verifySession(token: string) {
  let payload;
  try {
    payload = JwtPayloadSchema.parse(jwt.verify(token, env.jwtsecret, { algorithms: ['HS256'] }));
  } catch {
    throw new AppError('La sesión venció. Inicia sesión de nuevo.', 401);
  }
  const user = await UserModel.findById(payload.userId).select('tokenVersion').lean();
  if (!user || (user.tokenVersion ?? 0) !== (payload.tokenVersion ?? 0)) {
    throw new AppError('La sesión venció. Inicia sesión de nuevo.', 401);
  }
  return payload;
}
