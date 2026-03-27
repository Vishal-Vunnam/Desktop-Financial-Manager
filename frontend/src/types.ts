export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: string | null;
  code: string | null;
  timestamp: string;
}

export interface AuthUser {
  id: string;
  email: string;
  createdAt?: string;
}

export interface AuthPayload {
  token: string;
  user: AuthUser;
}

export interface NetWorthResult {
  netWorthCents: number;
  assetsCents: number;
  liabilitiesCents: number;
  breakdown: {
    checkingCents: number;
    savingsCents: number;
    investmentCents: number;
    creditCardBalanceCents: number;
    loanBalanceCents: number;
  };
  asOf: string;
}

export interface Account {
  id: string;
  name: string;
  officialName: string | null;
  type: 'DEPOSITORY' | 'INVESTMENT' | 'CREDIT' | 'LOAN' | 'OTHER';
  subtype: string | null;
  currency: string;
  currentBalanceCents: number | null;
  availableBalanceCents: number | null;
  limitCents: number | null;
  isoCurrencyCode: string | null;
  lastUpdatedAt: string | null;
  institution: {
    itemId: string;
    name: string;
    status: string;
    lastSyncedAt: string | null;
  };
}

export interface Transaction {
  id: string;
  displayName: string;
  merchantName: string | null;
  amountCents: number;
  currency: string;
  date: string;
  primaryCategory: string | null;
  pending: boolean;
  isSubscription: boolean;
  personalCategory: string | null;
  category: string[];
  notes: string | null;
  account: {
    id: string;
    name: string;
    type: string;
    institutionName: string;
  };
}

export interface PaginatedTransactions {
  items: Transaction[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface Budget {
  id: string;
  category: string;
  limitCents: number;
  periodStart: string;
  periodEnd: string;
  isActive: boolean;
  alertEnabled: boolean;
  alertState: 'NORMAL' | 'WARNING' | 'CRITICAL';
  lastAlertStateChangedAt: string | null;
  spentCents: number;
  remainingCents: number;
  utilizationBasisPoints: number;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryBreakdown {
  category: string;
  totalCents: number;
  transactionCount: number;
  percentOfTotal: number;
}

export interface Alert {
  id: string;
  type: string;
  thresholdValue: number;
  isActive: boolean;
  lastTriggeredAt: string | null;
}

export interface AlertResult {
  alertId: string;
  type: string;
  triggered: boolean;
  severity: 'info' | 'warning' | 'critical';
  message: string | null;
  budgetId?: string;
  category?: string;
  utilizationBasisPoints?: number;
  spentCents?: number;
  limitCents?: number;
  valueCents?: number;
  thresholdCents?: number;
  accountName?: string;
}

export interface InsightHistory {
  id: string;
  weekEnding: string;
  insightText: string;
  model: string;
  createdAt: string;
}

export interface WeeklyInsightResponse {
  insight: string;
  generatedAt: string;
}

export interface PlaidItemSummary {
  id: string;
  institutionId: string;
  institutionName: string;
  status: string;
  consentExpiresAt: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface SocketEventEnvelope<T> {
  event: string;
  payload: T;
  timestamp: string;
}

export interface ConnectedPayload {
  serverTime: string;
  socketId: string;
}

export interface AlertTriggeredPayload {
  alertId: string;
  type: string;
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
  type: string;
  message: string;
  budgetId?: string;
  category?: string;
}

export interface BalanceUpdatedPayload {
  accountId: string;
  accountName: string;
  accountType: Account['type'];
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
