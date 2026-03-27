import { BudgetAlertState } from '@prisma/client';

import type { BudgetSummaryDto } from '../types/api';
import { prisma } from '../db/prisma';
import { NotFoundError } from '../utils/errors';
import { transactionService } from './transactionService';

export function computeBudgetUtilizationBasisPoints(limitCents: number, spentCents: number) {
  if (limitCents <= 0) {
    return 0;
  }

  return Math.round((spentCents / limitCents) * 10000);
}

export function resolveBudgetAlertState(input: {
  isActive: boolean;
  alertEnabled: boolean;
  utilizationBasisPoints: number;
}) {
  if (!input.isActive || !input.alertEnabled) {
    return BudgetAlertState.NORMAL;
  }

  if (input.utilizationBasisPoints >= 10000) {
    return BudgetAlertState.CRITICAL;
  }

  if (input.utilizationBasisPoints >= 8000) {
    return BudgetAlertState.WARNING;
  }

  return BudgetAlertState.NORMAL;
}

export class BudgetService {
  async listBudgetSummaries(userId: string): Promise<BudgetSummaryDto[]> {
    const budgets = await prisma.budget.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { category: 'asc' }],
    });

    return this.serializeBudgetSummaries(userId, budgets);
  }

  async getBudgetSummary(userId: string, budgetId: string): Promise<BudgetSummaryDto> {
    const budget = await prisma.budget.findFirst({
      where: {
        id: budgetId,
        userId,
      },
    });

    if (!budget) {
      throw new NotFoundError('Budget not found', 'BUDGET_NOT_FOUND', 404);
    }

    const [summary] = await this.serializeBudgetSummaries(userId, [budget]);
    return summary;
  }

  private async serializeBudgetSummaries(
    userId: string,
    budgets: Array<
      Awaited<ReturnType<typeof prisma.budget.findMany>>[number]
    >,
  ): Promise<BudgetSummaryDto[]> {
    if (budgets.length === 0) {
      return [];
    }

    const spendingByPeriod = new Map<string, Awaited<ReturnType<typeof transactionService.getSpendingByCategory>>>();

    for (const budget of budgets) {
      const periodKey = `${budget.periodStart.toISOString()}::${budget.periodEnd.toISOString()}`;
      if (!spendingByPeriod.has(periodKey)) {
        const spending = await transactionService.getSpendingByCategory(
          userId,
          budget.periodStart,
          budget.periodEnd,
        );
        spendingByPeriod.set(periodKey, spending);
      }
    }

    return budgets.map((budget) => {
      const periodKey = `${budget.periodStart.toISOString()}::${budget.periodEnd.toISOString()}`;
      const spending = spendingByPeriod.get(periodKey) ?? [];
      const categorySpend = spending.find(
        (entry) => entry.category.toLowerCase() === budget.category.toLowerCase(),
      );
      const spentCents = categorySpend?.totalCents ?? 0;
      const utilizationBasisPoints = computeBudgetUtilizationBasisPoints(
        budget.limitCents,
        spentCents,
      );

      return {
        id: budget.id,
        category: budget.category,
        limitCents: budget.limitCents,
        periodStart: budget.periodStart,
        periodEnd: budget.periodEnd,
        isActive: budget.isActive,
        alertEnabled: budget.alertEnabled,
        alertState: resolveBudgetAlertState({
          isActive: budget.isActive,
          alertEnabled: budget.alertEnabled,
          utilizationBasisPoints,
        }),
        lastAlertStateChangedAt: budget.lastAlertStateChangedAt,
        spentCents,
        remainingCents: budget.limitCents - spentCents,
        utilizationBasisPoints,
        createdAt: budget.createdAt,
        updatedAt: budget.updatedAt,
      };
    });
  }
}

export const budgetService = new BudgetService();
