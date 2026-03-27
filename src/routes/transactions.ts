import { Router } from 'express';
import { z } from 'zod';

import { prisma } from '../db/prisma';
import { requireAuth, requireWriteAccess } from '../middleware/auth';
import { rateLimiters } from '../middleware/rateLimit';
import { validateRequest } from '../middleware/validate';
import { transactionService } from '../services/transactionService';
import { asyncHandler } from '../utils/asyncHandler';
import { NotFoundError } from '../utils/errors';
import { successResponse } from '../utils/http';
import { serializeTransaction } from '../utils/serializers';
import { resolveRequestUserId } from '../utils/userContext';

const querySchema = z
  .object({
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    category: z.string().trim().min(1).max(50).optional(),
    accountId: z.string().trim().min(1).optional(),
    search: z.string().trim().min(1).max(100).optional(),
    minAmountCents: z.coerce.number().int().min(0).optional(),
    maxAmountCents: z.coerce.number().int().min(0).optional(),
    pending: z.coerce.boolean().optional(),
    isSubscription: z.coerce.boolean().optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .refine(
    (value) =>
      !value.startDate || !value.endDate || value.endDate.getTime() >= value.startDate.getTime(),
    {
      message: 'endDate must be greater than or equal to startDate',
      path: ['endDate'],
    },
  )
  .refine(
    (value) =>
      typeof value.minAmountCents !== 'number' ||
      typeof value.maxAmountCents !== 'number' ||
      value.maxAmountCents >= value.minAmountCents,
    {
      message: 'maxAmountCents must be greater than or equal to minAmountCents',
      path: ['maxAmountCents'],
    },
  );

const dateRangeSchema = z.object({
  start: z.coerce.date(),
  end: z.coerce.date(),
});

const patchCategorySchema = z.object({
  personalCategory: z.string().trim().min(1).max(50),
});

const patchNotesSchema = z.object({
  notes: z.string().trim().min(1).max(500),
});

const paramsSchema = z.object({
  id: z.string().min(1),
});

export const transactionsRouter = Router();

transactionsRouter.get(
  '/',
  rateLimiters.transactions,
  requireAuth,
  validateRequest({ query: querySchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const result = await transactionService.getTransactions(userId, req.query as unknown as never);
    res.json(
      successResponse({
        ...result,
        items: result.items.map(serializeTransaction),
      }),
    );
  }),
);

transactionsRouter.get(
  '/spending',
  rateLimiters.transactions,
  requireAuth,
  validateRequest({ query: dateRangeSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const data = await transactionService.getSpendingByCategory(
      userId,
      req.query.start as unknown as Date,
      req.query.end as unknown as Date,
    );

    res.json(successResponse(data));
  }),
);

transactionsRouter.get(
  '/subscriptions',
  rateLimiters.transactions,
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const data = await transactionService.detectSubscriptions(userId);
    res.json(successResponse(data));
  }),
);

transactionsRouter.get(
  '/large',
  rateLimiters.transactions,
  requireAuth,
  validateRequest({
    query: z.object({
      thresholdCents: z.coerce.number().int().min(1).default(20_000),
    }),
  }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const data = await transactionService.flagLargeTransactions(
      userId,
      req.query.thresholdCents as unknown as number,
    );
    res.json(successResponse(data.map(serializeTransaction)));
  }),
);

transactionsRouter.patch(
  '/:id/category',
  requireAuth,
  requireWriteAccess,
  validateRequest({ params: paramsSchema, body: patchCategorySchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const transactionId = req.params.id as string;
    const existing = await prisma.transaction.findFirst({
      where: {
        id: transactionId,
        account: {
          is: {
            plaidItem: {
              is: {
                userId,
              },
            },
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError('Transaction not found', 'TRANSACTION_NOT_FOUND', 404);
    }

    await prisma.transaction.update({
      where: { id: existing.id },
      data: { personalCategory: req.body.personalCategory },
    });

    const updated = await prisma.transaction.findUniqueOrThrow({
      where: { id: existing.id },
      include: {
        account: {
          select: {
            id: true,
            name: true,
            type: true,
            plaidItem: {
              select: {
                institutionName: true,
              },
            },
          },
        },
      },
    });

    res.json(successResponse(serializeTransaction(updated)));
  }),
);

transactionsRouter.patch(
  '/:id/notes',
  requireAuth,
  requireWriteAccess,
  validateRequest({ params: paramsSchema, body: patchNotesSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const transactionId = req.params.id as string;
    const existing = await prisma.transaction.findFirst({
      where: {
        id: transactionId,
        account: {
          is: {
            plaidItem: {
              is: {
                userId,
              },
            },
          },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError('Transaction not found', 'TRANSACTION_NOT_FOUND', 404);
    }

    await prisma.transaction.update({
      where: { id: existing.id },
      data: { notes: req.body.notes },
    });

    const updated = await prisma.transaction.findUniqueOrThrow({
      where: { id: existing.id },
      include: {
        account: {
          select: {
            id: true,
            name: true,
            type: true,
            plaidItem: {
              select: {
                institutionName: true,
              },
            },
          },
        },
      },
    });

    res.json(successResponse(serializeTransaction(updated)));
  }),
);
