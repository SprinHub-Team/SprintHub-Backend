import type { RequestHandler } from 'express';
import AppError from '../errors/AppError';

export function requestLimit(maximum: number, windowMs: number): RequestHandler {
  const buckets = new Map<string, { count: number; expiresAt: number }>();
  let sweepAt = 0;

  return (req, res, next) => {
    const now = Date.now();
    if (sweepAt <= now) {
      for (const [key, bucket] of buckets) {
        if (bucket.expiresAt <= now) buckets.delete(key);
      }
      sweepAt = now + windowMs;
    }
    const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    let bucket = buckets.get(key);
    if (!bucket || bucket.expiresAt <= now) {
      bucket = { count: 0, expiresAt: now + windowMs };
      buckets.set(key, bucket);
    }
    if (++bucket.count > maximum) {
      res.set('Retry-After', String(Math.ceil((bucket.expiresAt - now) / 1000)));
      return next(new AppError('Demasiados intentos. Vuelve a intentarlo en unos minutos.', 429));
    }
    next();
  };
}
