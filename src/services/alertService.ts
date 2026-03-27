import { AccountType, AlertType, BudgetAlertState } from '@prisma/client';

import type { AlertResult, PayoffProjection, UtilizationResult } from '../types/api';
import type {
  AlertResolvedPayload,
  AlertTriggeredPayload,
  SocketEventEnvelope,
} from '../types/socketEvents';
import { prisma } from '../db/prisma';
import { broadcastFinancialUpdate } from '../sockets';
import { formatCurrencyCents, formatPercentBasisPoints } from '../utils/currency';
import { NotFoundError, ValidationError } from '../utils/errors';
import {
  computeBudgetUtilizationBasisPoints,
  resolveBudgetAlertState,
} from './budgetService';
import { transactionService } from './transactionService';

function severityForAlert(type: AlertType, thresholdValue: number, value: number | null) {
  if (type === AlertType.CREDIT_UTILIZATION_PERCENT && typeof value === 'number') {
    if (value >= 5000) {
      return 'critical' as const;
    }
    if (value >= 3000) {
      return 'warning' as const;
    }
  }

  if (type === AlertType.BUDGET_PERCENT && typeof value === 'number') {
    if (value >= 10000) {
      return 'critical' as const;
    }
    if (value >= 8000) {
      return 'warning' as const;
    }
  }

  if (
    type === AlertType.BALANCE_BELOW_CENTS ||
    type === AlertType.CREDIT_UTILIZATION_PERCENT
  ) {
    return 'warning' as const;
  }

  if (type === AlertType.LARGE_TRANSACTION_CENTS || type === AlertType.SUBSCRIPTION_DETECTED) {
    return 'info' as const;
  }

  return thresholdValue >= 10000 ? ('critical' as const) : ('warning' as const);
}

function shouldSuppress(lastTriggeredAt: Date | null) {
  if (!lastTriggeredAt) {
    return false;
  }

  const minutesSinceLastTrigger = (Date.now() - lastTriggeredAt.getTime()) / (1000 * 60);
  return minutesSinceLastTrigger < 60;
}

function serializeAlertEnvelope(
  payload: AlertTriggeredPayload,
): SocketEventEnvelope<AlertTriggeredPayload> {
  return {
    event: 'alert:triggered',
    payload,
    timestamp: new Date().toISOString(),
  };
}

function serializeAlertResolvedEnvelope(
  payload: AlertResolvedPayload,
): SocketEventEnvelope<AlertResolvedPayload> {
  return {
    event: 'alert:resolved',
    payload,
    timestamp: new Date().toISOString(),
  };
}

function severityForBudgetAlertState(state: BudgetAlertState): AlertResult['severity'] {
  if (state === BudgetAlertState.CRITICAL) {
    return 'critical';
  }

  if (state === BudgetAlertState.WARNING) {
    return 'warning';
  }

  return 'info';
}

export class AlertService {
  async evaluateAlerts(userId: string): Promise<AlertResult[]> {
    const alerts = await prisma.alert.findMany({
      where: {
        userId,
        isActive: true,
        type: {
          not: AlertType.BUDGET_PERCENT,
        },
      },
    });

    const results: AlertResult[] = [];

    for (const alert of alerts) {
      let triggered = false;
      let message: string | null = null;
      let valueCents: number | undefined;
      let thresholdCents: number | undefined;
      let accountName: string | undefined;
      let severity: AlertResult['severity'] = 'info';

      if (alert.type === AlertType.CREDIT_UTILIZATION_PERCENT) {
        const utilization = await this.getCreditUtilization(userId);
        const value = utilization.overallUtilizationPercent;
        severity = severityForAlert(alert.type, alert.thresholdValue, value);

        if (typeof value === 'number' && value >= alert.thresholdValue) {
          triggered = true;
          message = `Credit utilization is at ${formatPercentBasisPoints(value)} and above your ${formatPercentBasisPoints(alert.thresholdValue)} threshold`;
          valueCents = value;
          thresholdCents = alert.thresholdValue;
        }
      }

      if (alert.type === AlertType.BALANCE_BELOW_CENTS) {
        const account = await prisma.account.findFirst({
          where: {
            plaidItem: {
              is: {
                userId,
              },
            },
            type: AccountType.DEPOSITORY,
            currentBalanceCents: {
              lt: alert.thresholdValue,
            },
          },
          orderBy: {
            currentBalanceCents: 'asc',
          },
        });

        if (account) {
          triggered = true;
          severity = severityForAlert(alert.type, alert.thresholdValue, account.currentBalanceCents);
          accountName = account.name;
          valueCents = account.currentBalanceCents ?? 0;
          thresholdCents = alert.thresholdValue;
          message = `${account.name} balance is ${formatCurrencyCents(valueCents)} and below your ${formatCurrencyCents(alert.thresholdValue)} minimum`;
        }
      }

      if (alert.type === AlertType.LARGE_TRANSACTION_CENTS) {
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const transaction = await prisma.transaction.findFirst({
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
            amountCents: {
              gte: alert.thresholdValue,
            },
          },
          include: {
            account: true,
          },
          orderBy: {
            amountCents: 'desc',
          },
        });

        if (transaction) {
          triggered = true;
          severity = severityForAlert(alert.type, alert.thresholdValue, transaction.amountCents);
          accountName = transaction.account.name;
          valueCents = transaction.amountCents;
          thresholdCents = alert.thresholdValue;
          message = `Large transaction: ${formatCurrencyCents(transaction.amountCents)} at ${transaction.merchantName ?? transaction.name}`;
        }
      }

      if (alert.type === AlertType.SUBSCRIPTION_DETECTED) {
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const transaction = await prisma.transaction.findFirst({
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
            createdAt: {
              gte: since,
            },
          },
          orderBy: {
            createdAt: 'desc',
          },
        });

        if (transaction) {
          triggered = true;
          severity = severityForAlert(alert.type, alert.thresholdValue, null);
          valueCents = transaction.amountCents;
          message = `New recurring charge detected: ${transaction.merchantName ?? transaction.name}`;
        }
      }

      if (triggered && message && !shouldSuppress(alert.lastTriggeredAt)) {
        const payload: AlertTriggeredPayload = {
          alertId: alert.id,
          type: alert.type,
          severity,
          message,
          valueCents,
          thresholdCents,
          accountName,
        };

        broadcastFinancialUpdate(userId, 'alert:triggered', serializeAlertEnvelope(payload));

        await prisma.alert.update({
          where: { id: alert.id },
          data: {
            lastTriggeredAt: new Date(),
          },
        });
      }

      results.push({
        alertId: alert.id,
        type: alert.type,
        triggered,
        severity,
        message,
        valueCents,
        thresholdCents,
        accountName,
      });
    }

    const budgets = await prisma.budget.findMany({
      where: {
        userId,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    const spendingByPeriod = new Map<
      string,
      Awaited<ReturnType<typeof transactionService.getSpendingByCategory>>
    >();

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

    for (const budget of budgets) {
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
      const nextState = resolveBudgetAlertState({
        isActive: budget.isActive,
        alertEnabled: budget.alertEnabled,
        utilizationBasisPoints,
      });

      const isTriggered = nextState !== BudgetAlertState.NORMAL;
      const severity = severityForBudgetAlertState(nextState);
      const warningThresholdBasisPoints = 8000;
      const criticalThresholdBasisPoints = 10000;
      const thresholdBasisPoints =
        nextState === BudgetAlertState.CRITICAL
          ? criticalThresholdBasisPoints
          : warningThresholdBasisPoints;

      if (budget.alertState !== nextState) {
        if (nextState === BudgetAlertState.NORMAL && budget.alertState !== BudgetAlertState.NORMAL) {
          await this.resolveBudgetAlert(userId, {
            id: budget.id,
            category: budget.category,
          });
        } else if (nextState !== BudgetAlertState.NORMAL) {
          const message = `${budget.category} budget is ${formatPercentBasisPoints(utilizationBasisPoints)} spent (${formatCurrencyCents(spentCents)} of ${formatCurrencyCents(budget.limitCents)})`;
          const payload: AlertTriggeredPayload = {
            alertId: `budget:${budget.id}`,
            type: AlertType.BUDGET_PERCENT,
            severity,
            message,
            budgetId: budget.id,
            category: budget.category,
            utilizationBasisPoints,
            spentCents,
            limitCents: budget.limitCents,
            valueCents: utilizationBasisPoints,
            thresholdCents: thresholdBasisPoints,
          };

          broadcastFinancialUpdate(userId, 'alert:triggered', serializeAlertEnvelope(payload));
        }

        await prisma.budget.update({
          where: { id: budget.id },
          data: {
            alertState: nextState,
            lastAlertStateChangedAt: new Date(),
          },
        });
      }

      results.push({
        alertId: `budget:${budget.id}`,
        type: AlertType.BUDGET_PERCENT,
        triggered: isTriggered,
        severity,
        message: isTriggered
          ? `${budget.category} budget is ${formatPercentBasisPoints(utilizationBasisPoints)} spent (${formatCurrencyCents(spentCents)} of ${formatCurrencyCents(budget.limitCents)})`
          : null,
        budgetId: budget.id,
        category: budget.category,
        utilizationBasisPoints,
        spentCents,
        limitCents: budget.limitCents,
        valueCents: utilizationBasisPoints,
        thresholdCents: thresholdBasisPoints,
      });
    }

    return results;
  }

  async resolveBudgetAlert(
    userId: string,
    budget: {
      id: string;
      category: string;
    },
  ) {
    const payload: AlertResolvedPayload = {
      alertId: `budget:${budget.id}`,
      type: AlertType.BUDGET_PERCENT,
      message: `${budget.category} budget is back within its limit`,
      budgetId: budget.id,
      category: budget.category,
    };

    broadcastFinancialUpdate(
      userId,
      'alert:resolved',
      serializeAlertResolvedEnvelope(payload),
    );
  }

  async computeDebtPayoffProjection(userId: string, accountId: string): Promise<PayoffProjection> {
    const account = await prisma.account.findFirst({
      where: {
        id: accountId,
        plaidItem: {
          is: {
            userId,
          },
        },
      },
    });

    if (!account) {
      throw new NotFoundError('Credit account not found', 'ACCOUNT_NOT_FOUND', 404);
    }

    if (account.type !== AccountType.CREDIT) {
      throw new ValidationError('Account must be a credit account', 'ACCOUNT_NOT_CREDIT', 400);
    }

    const rawData = (account.rawData ?? {}) as Record<string, unknown>;
    const liabilities = (rawData.liabilities ?? {}) as Record<string, unknown>;
    const aprValue =
      typeof liabilities.apr_percentage === 'number' ? liabilities.apr_percentage : null;

    const currentBalanceCents = account.currentBalanceCents ?? 0;
    const minimumPaymentCents = Math.max(Math.round(currentBalanceCents * 0.02), 2500);

    if (aprValue === null || aprValue <= 0) {
      return {
        currentBalanceCents,
        aprPercent: null,
        minimumPaymentCents,
        minimumPayoffMonths: null,
        minimumTotalInterestCents: null,
        fullPayoffInterestCents: null,
        note: 'APR is not available from Plaid for this account.',
      };
    }

    const monthlyRate = aprValue / 100 / 12;
    const paymentDollars = minimumPaymentCents / 100;
    const principalDollars = currentBalanceCents / 100;

    if (paymentDollars <= principalDollars * monthlyRate) {
      return {
        currentBalanceCents,
        aprPercent: aprValue,
        minimumPaymentCents,
        minimumPayoffMonths: null,
        minimumTotalInterestCents: null,
        fullPayoffInterestCents: 0,
        note: 'Minimum payment is too low to amortize the current balance.',
      };
    }

    const months =
      -Math.log(1 - (principalDollars * monthlyRate) / paymentDollars) /
      Math.log(1 + monthlyRate);
    const totalPaid = paymentDollars * Math.ceil(months);
    const totalInterestCents = Math.round((totalPaid - principalDollars) * 100);

    return {
      currentBalanceCents,
      aprPercent: aprValue,
      minimumPaymentCents,
      minimumPayoffMonths: Math.ceil(months),
      minimumTotalInterestCents: totalInterestCents,
      fullPayoffInterestCents: 0,
      note: null,
    };
  }

  async getCreditUtilization(userId: string): Promise<UtilizationResult> {
    const accounts = await prisma.account.findMany({
      where: {
        plaidItem: {
          is: {
            userId,
          },
        },
        type: AccountType.CREDIT,
      },
      select: {
        id: true,
        name: true,
        currentBalanceCents: true,
        limitCents: true,
      },
    });

    const accountResults = accounts.map((account) => {
      const balance = account.currentBalanceCents ?? 0;
      const limit = account.limitCents ?? null;
      const utilizationPercent =
        typeof limit === 'number' && limit > 0 ? Math.round((balance / limit) * 10000) : null;

      return {
        accountId: account.id,
        accountName: account.name,
        utilizationPercent,
        currentBalanceCents: balance,
        limitCents: limit,
      };
    });

    const totalBalance = accountResults.reduce((sum, account) => sum + account.currentBalanceCents, 0);
    const totalLimit = accountResults.reduce((sum, account) => sum + (account.limitCents ?? 0), 0);
    const overallUtilizationPercent =
      totalLimit > 0 ? Math.round((totalBalance / totalLimit) * 10000) : null;

    return {
      accounts: accountResults,
      overallUtilizationPercent,
      recommendation:
        typeof overallUtilizationPercent === 'number' && overallUtilizationPercent > 3000
          ? 'Overall credit utilization is above 30%. Paying down revolving balances should be the next priority.'
          : null,
    };
  }
}

export const alertService = new AlertService();
