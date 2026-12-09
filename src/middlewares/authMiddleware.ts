import { Request, Response, NextFunction } from 'express';
import AppError from '../errors/AppError';
import { verifySession } from '../service/sessionVerification';

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) throw new AppError('Token de sesión requerido', 401);
    const { userId } = await verifySession(token);
    req.user = { userId };
    next();
  } catch (error) {
    next(error);
  }
}
