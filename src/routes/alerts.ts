import { Router } from 'express';
import { AlertType } from '@prisma/client';
import { z } from 'zod';

import { prisma } from '../db/prisma';
import { requireAuth, requireWriteAccess } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { NotFoundError } from '../utils/errors';
import { successResponse } from '../utils/http';
import { resolveRequestUserId } from '../utils/userContext';
import { validateRequest } from '../middleware/validate';
import { alertService } from '../services/alertService';

const alertSchema = z.object({
  type: z.nativeEnum(AlertType),
  thresholdValue: z.coerce.number().int().min(0),
  isActive: z.coerce.boolean().default(true),
});

const paramsSchema = z.object({
  id: z.string().min(1),
});

export const alertsRouter = Router();

alertsRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const alerts = await prisma.alert.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    res.json(successResponse(alerts));
  }),
);

alertsRouter.post(
  '/',
  requireAuth,
  requireWriteAccess,
  validateRequest({ body: alertSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const alert = await prisma.alert.create({
      data: {
        userId,
        ...req.body,
      },
    });

    res.json(successResponse(alert));
  }),
);

alertsRouter.patch(
  '/:id',
  requireAuth,
  requireWriteAccess,
  validateRequest({ params: paramsSchema, body: alertSchema.partial() }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const alertId = req.params.id as string;
    const existing = await prisma.alert.findFirst({
      where: { id: alertId, userId },
    });

    if (!existing) {
      throw new NotFoundError('Alert not found', 'ALERT_NOT_FOUND', 404);
    }

    const updated = await prisma.alert.update({
      where: { id: existing.id },
      data: req.body,
    });

    res.json(successResponse(updated));
  }),
);

alertsRouter.delete(
  '/:id',
  requireAuth,
  requireWriteAccess,
  validateRequest({ params: paramsSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const alertId = req.params.id as string;
    const existing = await prisma.alert.findFirst({
      where: { id: alertId, userId },
    });

    if (!existing) {
      throw new NotFoundError('Alert not found', 'ALERT_NOT_FOUND', 404);
    }

    await prisma.alert.delete({ where: { id: existing.id } });
    res.json(successResponse({ deleted: true }));
  }),
);

alertsRouter.get(
  '/evaluate',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const results = await alertService.evaluateAlerts(userId);
    res.json(successResponse(results));
  }),
);
