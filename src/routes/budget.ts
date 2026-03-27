import { Router } from 'express';
import { z } from 'zod';
import { BudgetAlertState } from '@prisma/client';

import { prisma } from '../db/prisma';
import { requireAuth, requireWriteAccess } from '../middleware/auth';
import { alertService } from '../services/alertService';
import { budgetService } from '../services/budgetService';
import { validateRequest } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { NotFoundError } from '../utils/errors';
import { successResponse } from '../utils/http';
import { resolveRequestUserId } from '../utils/userContext';

const budgetSchema = z
  .object({
    category: z.string().trim().min(1).max(50),
    limitCents: z.coerce.number().int().min(0),
    periodStart: z.coerce.date(),
    periodEnd: z.coerce.date(),
    isActive: z.coerce.boolean().default(true),
    alertEnabled: z.coerce.boolean().default(true),
  })
  .refine((value) => value.periodEnd.getTime() >= value.periodStart.getTime(), {
    message: 'periodEnd must be greater than or equal to periodStart',
    path: ['periodEnd'],
  });

const updateBudgetSchema = z
  .object({
    category: z.string().trim().min(1).max(50).optional(),
    limitCents: z.coerce.number().int().min(0).optional(),
    periodStart: z.coerce.date().optional(),
    periodEnd: z.coerce.date().optional(),
    isActive: z.coerce.boolean().optional(),
    alertEnabled: z.coerce.boolean().optional(),
  })
  .refine(
    (value) =>
      !value.periodStart ||
      !value.periodEnd ||
      value.periodEnd.getTime() >= value.periodStart.getTime(),
    {
      message: 'periodEnd must be greater than or equal to periodStart',
      path: ['periodEnd'],
    },
  );

const paramsSchema = z.object({
  id: z.string().min(1),
});

export const budgetRouter = Router();

budgetRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const budgets = await budgetService.listBudgetSummaries(userId);

    res.json(successResponse(budgets));
  }),
);

budgetRouter.post(
  '/',
  requireAuth,
  requireWriteAccess,
  validateRequest({ body: budgetSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const budget = await prisma.budget.create({
      data: {
        userId,
        ...req.body,
      },
    });

    await alertService.evaluateAlerts(userId);
    const summary = await budgetService.getBudgetSummary(userId, budget.id);

    res.json(successResponse(summary));
  }),
);

budgetRouter.patch(
  '/:id',
  requireAuth,
  requireWriteAccess,
  validateRequest({ params: paramsSchema, body: updateBudgetSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const budgetId = req.params.id as string;
    const existing = await prisma.budget.findFirst({
      where: { id: budgetId, userId },
    });

    if (!existing) {
      throw new NotFoundError('Budget not found', 'BUDGET_NOT_FOUND', 404);
    }

    const updated = await prisma.budget.update({
      where: { id: existing.id },
      data: req.body,
    });

    if (
      existing.alertState !== 'NORMAL' &&
      ((typeof req.body.isActive === 'boolean' && !req.body.isActive) ||
        (typeof req.body.alertEnabled === 'boolean' && !req.body.alertEnabled))
    ) {
      await alertService.resolveBudgetAlert(userId, {
        id: existing.id,
        category: existing.category,
      });
      await prisma.budget.update({
        where: { id: existing.id },
        data: {
          alertState: BudgetAlertState.NORMAL,
          lastAlertStateChangedAt: new Date(),
        },
      });
    } else {
      await alertService.evaluateAlerts(userId);
    }

    const summary = await budgetService.getBudgetSummary(userId, updated.id);
    res.json(successResponse(summary));
  }),
);

budgetRouter.delete(
  '/:id',
  requireAuth,
  requireWriteAccess,
  validateRequest({ params: paramsSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const budgetId = req.params.id as string;
    const existing = await prisma.budget.findFirst({
      where: { id: budgetId, userId },
    });

    if (!existing) {
      throw new NotFoundError('Budget not found', 'BUDGET_NOT_FOUND', 404);
    }

    if (existing.alertState !== 'NORMAL') {
      await alertService.resolveBudgetAlert(userId, {
        id: existing.id,
        category: existing.category,
      });
    }

    await prisma.budget.delete({ where: { id: existing.id } });
    res.json(successResponse({ deleted: true }));
  }),
);
