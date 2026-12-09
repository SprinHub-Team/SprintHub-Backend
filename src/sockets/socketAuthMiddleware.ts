import type { Socket } from 'socket.io';
import { verifySession } from '../service/sessionVerification';

export interface AuthSocket extends Socket {
  data: { userId: string };
}

export function socketAuthMiddleware(socket: Socket, next: (error?: Error) => void) {
  const token: unknown = socket.handshake.auth?.token;
  if (typeof token !== 'string') return next(new Error('No se proporcionó token de sesión'));
  void verifySession(token).then(({ userId }) => {
    socket.data.userId = userId;
    socket.use((_packet, proceed) => {
      void verifySession(token).then(() => proceed()).catch(() => {
        proceed(new Error('La sesión venció.'));
        socket.disconnect(true);
      });
    });
    next();
  }).catch(() => next(new Error('La sesión de tiempo real venció')));
}
