import { Router } from 'express';
import { z } from 'zod';

import { requireAuth, requireWriteAccess } from '../middleware/auth';
import { rateLimiters } from '../middleware/rateLimit';
import { validateRequest } from '../middleware/validate';
import { plaidService } from '../services/plaidService';
import { asyncHandler } from '../utils/asyncHandler';
import { ValidationError } from '../utils/errors';
import { successResponse } from '../utils/http';
import { resolveRequestUserId } from '../utils/userContext';
import { formatISODate } from '../services/serviceUtils';
import { prisma } from '../db/prisma';

const exchangeSchema = z.object({
  publicToken: z.string().min(1),
});

const sandboxCreateSchema = z.object({
  institutionId: z.string().min(1).default('ins_109508'),
  username: z.string().min(1).default('user_transactions_dynamic'),
  password: z.string().min(1).default('pass_good'),
});

const syncParamsSchema = z.object({
  itemId: z.string().min(1),
});

export const plaidRouter = Router();

plaidRouter.post(
  '/link/token',
  rateLimiters.plaid,
  requireAuth,
  requireWriteAccess,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const linkToken = await plaidService.createLinkToken(userId);
    res.json(successResponse({ linkToken }));
  }),
);

plaidRouter.post(
  '/exchange',
  rateLimiters.plaid,
  requireAuth,
  requireWriteAccess,
  validateRequest({ body: exchangeSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const item = await plaidService.exchangePublicToken(req.body.publicToken, userId);
    res.json(
      successResponse({
        itemId: item.id,
        institution: item.institutionName,
      }),
    );
  }),
);

plaidRouter.post(
  '/sandbox/create',
  rateLimiters.plaid,
  requireAuth,
  requireWriteAccess,
  validateRequest({ body: sandboxCreateSchema }),
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const item = await plaidService.createSandboxItem(userId, req.body);
    res.status(201).json(
      successResponse({
        itemId: item.id,
        institution: item.institutionName,
      }),
    );
  }),
);

plaidRouter.post(
  '/sandbox/refresh/:itemId',
  rateLimiters.plaid,
  requireAuth,
  requireWriteAccess,
  validateRequest({ params: syncParamsSchema }),
  asyncHandler(async (req, res) => {
    const result = await plaidService.refreshSandboxTransactions(req.params.itemId as string);
    res.json(successResponse(result));
  }),
);

plaidRouter.get(
  '/items',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = await resolveRequestUserId(req);
    const items = await prisma.plaidItem.findMany({
      where: { userId },
      select: {
        id: true,
        institutionId: true,
        institutionName: true,
        status: true,
        consentExpiresAt: true,
        lastSyncedAt: true,
        createdAt: true,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    res.json(successResponse(items));
  }),
);

plaidRouter.post(
  '/sync/:itemId',
  rateLimiters.plaid,
  requireAuth,
  requireWriteAccess,
  validateRequest({ params: syncParamsSchema }),
  asyncHandler(async (req, res) => {
    const itemId = req.params.itemId as string;
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 30);

    const accountSummary = await plaidService.syncAccounts(itemId);
    const transactionSummary = await plaidService.syncTransactions(
      itemId,
      formatISODate(startDate),
      formatISODate(endDate),
    );

    res.json(
      successResponse({
        ...accountSummary,
        ...transactionSummary,
      }),
    );
  }),
);

plaidRouter.post(
  '/webhook',
  asyncHandler(async (req, res) => {
    const verificationHeader = req.header('Plaid-Verification');

    if (!verificationHeader || !req.rawBody) {
      throw new ValidationError(
        'Missing Plaid webhook verification metadata',
        'PLAID_WEBHOOK_VERIFICATION_FAILED',
        400,
      );
    }

    const isValid = await plaidService.verifyWebhookSignature(req.rawBody, verificationHeader);
    if (!isValid) {
      throw new ValidationError(
        'Invalid Plaid webhook signature',
        'PLAID_WEBHOOK_VERIFICATION_FAILED',
        400,
      );
    }

    await plaidService.handleWebhook(
      req.body.webhook_type,
      req.body.webhook_code,
      req.body.item_id,
    );

    res.status(200).json(successResponse({ ok: true }));
  }),
);
