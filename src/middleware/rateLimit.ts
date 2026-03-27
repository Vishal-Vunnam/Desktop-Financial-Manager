import type { Request } from 'express';
import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';

import { redis } from '../db/redis';
import { errorResponse } from '../utils/http';

function createStore(prefix: string) {
  return new RedisStore({
    prefix,
    sendCommand: (...args: string[]) =>
      redis.call(args[0], ...args.slice(1)) as Promise<import('rate-limit-redis').RedisReply>,
  });
}

function defaultKeyGenerator(req: Request) {
  return req.auth?.userId ? `user:${req.auth.userId}` : `ip:${req.ip}`;
}

function createRateLimiter(options: {
  windowMs: number;
  max: number;
  prefix: string;
  keyGenerator?: (req: Request) => string;
}) {
  return rateLimit({
    windowMs: options.windowMs,
    max: options.max,
    standardHeaders: true,
    legacyHeaders: false,
    store: createStore(options.prefix),
    keyGenerator: options.keyGenerator ?? defaultKeyGenerator,
    handler: (_req, res) => {
      res
        .status(429)
        .json(errorResponse('RATE_LIMITED', 'Too many requests, please try again later'));
    },
  });
}

export const rateLimiters = {
  auth: createRateLimiter({
    windowMs: 60_000,
    max: 5,
    prefix: 'rate:auth:',
    keyGenerator: (req) => `ip:${req.ip}`,
  }),
  plaid: createRateLimiter({
    windowMs: 60_000,
    max: 10,
    prefix: 'rate:plaid:',
    keyGenerator: (req) => `ip:${req.ip}`,
  }),
  netWorth: createRateLimiter({
    windowMs: 60_000,
    max: 60,
    prefix: 'rate:networth:',
  }),
  transactions: createRateLimiter({
    windowMs: 60_000,
    max: 30,
    prefix: 'rate:transactions:',
  }),
  insights: createRateLimiter({
    windowMs: 60_000,
    max: 5,
    prefix: 'rate:insights:',
  }),
  general: createRateLimiter({
    windowMs: 60_000,
    max: 120,
    prefix: 'rate:general:',
  }),
};
