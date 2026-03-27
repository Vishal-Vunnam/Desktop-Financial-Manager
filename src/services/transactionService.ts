import { Prisma } from '@prisma/client';

import type {
  CategoryBreakdown,
  PaginatedResult,
  SubscriptionSummary,
  TransactionFilters,
  WeeklyTrend,
} from '../types/api';
import { prisma } from '../db/prisma';
import { endOfDay, startOfDay, startOfWeek } from './serviceUtils';

const transactionAccountInclude = Prisma.validator<Prisma.TransactionInclude>()({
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
});

type TransactionListItem = Prisma.TransactionGetPayload<{
  include: typeof transactionAccountInclude;
}>;

function sanitizeLikeQuery(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

export class TransactionService {
  async getTransactions(
    userId: string,
    filters: TransactionFilters,
  ): Promise<PaginatedResult<TransactionListItem>> {
    const where: Prisma.TransactionWhereInput = {
      account: {
        is: {
          plaidItem: {
            is: {
              userId,
            },
          },
        },
      },
    };

    if (filters.startDate || filters.endDate) {
      where.date = {};
      if (filters.startDate) {
        where.date.gte = startOfDay(filters.startDate);
      }
      if (filters.endDate) {
        where.date.lte = endOfDay(filters.endDate);
      }
    }

    if (filters.category) {
      where.OR = [
        { personalCategory: filters.category },
        { category: { has: filters.category } },
      ];
    }

    if (filters.accountId) {
      where.accountId = filters.accountId;
    }

    if (filters.search) {
      const query = sanitizeLikeQuery(filters.search);
      where.OR = [
        ...(where.OR ?? []),
        { name: { contains: query, mode: 'insensitive' } },
        { merchantName: { contains: query, mode: 'insensitive' } },
        { notes: { contains: query, mode: 'insensitive' } },
      ];
    }

    if (typeof filters.minAmountCents === 'number' || typeof filters.maxAmountCents === 'number') {
      where.amountCents = {};
      if (typeof filters.minAmountCents === 'number') {
        where.amountCents.gte = filters.minAmountCents;
      }
      if (typeof filters.maxAmountCents === 'number') {
        where.amountCents.lte = filters.maxAmountCents;
      }
    }

    if (typeof filters.pending === 'boolean') {
      where.pending = filters.pending;
    }

    if (typeof filters.isSubscription === 'boolean') {
      where.isSubscription = filters.isSubscription;
    }

    const [items, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
        include: transactionAccountInclude,
      }),
      prisma.transaction.count({ where }),
    ]);

    return {
      items,
      total,
      page: filters.page,
      pageSize: filters.pageSize,
      totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
    };
  }

  async getSpendingByCategory(userId: string, startDate: Date, endDate: Date) {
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
          gte: startOfDay(startDate),
          lte: endOfDay(endDate),
        },
        amountCents: {
          gt: 0,
        },
      },
      select: {
        amountCents: true,
        category: true,
        personalCategory: true,
        name: true,
        merchantName: true,
      },
    });

    const filtered = transactions.filter((transaction) => {
      const normalized = `${transaction.name} ${transaction.merchantName ?? ''}`.toLowerCase();
      return (
        !normalized.includes('payment') &&
        !normalized.includes('transfer') &&
        !normalized.includes('investment')
      );
    });

    const totals = new Map<string, { totalCents: number; transactionCount: number }>();

    for (const transaction of filtered) {
      const category = transaction.personalCategory ?? transaction.category[0] ?? 'uncategorized';
      const current = totals.get(category) ?? { totalCents: 0, transactionCount: 0 };
      current.totalCents += transaction.amountCents;
      current.transactionCount += 1;
      totals.set(category, current);
    }

    const grandTotal = Array.from(totals.values()).reduce(
      (sum, value) => sum + value.totalCents,
      0,
    );

    return Array.from(totals.entries())
      .map<CategoryBreakdown>(([category, value]) => ({
        category,
        totalCents: value.totalCents,
        transactionCount: value.transactionCount,
        percentOfTotal: grandTotal > 0 ? value.totalCents / grandTotal : 0,
      }))
      .sort((left, right) => right.totalCents - left.totalCents);
  }

  async detectSubscriptions(userId: string): Promise<SubscriptionSummary[]> {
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
        isSubscription: true,
      },
      select: {
        merchantName: true,
        amountCents: true,
        date: true,
      },
      orderBy: {
        date: 'desc',
      },
    });

    const grouped = new Map<
      string,
      { charges: number[]; lastChargeDate: Date; intervals: number[] }
    >();

    for (const transaction of transactions) {
      const merchantName = transaction.merchantName ?? 'Unknown merchant';
      const group = grouped.get(merchantName) ?? {
        charges: [],
        lastChargeDate: transaction.date,
        intervals: [],
      };

      if (group.charges.length > 0) {
        const previousDate = group.lastChargeDate;
        const days =
          Math.abs(transaction.date.getTime() - previousDate.getTime()) / (1000 * 60 * 60 * 24);
        group.intervals.push(days);
      }

      group.charges.push(transaction.amountCents);
      group.lastChargeDate = group.lastChargeDate > transaction.date ? group.lastChargeDate : transaction.date;
      grouped.set(merchantName, group);
    }

    return Array.from(grouped.entries()).map(([merchantName, group]) => {
      const averageCharge =
        group.charges.reduce((sum, charge) => sum + charge, 0) / group.charges.length;
      const averageInterval =
        group.intervals.length > 0
          ? group.intervals.reduce((sum, interval) => sum + interval, 0) / group.intervals.length
          : 30;

      let frequency: SubscriptionSummary['frequency'] = 'monthly';
      if (averageInterval <= 10) {
        frequency = 'weekly';
      } else if (averageInterval >= 300) {
        frequency = 'annual';
      }

      const multiplier = frequency === 'weekly' ? 4.33 : frequency === 'annual' ? 1 / 12 : 1;

      return {
        merchantName,
        estimatedMonthlyCents: Math.round(averageCharge * multiplier),
        lastChargeDate: group.lastChargeDate,
        frequency,
      };
    });
  }

  async getSpendingTrend(userId: string, category: string, weeks: number): Promise<WeeklyTrend[]> {
    const start = new Date();
    start.setDate(start.getDate() - weeks * 7);
    start.setHours(0, 0, 0, 0);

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
        amountCents: {
          gt: 0,
        },
        date: {
          gte: start,
        },
        OR: [{ personalCategory: category }, { category: { has: category } }],
      },
      select: {
        amountCents: true,
        date: true,
      },
      orderBy: {
        date: 'asc',
      },
    });

    const totals = new Map<string, number>();

    for (const transaction of transactions) {
      const weekStart = startOfWeek(transaction.date).toISOString().slice(0, 10);
      totals.set(weekStart, (totals.get(weekStart) ?? 0) + transaction.amountCents);
    }

    const result: WeeklyTrend[] = [];

    for (let index = weeks - 1; index >= 0; index -= 1) {
      const date = new Date();
      date.setDate(date.getDate() - index * 7);
      const weekStart = startOfWeek(date);
      const key = weekStart.toISOString().slice(0, 10);
      result.push({
        weekStart,
        totalCents: totals.get(key) ?? 0,
      });
    }

    return result;
  }

  async flagLargeTransactions(userId: string, thresholdCents: number): Promise<TransactionListItem[]> {
    const since = new Date();
    since.setDate(since.getDate() - 30);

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
        amountCents: {
          gte: thresholdCents,
        },
        isSubscription: false,
        date: {
          gte: since,
        },
      },
      include: transactionAccountInclude,
      orderBy: {
        date: 'desc',
      },
    });

    return transactions.filter((transaction) => {
      const normalized = `${transaction.name} ${transaction.merchantName ?? ''}`.toLowerCase();
      return !normalized.includes('transfer');
    });
  }
}

export const transactionService = new TransactionService();
