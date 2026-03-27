import Redis from 'ioredis';

import { env } from '../config/env';

declare global {
  // eslint-disable-next-line no-var
  var __redis: Redis | undefined;
}

export const redis =
  global.__redis ??
  new Redis(env.REDIS_URL, {
    lazyConnect: false,
    maxRetriesPerRequest: 3,
  });

if (process.env.NODE_ENV !== 'production') {
  global.__redis = redis;
}
