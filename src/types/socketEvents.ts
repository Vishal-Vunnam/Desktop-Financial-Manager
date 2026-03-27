import type { AccountType, AlertType } from '@prisma/client';

export interface SocketEventEnvelope<T> {
  event: string;
  payload: T;
  timestamp: string;
}

export interface AlertTriggeredPayload {
  alertId: string;
  type: AlertType;
  severity: 'info' | 'warning' | 'critical';
  message: string;
  budgetId?: string;
  category?: string;
  utilizationBasisPoints?: number;
  spentCents?: number;
  limitCents?: number;
  valueCents?: number;
  thresholdCents?: number;
  accountName?: string;
}

export interface AlertResolvedPayload {
  alertId: string;
  type: AlertType;
  message: string;
  budgetId?: string;
  category?: string;
}

export interface BalanceUpdatedPayload {
  accountId: string;
  accountName: string;
  accountType: AccountType;
  currentBalanceCents: number;
  previousBalanceCents: number | null;
  changeCents: number;
}

export interface TransactionNewPayload {
  transactionId: string;
  accountName: string;
  amountCents: number;
  merchantName: string | null;
  category: string;
  pending: boolean;
  isSubscription: boolean;
  date: string;
}

export interface NetWorthUpdatedPayload {
  netWorthCents: number;
  assetsCents: number;
  liabilitiesCents: number;
  changeSinceLastSyncCents: number;
}

export interface InsightReadyPayload {
  insightText: string;
  weekEnding: string;
}
