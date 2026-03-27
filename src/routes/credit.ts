import { Router } from 'express';
import { z } from 'zod';

import { requireAuth } from '../middleware/auth';
import { alertService } from '../services/alertService';
import { asyncHandler } from '../utils/asyncHandler';
import { successResponse } from '../utils/http';
import { resolveRequestUserId } from '../utils/userContext';
import { validateRequest } from '../middleware/validate';

const paramsSchema = z.object({
  accountId: z.string().min(1),
});

export const creditRouter = Router();

creditRouter.get(
  '/utilization',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const data = await alertService.getCreditUtilization(userId);
    res.json(successResponse(data));
  }),
);

creditRouter.get(
  '/payoff/:accountId',
  requireAuth,
  validateRequest({ params: paramsSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const data = await alertService.computeDebtPayoffProjection(
      userId,
      req.params.accountId as string,
    );
    res.json(successResponse(data));
  }),
);
