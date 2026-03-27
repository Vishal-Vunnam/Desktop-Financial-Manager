import Anthropic from '@anthropic-ai/sdk';
import type { Prisma } from '@prisma/client';

import type { InsightContext } from '../types/api';
import type { InsightReadyPayload, SocketEventEnvelope } from '../types/socketEvents';
import { env } from '../config/env';
import { prisma } from '../db/prisma';
import { redis } from '../db/redis';
import { broadcastFinancialUpdate } from '../sockets';
import { netWorthService } from './netWorthService';
import { transactionService } from './transactionService';
import { alertService } from './alertService';
import { startOfDay } from './serviceUtils';

const anthropic = new Anthropic({
  apiKey: env.ANTHROPIC_API_KEY,
});

function insightCacheKey(userId: string, weekEnding: string) {
  return `insight:${userId}:${weekEnding}`;
}

function serializeInsightEnvelope(
  payload: InsightReadyPayload,
): SocketEventEnvelope<InsightReadyPayload> {
  return {
    event: 'insight:ready',
    payload,
    timestamp: new Date().toISOString(),
  };
}

function extractText(response: Awaited<ReturnType<typeof anthropic.messages.create>>) {
  if (!('content' in response)) {
    return '';
  }

  return response.content
    .filter((block): block is Extract<(typeof response.content)[number], { type: 'text' }> => {
      return block.type === 'text';
    })
    .map((block) => block.text)
    .join('\n')
    .trim();
}

function getWeekEnding(date = new Date()) {
  const copy = startOfDay(date);
  const day = copy.getDay();
  copy.setDate(copy.getDate() + (7 - day) % 7);
  return copy;
}

export class AIInsightService {
  async buildInsightContext(userId: string): Promise<InsightContext> {
    const now = new Date();
    const weekEnding = getWeekEnding(now);
    const previousWeekStart = new Date(weekEnding);
    previousWeekStart.setDate(previousWeekStart.getDate() - 13);
    const currentWeekStart = new Date(weekEnding);
    currentWeekStart.setDate(currentWeekStart.getDate() - 6);
    currentWeekStart.setHours(0, 0, 0, 0);

    const currentNetWorth = await netWorthService.computeNetWorth(userId);
    const history = await netWorthService.getNetWorthHistory(userId, 8);
    const previousNetWorth = history.length > 1 ? history[history.length - 2].netWorthCents : currentNetWorth.netWorthCents;

    const [thisWeekSpend, lastWeekSpend, subscriptions, utilization, largeTransactions, accounts, dividendTransactions] =
      await Promise.all([
        transactionService.getSpendingByCategory(userId, currentWeekStart, weekEnding),
        transactionService.getSpendingByCategory(
          userId,
          previousWeekStart,
          new Date(currentWeekStart.getTime() - 1),
        ),
        transactionService.detectSubscriptions(userId),
        alertService.getCreditUtilization(userId),
        transactionService.flagLargeTransactions(userId, 20_000),
        prisma.account.findMany({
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
          },
        }),
        prisma.transaction.findMany({
          where: {
            account: {
              is: {
                plaidItem: {
                  is: {
                    userId,
                  },
                },
                type: 'INVESTMENT',
              },
            },
            OR: [{ name: { contains: 'dividend', mode: 'insensitive' } }],
            date: {
              gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
            },
          },
          select: {
            amountCents: true,
          },
        }),
      ]);

    const lastWeekMap = new Map(lastWeekSpend.map((entry) => [entry.category, entry.totalCents]));
    const topSpendingCategories = thisWeekSpend.slice(0, 5).map((entry) => {
      const previous = lastWeekMap.get(entry.category) ?? 0;
      const delta = previous === 0 ? 100 : ((entry.totalCents - previous) / previous) * 100;

      return {
        category: entry.category,
        amountCents: entry.totalCents,
        vsLastWeekPercent: Number.isFinite(delta) ? Number(delta.toFixed(2)) : 100,
      };
    });

    const checkingBalanceCents = accounts
      .filter((account) => account.type === 'DEPOSITORY' && account.subtype !== 'savings')
      .reduce((sum, account) => sum + (account.currentBalanceCents ?? 0), 0);

    const savingsBalanceCents = accounts
      .filter((account) => account.type === 'DEPOSITORY' && account.subtype === 'savings')
      .reduce((sum, account) => sum + (account.currentBalanceCents ?? 0), 0);

    const investmentValueCents = accounts
      .filter((account) => account.type === 'INVESTMENT')
      .reduce((sum, account) => sum + (account.currentBalanceCents ?? 0), 0);

    const dividendIncomeThisMonthCents = dividendTransactions.reduce(
      (sum, transaction) => sum + Math.abs(transaction.amountCents),
      0,
    );

    return {
      weekEnding: weekEnding.toISOString().slice(0, 10),
      netWorthCents: currentNetWorth.netWorthCents,
      netWorthChangeCents: currentNetWorth.netWorthCents - previousNetWorth,
      topSpendingCategories,
      subscriptionTotalMonthlyCents: subscriptions.reduce(
        (sum, subscription) => sum + subscription.estimatedMonthlyCents,
        0,
      ),
      creditUtilizationPercent: utilization.overallUtilizationPercent ?? 0,
      investmentValueCents,
      dividendIncomeThisMonthCents,
      largeTransactionsCount: largeTransactions.length,
      checkingBalanceCents,
      savingsBalanceCents,
    };
  }

  async generateWeeklyInsight(userId: string): Promise<string> {
    const context = await this.buildInsightContext(userId);
    const cacheKey = insightCacheKey(userId, context.weekEnding);
    const cached = await redis.get(cacheKey);

    if (cached) {
      return cached;
    }

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 800,
      temperature: 0,
      system:
        'You are a personal financial advisor assistant. You will receive a weekly financial summary for a user. Generate 3-5 specific, actionable insights based on the data. Focus on spending trends vs historical averages, credit health, savings rate, and investment growth. Be direct and specific with numbers. Do not be sycophantic. Do not invent data not present in the summary. Format as plain prose paragraphs, not bullet points.',
      messages: [
        {
          role: 'user',
          content: JSON.stringify(context),
        },
      ],
    });

    const insightText = extractText(response);

    await prisma.insightLog.create({
      data: {
        userId,
        weekEnding: new Date(context.weekEnding),
        inputSummary: context as unknown as Prisma.InputJsonValue,
        insightText,
        model: 'claude-sonnet-4-20250514',
      },
    });

    await redis.set(cacheKey, insightText, 'EX', 7 * 24 * 60 * 60);

    broadcastFinancialUpdate(
      userId,
      'insight:ready',
      serializeInsightEnvelope({
        insightText,
        weekEnding: context.weekEnding,
      }),
    );

    return insightText;
  }

  async generateSpendingAnomaly(userId: string, category: string): Promise<string | null> {
    const trend = await transactionService.getSpendingTrend(userId, category, 8);
    if (trend.length === 0) {
      return null;
    }

    const current = trend[trend.length - 1]?.totalCents ?? 0;
    const prior = trend.slice(0, -1);
    const average =
      prior.length > 0
        ? prior.reduce((sum, week) => sum + week.totalCents, 0) / prior.length
        : 0;

    if (average <= 0 || current <= average * 1.5) {
      return null;
    }

    const response = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 100,
      temperature: 0,
      system:
        'You are a financial anomaly detector. Return one sentence. State only the observed spending anomaly with the provided numbers. Do not add greetings or filler.',
      messages: [
        {
          role: 'user',
          content: JSON.stringify({
            category,
            currentWeekCents: current,
            eightWeekAverageCents: Math.round(average),
          }),
        },
      ],
    });

    return extractText(response) || null;
  }
}

export const aiInsightService = new AIInsightService();
