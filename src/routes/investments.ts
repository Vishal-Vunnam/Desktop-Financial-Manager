import { Router } from 'express';

import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { successResponse } from '../utils/http';

export const investmentsRouter = Router();

investmentsRouter.get(
  '/holdings',
  requireAuth,
  asyncHandler(async (_req, res) => {
    res.json(successResponse({ holdings: [] }));
  }),
);

investmentsRouter.get(
  '/allocation',
  requireAuth,
  asyncHandler(async (_req, res) => {
    res.json(successResponse({ allocations: [], totalPortfolioCents: 0 }));
  }),
);

investmentsRouter.get(
  '/dividends',
  requireAuth,
  asyncHandler(async (_req, res) => {
    res.json(successResponse({ totalCents: 0, byMonth: [], annualizedCents: 0 }));
  }),
);
