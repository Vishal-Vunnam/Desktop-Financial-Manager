import crypto from 'crypto';

import {
  Configuration,
  CountryCode,
  PlaidApi,
  PlaidEnvironments,
  Products,
  SandboxPublicTokenCreateRequest,
} from 'plaid';
import type { Prisma } from '@prisma/client';
import { AccountType, ItemStatus } from '@prisma/client';
import { decodeProtectedHeader, importJWK, jwtVerify } from 'jose';

import type {
  BalanceChangeSummary,
  NetWorthResult,
  PaginatedResult,
} from '../types/api';
import type {
  BalanceUpdatedPayload,
  NetWorthUpdatedPayload,
  SocketEventEnvelope,
  TransactionNewPayload,
} from '../types/socketEvents';
import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { alertService } from './alertService';
import { netWorthService } from './netWorthService';
import { decrypt, encrypt } from '../utils/encryption';
import { NotFoundError, PlaidDomainError, ValidationError } from '../utils/errors';
import { logger } from '../utils/logger';
import { broadcastFinancialUpdate } from '../sockets';
import { formatISODate, isTodayOrYesterday } from './serviceUtils';
import { toCents } from '../utils/currency';

const plaidConfiguration = new Configuration({
  basePath: PlaidEnvironments[env.PLAID_ENV],
  baseOptions: {
    headers: {
      'PLAID-CLIENT-ID': env.PLAID_CLIENT_ID,
      'PLAID-SECRET': env.PLAID_SECRET,
    },
  },
});

const plaidClient = new PlaidApi(plaidConfiguration);

function mapPlaidAccountType(type: string): AccountType {
  switch (type) {
    case 'depository':
      return AccountType.DEPOSITORY;
    case 'investment':
      return AccountType.INVESTMENT;
    case 'credit':
      return AccountType.CREDIT;
    case 'loan':
      return AccountType.LOAN;
    default:
      return AccountType.OTHER;
  }
}

function mapPlaidError(error: unknown, fallbackCode: string) {
  const message =
    typeof error === 'object' && error !== null && 'response' in error
      ? String(
          ((error as { response?: { data?: { error_message?: string } } }).response?.data
            ?.error_message ??
            'Plaid request failed'),
        )
      : (error as Error).message;

  return new PlaidDomainError(message, fallbackCode, 502);
}

async function getUserItem(plaidItemId: string) {
  const item = await prisma.plaidItem.findUnique({
    where: { id: plaidItemId },
    include: { accounts: true },
  });

  if (!item) {
    throw new NotFoundError('Plaid item not found', 'PLAID_ITEM_NOT_FOUND', 404);
  }

  return item;
}

async function getRecurringTransactionIds(accessToken: string) {
  try {
    const response = await plaidClient.transactionsRecurringGet({
      access_token: accessToken,
    });

    const ids = new Set<string>();

    for (const stream of [...response.data.inflow_streams, ...response.data.outflow_streams]) {
      for (const transactionId of stream.transaction_ids ?? []) {
        ids.add(transactionId);
      }
    }

    return ids;
  } catch (error) {
    logger.warn({ message: (error as Error).message }, 'Recurring transaction lookup failed');
    return new Set<string>();
  }
}

function calculateNetWorthChange(balanceChanges: BalanceChangeSummary[]) {
  return balanceChanges.reduce((total, change) => {
    switch (change.accountType) {
      case AccountType.CREDIT:
      case AccountType.LOAN:
        return total - change.changeCents;
      default:
        return total + change.changeCents;
    }
  }, 0);
}

function serializeNetWorthEnvelope(
  result: NetWorthResult,
  changeSinceLastSyncCents: number,
): SocketEventEnvelope<NetWorthUpdatedPayload> {
  return {
    event: 'networth:updated',
    payload: {
      netWorthCents: result.netWorthCents,
      assetsCents: result.assetsCents,
      liabilitiesCents: result.liabilitiesCents,
      changeSinceLastSyncCents,
    },
    timestamp: new Date().toISOString(),
  };
}

function serializeBalanceEnvelope(
  change: BalanceChangeSummary,
): SocketEventEnvelope<BalanceUpdatedPayload> {
  return {
    event: 'balance:updated',
    payload: {
      accountId: change.accountId,
      accountName: change.accountName,
      accountType: change.accountType,
      currentBalanceCents: change.currentBalanceCents,
      previousBalanceCents: change.previousBalanceCents,
      changeCents: change.changeCents,
    },
    timestamp: new Date().toISOString(),
  };
}

function serializeTransactionEnvelope(
  payload: TransactionNewPayload,
): SocketEventEnvelope<TransactionNewPayload> {
  return {
    event: 'transaction:new',
    payload,
    timestamp: new Date().toISOString(),
  };
}

export class PlaidService {
  async createLinkToken(userId: string): Promise<string> {
    try {
      const response = await plaidClient.linkTokenCreate({
        user: { client_user_id: userId },
        client_name: 'Financial Planner',
        products: [Products.Transactions, Products.Investments, Products.Liabilities],
        country_codes: [CountryCode.Us],
        language: 'en',
      });

      return response.data.link_token;
    } catch (error) {
      throw mapPlaidError(error, 'PLAID_LINK_TOKEN_FAILED');
    }
  }

  async exchangePublicToken(publicToken: string, userId: string) {
    try {
      const exchange = await plaidClient.itemPublicTokenExchange({
        public_token: publicToken,
      });

      const accessToken = exchange.data.access_token;
      const plaidItemId = exchange.data.item_id;
      const itemResponse = await plaidClient.itemGet({ access_token: accessToken });
      const institutionId = itemResponse.data.item.institution_id ?? 'unknown';

      let institutionName = 'Unknown institution';

      if (institutionId !== 'unknown') {
        try {
          const institutionResponse = await plaidClient.institutionsGetById({
            institution_id: institutionId,
            country_codes: [CountryCode.Us],
          });

          institutionName = institutionResponse.data.institution.name;
        } catch (error) {
          logger.warn(
            { institutionId, message: (error as Error).message },
            'Unable to fetch Plaid institution metadata',
          );
        }
      }

      const encryptedPayload = encrypt(accessToken);

      return await prisma.plaidItem.upsert({
        where: { plaidItemId },
        update: {
          userId,
          encryptedToken: encryptedPayload.encrypted,
          encryptionIv: encryptedPayload.iv,
          encryptionTag: encryptedPayload.tag,
          institutionId,
          institutionName,
          consentExpiresAt: itemResponse.data.item.consent_expiration_time
            ? new Date(itemResponse.data.item.consent_expiration_time)
            : null,
          status: ItemStatus.ACTIVE,
        },
        create: {
          userId,
          plaidItemId,
          encryptedToken: encryptedPayload.encrypted,
          encryptionIv: encryptedPayload.iv,
          encryptionTag: encryptedPayload.tag,
          institutionId,
          institutionName,
          consentExpiresAt: itemResponse.data.item.consent_expiration_time
            ? new Date(itemResponse.data.item.consent_expiration_time)
            : null,
          status: ItemStatus.ACTIVE,
        },
      });
    } catch (error) {
      throw mapPlaidError(error, 'PLAID_PUBLIC_TOKEN_EXCHANGE_FAILED');
    }
  }

  async createSandboxItem(
    userId: string,
    options?: {
      institutionId?: string;
      username?: string;
      password?: string;
    },
  ) {
    if (env.PLAID_ENV !== 'sandbox') {
      throw new ValidationError(
        'Sandbox item creation is available only when PLAID_ENV is sandbox',
        'PLAID_SANDBOX_ONLY',
        400,
      );
    }

    try {
      const request: SandboxPublicTokenCreateRequest = {
        institution_id: options?.institutionId ?? 'ins_109508',
        initial_products: [Products.Transactions, Products.Investments, Products.Liabilities],
        options: {
          override_username: options?.username ?? 'user_transactions_dynamic',
          override_password: options?.password ?? 'pass_good',
        },
      };

      const response = await plaidClient.sandboxPublicTokenCreate(request);
      const item = await this.exchangePublicToken(response.data.public_token, userId);
      await this.syncAccounts(item.id);

      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 90);
      await this.syncTransactions(item.id, formatISODate(startDate), formatISODate(endDate));

      return item;
    } catch (error) {
      throw mapPlaidError(error, 'PLAID_SANDBOX_CREATE_FAILED');
    }
  }

  async refreshSandboxTransactions(plaidItemId: string) {
    if (env.PLAID_ENV !== 'sandbox') {
      throw new ValidationError(
        'Sandbox transaction refresh is available only when PLAID_ENV is sandbox',
        'PLAID_SANDBOX_ONLY',
        400,
      );
    }

    try {
      const accessToken = await this.getDecryptedAccessToken(plaidItemId);
      await plaidClient.transactionsRefresh({
        access_token: accessToken,
      });

      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 90);

      return this.syncTransactions(plaidItemId, formatISODate(startDate), formatISODate(endDate));
    } catch (error) {
      throw mapPlaidError(error, 'PLAID_TRANSACTION_REFRESH_FAILED');
    }
  }

  async getDecryptedAccessToken(plaidItemId: string) {
    const item = await prisma.plaidItem.findUnique({ where: { id: plaidItemId } });

    if (!item) {
      throw new NotFoundError('Plaid item not found', 'PLAID_ITEM_NOT_FOUND', 404);
    }

    return decrypt(item.encryptedToken, item.encryptionIv, item.encryptionTag);
  }

  async syncAccounts(plaidItemId: string) {
    const item = await getUserItem(plaidItemId);
    const accessToken = await this.getDecryptedAccessToken(plaidItemId);

    try {
      const response = await plaidClient.accountsGet({ access_token: accessToken });
      const existingAccountMap = new Map(
        item.accounts.map((account) => [account.plaidAccountId, account]),
      );

      const balanceChanges: BalanceChangeSummary[] = [];

      for (const account of response.data.accounts) {
        const nextCurrentBalance = toCents(account.balances.current) ?? 0;
        const previous = existingAccountMap.get(account.account_id);

        const stored = await prisma.account.upsert({
          where: { plaidAccountId: account.account_id },
          update: {
            plaidItemId: item.id,
            name: account.name,
            officialName: account.official_name ?? null,
            type: mapPlaidAccountType(account.type),
            subtype: account.subtype ?? null,
            currency: account.balances.iso_currency_code ?? 'USD',
            currentBalanceCents: nextCurrentBalance,
            availableBalanceCents: toCents(account.balances.available),
            limitCents: toCents(account.balances.limit),
            isoCurrencyCode: account.balances.iso_currency_code ?? null,
            rawData: account as unknown as Prisma.InputJsonValue,
            lastUpdatedAt: new Date(),
          },
          create: {
            plaidItemId: item.id,
            plaidAccountId: account.account_id,
            name: account.name,
            officialName: account.official_name ?? null,
            type: mapPlaidAccountType(account.type),
            subtype: account.subtype ?? null,
            currency: account.balances.iso_currency_code ?? 'USD',
            currentBalanceCents: nextCurrentBalance,
            availableBalanceCents: toCents(account.balances.available),
            limitCents: toCents(account.balances.limit),
            isoCurrencyCode: account.balances.iso_currency_code ?? null,
            rawData: account as unknown as Prisma.InputJsonValue,
            lastUpdatedAt: new Date(),
          },
        });

        const previousBalance = previous?.currentBalanceCents ?? null;

        if (previousBalance === null || previousBalance !== nextCurrentBalance) {
          balanceChanges.push({
            accountId: stored.id,
            accountName: stored.name,
            accountType: stored.type,
            previousBalanceCents: previousBalance,
            currentBalanceCents: nextCurrentBalance,
            changeCents:
              previousBalance === null ? nextCurrentBalance : nextCurrentBalance - previousBalance,
          });
        }
      }

      await prisma.plaidItem.update({
        where: { id: item.id },
        data: {
          lastSyncedAt: new Date(),
          status: ItemStatus.ACTIVE,
        },
      });

      await netWorthService.invalidateCache(item.userId);

      for (const change of balanceChanges) {
        broadcastFinancialUpdate(item.userId, 'balance:updated', serializeBalanceEnvelope(change));
      }

      const netWorth = await netWorthService.computeNetWorth(item.userId, true);
      const netWorthChange = calculateNetWorthChange(balanceChanges);

      broadcastFinancialUpdate(
        item.userId,
        'networth:updated',
        serializeNetWorthEnvelope(netWorth, netWorthChange),
      );

      await alertService.evaluateAlerts(item.userId);

      return { accountsSynced: response.data.accounts.length };
    } catch (error) {
      throw mapPlaidError(error, 'PLAID_ACCOUNT_SYNC_FAILED');
    }
  }

  async syncTransactions(plaidItemId: string, startDate: string, endDate: string) {
    const item = await prisma.plaidItem.findUnique({
      where: { id: plaidItemId },
      include: { accounts: true },
    });

    if (!item) {
      throw new NotFoundError('Plaid item not found', 'PLAID_ITEM_NOT_FOUND', 404);
    }

    const accessToken = await this.getDecryptedAccessToken(plaidItemId);
    const accountMap = new Map(item.accounts.map((account) => [account.plaidAccountId, account]));
    const start = new Date(startDate);
    const end = new Date(endDate);

    if (Number.isNaN(start.valueOf()) || Number.isNaN(end.valueOf())) {
      throw new ValidationError('Invalid transaction sync date range', 'INVALID_DATE_RANGE', 400);
    }

    try {
      const recurringTransactionIds = await getRecurringTransactionIds(accessToken);

      let cursor = item.transactionsCursor ?? undefined;
      let hasMore = true;
      let insertedCount = 0;
      const emittedTransactions: TransactionNewPayload[] = [];

      while (hasMore) {
        const response = await plaidClient.transactionsSync({
          access_token: accessToken,
          cursor,
          count: 100,
        });

        cursor = response.data.next_cursor;
        hasMore = response.data.has_more;

        for (const removed of response.data.removed) {
          await prisma.transaction.deleteMany({
            where: {
              plaidTransactionId: removed.transaction_id,
            },
          });
        }

        const upsertTransactions = [...response.data.added, ...response.data.modified];

        for (const transaction of upsertTransactions) {
          const transactionDate = new Date(transaction.date);

          if (transactionDate < start || transactionDate > end) {
            continue;
          }

          const account = accountMap.get(transaction.account_id);

          if (!account) {
            continue;
          }

          const category = transaction.category ?? [];
          const isSubscription = recurringTransactionIds.has(transaction.transaction_id);

          const stored = await prisma.transaction.upsert({
            where: { plaidTransactionId: transaction.transaction_id },
            update: {
              accountId: account.id,
              amountCents: Math.round(transaction.amount * 100),
              currency: transaction.iso_currency_code ?? 'USD',
              date: transactionDate,
              name: transaction.name,
              merchantName: transaction.merchant_name ?? null,
              category,
              pending: transaction.pending,
              rawData: transaction as unknown as Prisma.InputJsonValue,
              isSubscription,
            },
            create: {
              accountId: account.id,
              plaidTransactionId: transaction.transaction_id,
              amountCents: Math.round(transaction.amount * 100),
              currency: transaction.iso_currency_code ?? 'USD',
              date: transactionDate,
              name: transaction.name,
              merchantName: transaction.merchant_name ?? null,
              category,
              pending: transaction.pending,
              rawData: transaction as unknown as Prisma.InputJsonValue,
              isSubscription,
            },
          });

          insertedCount += 1;

          if (!stored.pending && isTodayOrYesterday(transaction.date)) {
            emittedTransactions.push({
              transactionId: stored.id,
              accountName: account.name,
              amountCents: stored.amountCents,
              merchantName: stored.merchantName,
              category: stored.personalCategory ?? stored.category[0] ?? 'uncategorized',
              pending: stored.pending,
              isSubscription: stored.isSubscription,
              date: formatISODate(stored.date),
            });
          }
        }
      }

      await prisma.plaidItem.update({
        where: { id: item.id },
        data: {
          transactionsCursor: cursor,
          lastSyncedAt: new Date(),
          status: ItemStatus.ACTIVE,
        },
      });

      for (const eventPayload of emittedTransactions) {
        broadcastFinancialUpdate(
          item.userId,
          'transaction:new',
          serializeTransactionEnvelope(eventPayload),
        );
      }

      await alertService.evaluateAlerts(item.userId);

      return { transactionsSynced: insertedCount };
    } catch (error) {
      throw mapPlaidError(error, 'PLAID_TRANSACTION_SYNC_FAILED');
    }
  }

  async getInvestmentHoldings(plaidItemId: string) {
    const accessToken = await this.getDecryptedAccessToken(plaidItemId);

    try {
      const response = await plaidClient.investmentsHoldingsGet({
        access_token: accessToken,
      });

      return response.data;
    } catch (error) {
      throw mapPlaidError(error, 'PLAID_HOLDINGS_FETCH_FAILED');
    }
  }

  async verifyWebhookSignature(rawBody: string, verificationHeader: string) {
    try {
      const protectedHeader = decodeProtectedHeader(verificationHeader);

      if (!protectedHeader.kid) {
        throw new ValidationError(
          'Missing Plaid webhook key identifier',
          'PLAID_WEBHOOK_KEY_ID_MISSING',
          400,
        );
      }

      const verificationKey = await plaidClient.webhookVerificationKeyGet({
        key_id: protectedHeader.kid,
      });

      const key = await importJWK(
        verificationKey.data.key as Parameters<typeof importJWK>[0],
        protectedHeader.alg ?? 'ES256',
      );

      const { payload } = await jwtVerify(verificationHeader, key, {
        algorithms: [protectedHeader.alg ?? 'ES256'],
      });

      const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');

      return payload.request_body_sha256 === bodyHash;
    } catch (error) {
      logger.warn({ message: (error as Error).message }, 'Plaid webhook verification failed');
      return false;
    }
  }

  async handleWebhook(webhookType: string, webhookCode: string, itemId: string) {
    logger.info({ webhookType, webhookCode, itemId }, 'Plaid webhook received');

    const item = await prisma.plaidItem.findUnique({
      where: { plaidItemId: itemId },
    });

    if (!item) {
      logger.warn({ itemId }, 'Plaid webhook received for unknown item');
      return;
    }

    if (webhookType === 'TRANSACTIONS' && webhookCode === 'SYNC_UPDATES_AVAILABLE') {
      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 30);

      await this.syncTransactions(item.id, formatISODate(startDate), formatISODate(endDate));
      return;
    }

    if (webhookType === 'ITEM' && webhookCode === 'ITEM_LOGIN_REQUIRED') {
      await prisma.plaidItem.update({
        where: { id: item.id },
        data: { status: ItemStatus.LOGIN_REQUIRED },
      });

      return;
    }

    if (webhookType === 'ITEM' && webhookCode === 'PENDING_EXPIRATION') {
      await prisma.plaidItem.update({
        where: { id: item.id },
        data: { status: ItemStatus.PENDING_EXPIRATION },
      });
    }
  }
}

export const plaidService = new PlaidService();
