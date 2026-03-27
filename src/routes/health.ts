import { Router } from 'express';

import { prisma } from '../db/prisma';
import { redis } from '../db/redis';
import { asyncHandler } from '../utils/asyncHandler';
import { successResponse } from '../utils/http';

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    await prisma.$queryRawUnsafe('SELECT 1');
    const redisStatus = await redis.ping();

    res.json(
      successResponse({
        status: 'ok',
        db: 'connected',
        redis: redisStatus === 'PONG' ? 'connected' : 'disconnected',
      }),
    );
  }),
);
