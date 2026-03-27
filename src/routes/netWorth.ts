import { Router } from 'express';
import { z } from 'zod';

import { requireAuth } from '../middleware/auth';
import { rateLimiters } from '../middleware/rateLimit';
import { validateRequest } from '../middleware/validate';
import { netWorthService } from '../services/netWorthService';
import { asyncHandler } from '../utils/asyncHandler';
import { successResponse } from '../utils/http';
import { resolveRequestUserId } from '../utils/userContext';

const historyQuerySchema = z.object({
  days: z.coerce.number().int().positive().max(365).default(30),
});

export const netWorthRouter = Router();

netWorthRouter.get(
  '/',
  rateLimiters.netWorth,
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const result = await netWorthService.computeNetWorth(userId);
    res.json(successResponse(result));
  }),
);

netWorthRouter.get(
  '/history',
  rateLimiters.netWorth,
  requireAuth,
  validateRequest({ query: historyQuerySchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const history = await netWorthService.getNetWorthHistory(
      userId,
      req.query.days as unknown as number,
    );
    res.json(successResponse(history));
  }),
);
