import type { Server } from 'socket.io';

import { env } from '../config/env';
import { safeApiKeyEquals, verifyUserToken } from '../middleware/auth';
import { logger } from '../utils/logger';

let socketServer: Server | null = null;

export function registerSocketServer(io: Server) {
  socketServer = io;
}

export function getSocketServer() {
  return socketServer;
}

export function broadcastToDevices<T>(event: string, payload: T) {
  if (!socketServer) {
    logger.warn({ event }, 'socket server not registered; skipping broadcast');
    return;
  }

  socketServer.to('pi-devices').emit(event, payload);
}

export function broadcastToUser<T>(userId: string, event: string, payload: T) {
  if (!socketServer) {
    logger.warn({ event, userId }, 'socket server not registered; skipping user broadcast');
    return;
  }

  socketServer.to(`user:${userId}`).emit(event, payload);
}

export function broadcastFinancialUpdate<T>(userId: string, event: string, payload: T) {
  broadcastToUser(userId, event, payload);
  if (env.PI_USER_ID && env.PI_USER_ID === userId) {
    broadcastToDevices(event, payload);
  }
}

export function setupSocketServer(io: Server) {
  io.use((socket, next) => {
    const apiKey = socket.handshake.auth.apiKey;
    const token = socket.handshake.auth.token;

    if (typeof apiKey === 'string' && safeApiKeyEquals(apiKey, env.PI_DEVICE_API_KEY)) {
      socket.data.role = 'pi_device';
      logger.info(
        {
          socketId: socket.id,
          remoteAddress: socket.handshake.address,
          role: 'pi_device',
        },
        'Pi device socket authenticated',
      );
      next();
      return;
    }

    if (typeof token === 'string') {
      try {
        const verified = verifyUserToken(token);
        socket.data.role = 'user';
        socket.data.userId = verified.userId;
        logger.info(
          {
            socketId: socket.id,
            remoteAddress: socket.handshake.address,
            role: 'user',
            userId: verified.userId,
          },
          'User socket authenticated',
        );
        next();
        return;
      } catch {
        next(new Error('UNAUTHORIZED'));
        return;
      }
    }

    next(new Error('UNAUTHORIZED'));
  });

  io.on('connection', (socket) => {
    if (socket.data.role === 'pi_device') {
      logger.info({ socketId: socket.id }, 'Pi device connected');
      socket.join('pi-devices');
    }

    if (socket.data.role === 'user' && typeof socket.data.userId === 'string') {
      logger.info({ socketId: socket.id, userId: socket.data.userId }, 'User dashboard connected');
      socket.join(`user:${socket.data.userId}`);
    }

    socket.emit('connected', {
      serverTime: new Date().toISOString(),
      socketId: socket.id,
    });

    socket.on('ping', () => {
      socket.emit('pong', { serverTime: new Date().toISOString() });
    });

    socket.onAny((event) => {
      if (event !== 'ping') {
        logger.warn({ socketId: socket.id, event }, 'Unexpected inbound socket event ignored');
      }
    });

    socket.on('disconnect', (reason) => {
      logger.info(
        { socketId: socket.id, reason, role: socket.data.role, userId: socket.data.userId },
        'Socket client disconnected',
      );
    });
  });
}
