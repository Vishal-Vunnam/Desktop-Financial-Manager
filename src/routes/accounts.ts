import { Router } from 'express';
import { z } from 'zod';

import { prisma } from '../db/prisma';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { NotFoundError } from '../utils/errors';
import { successResponse } from '../utils/http';
import { serializeAccount } from '../utils/serializers';
import { resolveRequestUserId } from '../utils/userContext';
import { validateRequest } from '../middleware/validate';

const paramsSchema = z.object({
  id: z.string().min(1),
});

export const accountsRouter = Router();

accountsRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const accounts = await prisma.account.findMany({
      where: {
        plaidItem: {
          is: {
            userId,
          },
        },
      },
      include: {
        plaidItem: {
          select: {
            id: true,
            institutionName: true,
            status: true,
            lastSyncedAt: true,
          },
        },
      },
      orderBy: [{ type: 'asc' }, { name: 'asc' }],
    });

    res.json(successResponse(accounts.map(serializeAccount)));
  }),
);

accountsRouter.get(
  '/:id',
  requireAuth,
  validateRequest({ params: paramsSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const accountId = req.params.id as string;
    const account = await prisma.account.findFirst({
      where: {
        id: accountId,
        plaidItem: {
          is: {
            userId,
          },
        },
      },
      include: {
        plaidItem: {
          select: {
            id: true,
            institutionName: true,
            status: true,
            lastSyncedAt: true,
          },
        },
      },
    });

    if (!account) {
      throw new NotFoundError('Account not found', 'ACCOUNT_NOT_FOUND', 404);
    }

    res.json(successResponse(serializeAccount(account)));
  }),
);
