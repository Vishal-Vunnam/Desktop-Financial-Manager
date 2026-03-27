import 'dotenv/config';

import { createServer } from 'http';

import Redis from 'ioredis';
import { createAdapter } from '@socket.io/redis-adapter';
import { Server } from 'socket.io';

import { createApp } from './app';
import { env } from './config/env';
import { startWeeklyInsightsJob } from './jobs/generateInsights';
import { startNightlySyncJob } from './jobs/syncAccounts';
import { registerSocketServer, setupSocketServer } from './sockets';
import { logger } from './utils/logger';

const app = createApp();
const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }

      const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
      const isPi = origin === env.PI_ORIGIN;
      callback(isLocalhost || isPi ? null : new Error('Socket origin not allowed'), isLocalhost || isPi);
    },
    methods: ['GET'],
  },
  transports: ['websocket'],
  pingTimeout: 30_000,
  pingInterval: 10_000,
});

const pubClient = new Redis(env.REDIS_URL);
const subClient = pubClient.duplicate();

io.adapter(createAdapter(pubClient, subClient));
registerSocketServer(io);
setupSocketServer(io);

async function bootstrap() {
  try {
    await Promise.all([pubClient.ping(), subClient.ping()]);
    logger.info('Redis adapter connected before HTTP server start');
  } catch (error) {
    logger.error({ message: (error as Error).message }, 'Redis adapter connection check failed');
  }

  httpServer.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'financial planner API listening');
  });

  if (env.NODE_ENV !== 'test') {
    startNightlySyncJob();
    startWeeklyInsightsJob();
  }
}

void bootstrap();

export { io };
