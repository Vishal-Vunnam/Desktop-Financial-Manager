import { AccountType } from '@prisma/client';

import type { NetWorthResult, NetWorthSnapshot } from '../types/api';
import { prisma } from '../db/prisma';
import { redis } from '../db/redis';

const NET_WORTH_TTL_SECONDS = 300;

function cacheKey(userId: string) {
  return `net-worth:${userId}`;
}

export class NetWorthService {
  async invalidateCache(userId: string) {
    await redis.del(cacheKey(userId));
  }

  async computeNetWorth(userId: string, forceRefresh = false): Promise<NetWorthResult> {
    if (!forceRefresh) {
      const cached = await redis.get(cacheKey(userId));

      if (cached) {
        const parsed = JSON.parse(cached) as NetWorthResult & { asOf: string };
        return { ...parsed, asOf: new Date(parsed.asOf) };
      }
    }

    const accounts = await prisma.account.findMany({
      where: {
        plaidItem: {
          is: {
            userId,
          },
        },
      },
      select: {
        type: true,
        subtype: true,
        currentBalanceCents: true,
        lastUpdatedAt: true,
      },
    });

    const breakdown = {
      checkingCents: 0,
      savingsCents: 0,
      investmentCents: 0,
      creditCardBalanceCents: 0,
      loanBalanceCents: 0,
    };

    let assetsCents = 0;
    let liabilitiesCents = 0;
    let asOf = new Date(0);

    for (const account of accounts) {
      const balance = account.currentBalanceCents ?? 0;
      const updatedAt = account.lastUpdatedAt ?? new Date(0);

      if (updatedAt > asOf) {
        asOf = updatedAt;
      }

      switch (account.type) {
        case AccountType.DEPOSITORY:
          assetsCents += balance;
          if (account.subtype === 'savings') {
            breakdown.savingsCents += balance;
          } else {
            breakdown.checkingCents += balance;
          }
          break;
        case AccountType.INVESTMENT:
          assetsCents += balance;
          breakdown.investmentCents += balance;
          break;
        case AccountType.CREDIT:
          liabilitiesCents += balance;
          breakdown.creditCardBalanceCents += balance;
          break;
        case AccountType.LOAN:
          liabilitiesCents += balance;
          breakdown.loanBalanceCents += balance;
          break;
        default:
          break;
      }
    }

    const result: NetWorthResult = {
      netWorthCents: assetsCents - liabilitiesCents,
      assetsCents,
      liabilitiesCents,
      breakdown,
      asOf,
    };

    await redis.set(cacheKey(userId), JSON.stringify(result), 'EX', NET_WORTH_TTL_SECONDS);

    return result;
  }

  async getNetWorthHistory(userId: string, days: number): Promise<NetWorthSnapshot[]> {
    const currentNetWorth = await this.computeNetWorth(userId);
    const since = new Date();
    since.setDate(since.getDate() - Math.max(days - 1, 0));
    since.setHours(0, 0, 0, 0);

    const transactions = await prisma.transaction.findMany({
      where: {
        account: {
          is: {
            plaidItem: {
              is: {
                userId,
              },
            },
          },
        },
        date: {
          gte: since,
        },
      },
      select: {
        amountCents: true,
        date: true,
      },
      orderBy: {
        date: 'asc',
      },
    });

    const dailyTotals = new Map<string, number>();

    for (const transaction of transactions) {
      const key = transaction.date.toISOString().slice(0, 10);
      dailyTotals.set(key, (dailyTotals.get(key) ?? 0) + transaction.amountCents);
    }

    const snapshots: NetWorthSnapshot[] = [];
    let rollingNetWorth = currentNetWorth.netWorthCents;

    for (let offset = 0; offset < days; offset += 1) {
      const date = new Date();
      date.setDate(date.getDate() - offset);
      date.setHours(0, 0, 0, 0);

      const key = date.toISOString().slice(0, 10);
      if (offset > 0) {
        rollingNetWorth += dailyTotals.get(key) ?? 0;
      }

      snapshots.push({
        date: new Date(date),
        netWorthCents: rollingNetWorth,
      });
    }

    return snapshots.reverse();
  }
}

export const netWorthService = new NetWorthService();
