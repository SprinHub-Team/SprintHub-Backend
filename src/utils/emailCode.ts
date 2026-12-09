import { createHmac, randomInt, randomUUID } from 'node:crypto';
import env from '../config/env';

export const emailCodeLifetime = 10 * 60_000;
export const emailCodeCooldown = 60_000;
export const emailCodeAttempts = 5;

export function createEmailCode() {
  return { requestId: randomUUID(), code: randomInt(1_000_000).toString().padStart(6, '0') };
}

export function emailCodeDigest(scope: string, requestId: string, code: string) {
  return createHmac('sha256', env.jwtsecret).update(`sprinthub-otp:${scope}:${requestId}:${code}`).digest('hex');
}
