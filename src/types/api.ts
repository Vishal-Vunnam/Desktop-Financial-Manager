import type { AccountType, AlertType, BudgetAlertState } from '@prisma/client';

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: string | null;
  code: string | null;
  timestamp: string;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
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
  asOf: Date;
}

export interface NetWorthSnapshot {
  date: Date;
  netWorthCents: number;
}

export interface InstitutionSummaryDto {
  itemId: string;
  name: string;
  status: string;
  lastSyncedAt: Date | null;
}

export interface AccountDto {
  id: string;
  name: string;
  officialName: string | null;
  type: AccountType;
  subtype: string | null;
  currency: string;
  currentBalanceCents: number | null;
  availableBalanceCents: number | null;
  limitCents: number | null;
  isoCurrencyCode: string | null;
  lastUpdatedAt: Date | null;
  institution: InstitutionSummaryDto;
}

export interface TransactionDto {
  id: string;
  amountCents: number;
  currency: string;
  date: Date;
  displayName: string;
  merchantName: string | null;
  primaryCategory: string | null;
  category: string[];
  personalCategory: string | null;
  pending: boolean;
  notes: string | null;
  isSubscription: boolean;
  account: {
    id: string;
    name: string;
    type: AccountType;
    institutionName: string;
  };
}

export interface TransactionFilters {
  startDate?: Date;
  endDate?: Date;
  category?: string;
  accountId?: string;
  search?: string;
  minAmountCents?: number;
  maxAmountCents?: number;
  pending?: boolean;
  isSubscription?: boolean;
  page: number;
  pageSize: number;
}

export interface CategoryBreakdown {
  category: string;
  totalCents: number;
  transactionCount: number;
  percentOfTotal: number;
}

export interface BudgetSummaryDto {
  id: string;
  category: string;
  limitCents: number;
  periodStart: Date;
  periodEnd: Date;
  isActive: boolean;
  alertEnabled: boolean;
  alertState: BudgetAlertState;
  lastAlertStateChangedAt: Date | null;
  spentCents: number;
  remainingCents: number;
  utilizationBasisPoints: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface SubscriptionSummary {
  merchantName: string;
  estimatedMonthlyCents: number;
  lastChargeDate: Date;
  frequency: 'weekly' | 'monthly' | 'annual';
}

export interface WeeklyTrend {
  weekStart: Date;
  totalCents: number;
}

export interface AlertResult {
  alertId: string;
  type: AlertType;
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

export interface UtilizationAccount {
  accountId: string;
  accountName: string;
  utilizationPercent: number | null;
  currentBalanceCents: number;
  limitCents: number | null;
}

export interface UtilizationResult {
  accounts: UtilizationAccount[];
  overallUtilizationPercent: number | null;
  recommendation: string | null;
}

export interface PayoffProjection {
  currentBalanceCents: number;
  aprPercent: number | null;
  minimumPaymentCents: number;
  minimumPayoffMonths: number | null;
  minimumTotalInterestCents: number | null;
  fullPayoffInterestCents: number | null;
  note?: string | null;
}

export interface InsightContext {
  weekEnding: string;
  netWorthCents: number;
  netWorthChangeCents: number;
  topSpendingCategories: Array<{
    category: string;
    amountCents: number;
    vsLastWeekPercent: number;
  }>;
  subscriptionTotalMonthlyCents: number;
  creditUtilizationPercent: number;
  investmentValueCents: number;
  dividendIncomeThisMonthCents: number;
  largeTransactionsCount: number;
  checkingBalanceCents: number;
  savingsBalanceCents: number;
}

export interface AlertSeverityMap {
  type: AlertType;
  severity: 'info' | 'warning' | 'critical';
}

export interface HoldingsResult {
  holdings: Array<{
    plaidAccountId: string;
    name: string;
    ticker: string | null;
    quantity: number;
    institutionValueCents: number;
    costBasisCents: number | null;
    unrealizedGainCents: number | null;
    type: string | null;
  }>;
}

export interface AllocationResult {
  allocations: Array<{
    type: string;
    valueCents: number;
    percentOfPortfolio: number;
    warning: boolean;
  }>;
  totalPortfolioCents: number;
}

export interface BalanceChangeSummary {
  accountId: string;
  accountName: string;
  accountType: AccountType;
  previousBalanceCents: number | null;
  currentBalanceCents: number;
  changeCents: number;
}
