import { Router } from 'express';

import { prisma } from '../db/prisma';
import { requireAuth, requireWriteAccess } from '../middleware/auth';
import { rateLimiters } from '../middleware/rateLimit';
import { aiInsightService } from '../services/aiInsightService';
import { asyncHandler } from '../utils/asyncHandler';
import { successResponse } from '../utils/http';
import { resolveRequestUserId } from '../utils/userContext';

export const insightsRouter = Router();

insightsRouter.get(
  '/weekly',
  rateLimiters.insights,
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const insight = await aiInsightService.generateWeeklyInsight(userId);
    res.json(
      successResponse({
        insight,
        generatedAt: new Date().toISOString(),
      }),
    );
  }),
);

insightsRouter.get(
  '/history',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const history = await prisma.insightLog.findMany({
      where: { userId },
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.json(successResponse(history));
  }),
);

insightsRouter.post(
  '/generate',
  rateLimiters.insights,
  requireAuth,
  requireWriteAccess,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const insight = await aiInsightService.generateWeeklyInsight(userId);
    res.json(
      successResponse({
        insight,
        generatedAt: new Date().toISOString(),
      }),
    );
  }),
);
