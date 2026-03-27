import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  CreditCard,
  LayoutDashboard,
  Link2,
  LogOut,
  PencilLine,
  Plus,
  RefreshCw,
  Wallet,
  Wifi,
  WifiOff,
  AlertTriangle,
  Lightbulb,
  ArrowDownUp,
  PiggyBank,
  TrendingUp,
  Server,
  Landmark,
  CircleDollarSign,
  Receipt,
  HandCoins,
  Trash2,
  DollarSign,
  Tag,
  Percent,
  Target,
  Bell,
  Power,
  ExternalLink,
} from 'lucide-react';

import { AccountsList } from './components/AccountsList';
import { AlertsPanel } from './components/AlertsPanel';
import { AuthPanel } from './components/AuthPanel';
import { InsightPanel } from './components/InsightPanel';
import { PlaidPanel } from './components/PlaidPanel';
import { StatCard } from './components/StatCard';
import { TransactionsList } from './components/TransactionsList';
import { useFinancialSocket } from './hooks/useFinancialSocket';
import { api } from './lib/api';
import { formatCompactCurrency, formatCurrency, formatDateTime } from './lib/format';
import { clearStoredToken, getStoredToken, setStoredToken } from './lib/storage';
import type {
  Account,
  AlertResult,
  AuthUser,
  Budget,
  CategoryBreakdown,
  InsightHistory,
  NetWorthResult,
  PlaidItemSummary,
  Transaction,
} from './types';

type AuthMode = 'login' | 'register';
type AppPage = (typeof futurePages)[number]['name'];

interface BudgetGuideCard {
  id: string;
  title: string;
  source: string;
  url: string;
  summary: string;
  recommendations: string[];
  quickSet?: {
    category: string;
    percent: number;
  };
}

const futurePages = [
  { name: 'Overview', status: 'live', icon: LayoutDashboard },
  { name: 'Budgets', status: 'live', icon: BarChart3 },
  { name: 'AI Coach', status: 'soon', icon: BrainCircuit },
  { name: 'Accounts', status: 'live', icon: CreditCard },
] as const;

function getStoredBudgetIncome() {
  try {
    return window.localStorage.getItem('financial-planner-budget-income') ?? '';
  } catch {
    return '';
  }
}

function storeBudgetIncome(value: string) {
  try {
    window.localStorage.setItem('financial-planner-budget-income', value);
  } catch {
    // Ignore local persistence failures and keep the planner usable in memory.
  }
}

const budgetGuideCards: BudgetGuideCard[] = [
  {
    id: 'vanguard-50-30-20',
    title: '50 / 30 / 20',
    source: 'Vanguard',
    url: 'https://ownyourfuture.vanguard.com/content/en/learn/financial-planning/how-do-i-make-a-budget.html',
    summary:
      'A simple starting point when you want broad buckets instead of lots of line items.',
    recommendations: [
      'Needs around 50% of after-tax income',
      'Wants around 30%',
      'Savings and debt payoff around 20%',
    ],
    quickSet: {
      category: 'Savings & Debt',
      percent: 20,
    },
  },
  {
    id: 'fidelity-plan-your-pay',
    title: '60 / 30 / 10 + 15',
    source: 'Fidelity',
    url: 'https://www.fidelity.com/learning-center/personal-finance/spending-and-saving',
    summary:
      'A slightly looser real-world spending framework that still protects saving.',
    recommendations: [
      'Must-haves at 60% or less of take-home pay',
      'Nice-to-haves around 30%',
      'Near-term goals and emergency savings around 10%',
      'Retirement target of 15% of pre-tax income',
    ],
    quickSet: {
      category: 'Emergency & Near-Term Savings',
      percent: 10,
    },
  },
  {
    id: 'ramsey-category-caps',
    title: 'Category Caps',
    source: 'Ramsey Solutions',
    url: 'https://www.ramseysolutions.com/budgeting/budget-percentages',
    summary:
      'Useful if you want harder caps on key categories instead of only broad buckets.',
    recommendations: [
      'Housing at or under 25% of take-home pay',
      'Miscellaneous buffer around 5%',
      'Starter emergency fund first, then 3–6 months of essential expenses',
    ],
    quickSet: {
      category: 'Housing',
      percent: 25,
    },
  },
  {
    id: 'consumer-budget-process',
    title: 'Monthly Budget Process',
    source: 'consumer.gov',
    url: 'https://consumer.gov/your-money/making-budget',
    summary:
      'Good budgeting is not only percentages. Track bills, variable spending, and what really happened.',
    recommendations: [
      'List fixed bills and variable expenses',
      'Estimate monthly income before setting limits',
      'Review actual spending each month and adjust next month’s plan',
    ],
  },
];

function toDateInputValue(value: Date) {
  return value.toISOString().slice(0, 10);
}

function getCurrentMonthRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  return {
    start: toDateInputValue(start),
    end: toDateInputValue(end),
    label: start.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    }),
  };
}

function formatPercent(value: number) {
  return `${value.toFixed(value >= 100 ? 0 : 1)}%`;
}

function normalizeAccounts(
  accounts: unknown[],
  plaidItems: PlaidItemSummary[],
): Account[] {
  const plaidItemsById = new Map(plaidItems.map((item) => [item.id, item]));

  return accounts.map((rawAccount) => {
    const account = rawAccount as Record<string, unknown>;
    const institution = account.institution as Record<string, unknown> | undefined;
    const plaidItemId =
      typeof account.plaidItemId === 'string'
        ? account.plaidItemId
        : typeof institution?.itemId === 'string'
          ? institution.itemId
          : 'unknown-item';
    const plaidItem = plaidItemsById.get(plaidItemId);

    return {
      id: String(account.id ?? ''),
      name: String(account.name ?? 'Linked account'),
      officialName:
        typeof account.officialName === 'string' ? account.officialName : null,
      type: (account.type as Account['type']) ?? 'OTHER',
      subtype: typeof account.subtype === 'string' ? account.subtype : null,
      currency: typeof account.currency === 'string' ? account.currency : 'USD',
      currentBalanceCents:
        typeof account.currentBalanceCents === 'number' ? account.currentBalanceCents : null,
      availableBalanceCents:
        typeof account.availableBalanceCents === 'number' ? account.availableBalanceCents : null,
      limitCents: typeof account.limitCents === 'number' ? account.limitCents : null,
      isoCurrencyCode:
        typeof account.isoCurrencyCode === 'string' ? account.isoCurrencyCode : null,
      lastUpdatedAt:
        typeof account.lastUpdatedAt === 'string'
          ? account.lastUpdatedAt
          : typeof account.updatedAt === 'string'
            ? account.updatedAt
            : null,
      institution: {
        itemId: plaidItemId,
        name:
          typeof institution?.name === 'string'
            ? institution.name
            : plaidItem?.institutionName ?? 'Linked institution',
        status:
          typeof institution?.status === 'string'
            ? institution.status
            : plaidItem?.status ?? 'ACTIVE',
        lastSyncedAt:
          typeof institution?.lastSyncedAt === 'string'
            ? institution.lastSyncedAt
            : plaidItem?.lastSyncedAt ?? null,
      },
    };
  });
}

function normalizeTransactions(
  transactions: unknown[],
  accounts: Account[],
): Transaction[] {
  const accountsById = new Map(accounts.map((account) => [account.id, account]));

  return transactions.map((rawTransaction) => {
    const transaction = rawTransaction as Record<string, unknown>;
    const accountRecord = transaction.account as Record<string, unknown> | undefined;
    const accountId =
      typeof accountRecord?.id === 'string'
        ? accountRecord.id
        : typeof transaction.accountId === 'string'
          ? transaction.accountId
          : 'unknown-account';
    const linkedAccount = accountsById.get(accountId);
    const category = Array.isArray(transaction.category)
      ? transaction.category.filter((value): value is string => typeof value === 'string')
      : [];

    return {
      id: String(transaction.id ?? ''),
      displayName:
        typeof transaction.displayName === 'string'
          ? transaction.displayName
          : typeof transaction.merchantName === 'string'
            ? transaction.merchantName
            : typeof transaction.name === 'string'
              ? transaction.name
              : 'Transaction',
      merchantName:
        typeof transaction.merchantName === 'string' ? transaction.merchantName : null,
      amountCents:
        typeof transaction.amountCents === 'number' ? transaction.amountCents : 0,
      currency: typeof transaction.currency === 'string' ? transaction.currency : 'USD',
      date:
        typeof transaction.date === 'string'
          ? transaction.date
          : new Date().toISOString(),
      primaryCategory:
        typeof transaction.primaryCategory === 'string'
          ? transaction.primaryCategory
          : typeof transaction.personalCategory === 'string'
            ? transaction.personalCategory
            : category[0] ?? null,
      pending: Boolean(transaction.pending),
      isSubscription: Boolean(transaction.isSubscription),
      personalCategory:
        typeof transaction.personalCategory === 'string'
          ? transaction.personalCategory
          : null,
      category,
      notes: typeof transaction.notes === 'string' ? transaction.notes : null,
      account: {
        id: accountId,
        name:
          typeof accountRecord?.name === 'string'
            ? accountRecord.name
            : linkedAccount?.name ?? 'Linked account',
        type:
          typeof accountRecord?.type === 'string'
            ? accountRecord.type
            : linkedAccount?.type ?? 'OTHER',
        institutionName:
          typeof accountRecord?.institutionName === 'string'
            ? accountRecord.institutionName
            : linkedAccount?.institution.name ?? 'Linked institution',
      },
    };
  });
}

export function App() {
  const monthRange = getCurrentMonthRange();
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [activePage, setActivePage] = useState<AppPage>('Overview');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [netWorth, setNetWorth] = useState<NetWorthResult | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [alerts, setAlerts] = useState<AlertResult[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [spendingByCategory, setSpendingByCategory] = useState<CategoryBreakdown[]>([]);
  const [insight, setInsight] = useState<string | null>(null);
  const [insightGeneratedAt, setInsightGeneratedAt] = useState<string | null>(null);
  const [insightHistory, setInsightHistory] = useState<InsightHistory[]>([]);
  const [plaidItems, setPlaidItems] = useState<PlaidItemSummary[]>([]);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [plaidLoading, setPlaidLoading] = useState(false);
  const [plaidError, setPlaidError] = useState<string | null>(null);
  const [systemHealth, setSystemHealth] = useState<{
    status: string;
    db: string;
    redis: string;
  } | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [monthlyTakeHomeDollars, setMonthlyTakeHomeDollars] = useState(getStoredBudgetIncome);
  const [budgetForm, setBudgetForm] = useState({
    category: '',
    targetPercent: '',
    limitDollars: '',
    isActive: true,
    alertEnabled: true,
  });

  function resetBudgetForm() {
    setBudgetForm({
      category: '',
      targetPercent: '',
      limitDollars: '',
      isActive: true,
      alertEnabled: true,
    });
    setEditingBudgetId(null);
    setBudgetError(null);
  }

  function syncLimitFromPercent(percentValue: string, incomeValue = monthlyTakeHomeDollars) {
    const monthlyIncome = Number.parseFloat(incomeValue);
    const percent = Number.parseFloat(percentValue);

    if (Number.isNaN(monthlyIncome) || monthlyIncome <= 0 || Number.isNaN(percent)) {
      return '';
    }

    return ((monthlyIncome * percent) / 100).toFixed(2);
  }

  function syncPercentFromLimit(limitValue: string, incomeValue = monthlyTakeHomeDollars) {
    const monthlyIncome = Number.parseFloat(incomeValue);
    const limit = Number.parseFloat(limitValue);

    if (Number.isNaN(monthlyIncome) || monthlyIncome <= 0 || Number.isNaN(limit)) {
      return '';
    }

    return ((limit / monthlyIncome) * 100).toFixed(1);
  }

  function applyBudgetGuide(category: string, percent: number) {
    setBudgetForm((current) => ({
      ...current,
      category,
      targetPercent: String(percent),
      limitDollars: syncLimitFromPercent(String(percent)),
    }));
    setBudgetError(null);
    setActivePage('Budgets');
  }

  useEffect(() => {
    storeBudgetIncome(monthlyTakeHomeDollars);
  }, [monthlyTakeHomeDollars]);

  async function loadBudgetWorkspace(activeToken: string) {
    const [budgetData, spendingData] = await Promise.all([
      api.getBudgets(activeToken),
      api.getSpending(activeToken, monthRange.start, monthRange.end),
    ]);

    setBudgets(budgetData);
    setSpendingByCategory(spendingData);
  }

  async function loadDashboard(activeToken: string) {
    setLoadingDashboard(true);
    setDashboardError(null);

    try {
      const [
        me,
        health,
        netWorthData,
        accountsData,
        transactionData,
        alertData,
        budgetData,
        spendingData,
        insightHistoryData,
        plaidItemsData,
      ] = await Promise.all([
        api.getMe(activeToken),
        api.getHealth(),
        api.getNetWorth(activeToken),
        api.getAccounts(activeToken),
        api.getTransactions(activeToken),
        api.evaluateAlerts(activeToken),
        api.getBudgets(activeToken),
        api.getSpending(activeToken, monthRange.start, monthRange.end),
        api.getInsightHistory(activeToken).catch(() => []),
        api.getPlaidItems(activeToken),
      ]);

      const normalizedAccounts = normalizeAccounts(accountsData as unknown[], plaidItemsData);
      const normalizedTransactions = normalizeTransactions(
        transactionData.items as unknown[],
        normalizedAccounts,
      );

      setUser(me);
      setSystemHealth(health);
      setNetWorth(netWorthData);
      setAccounts(normalizedAccounts);
      setTransactions(normalizedTransactions);
      setAlerts(alertData);
      setBudgets(budgetData);
      setSpendingByCategory(spendingData);
      setInsightHistory(insightHistoryData);
      setPlaidItems(plaidItemsData);

      try {
        const weeklyInsight = await api.getWeeklyInsight(activeToken);
        setInsight(weeklyInsight.insight);
        setInsightGeneratedAt(weeklyInsight.generatedAt);
      } catch {
        setInsight(null);
        setInsightGeneratedAt(null);
      }
    } catch (error) {
      setDashboardError((error as Error).message);
    } finally {
      setLoadingDashboard(false);
    }
  }

  useEffect(() => {
    if (!token) {
      return;
    }

    void loadDashboard(token);
  }, [token]);

  const liveConnection = useFinancialSocket({
    token,
    onNetWorthUpdated: (payload) => {
      setNetWorth((current) =>
        current
          ? {
              ...current,
              netWorthCents: payload.netWorthCents,
              assetsCents: payload.assetsCents,
              liabilitiesCents: payload.liabilitiesCents,
              asOf: new Date().toISOString(),
            }
          : current,
      );
    },
    onTransactionNew: (payload) => {
      setTransactions((current) => [
        {
          id: payload.transactionId,
          displayName: payload.merchantName ?? payload.category,
          merchantName: payload.merchantName,
          amountCents: payload.amountCents,
          currency: 'USD',
          date: payload.date,
          primaryCategory: payload.category,
          pending: payload.pending,
          isSubscription: payload.isSubscription,
          personalCategory: payload.category,
          category: [payload.category],
          notes: null,
          account: {
            id: `live-${payload.transactionId}`,
            name: payload.accountName,
            type: 'UNKNOWN',
            institutionName: 'Live event',
          },
        },
        ...current,
      ].slice(0, 12));

      if (token) {
        void loadBudgetWorkspace(token);
      }
    },
    onAlertTriggered: (payload) => {
      setAlerts((current) => {
        const next = current.filter((alert) => alert.alertId !== payload.alertId);
        return [
          {
            alertId: payload.alertId,
            type: payload.type,
            triggered: true,
            severity: payload.severity,
            message: payload.message,
            valueCents: payload.valueCents,
            thresholdCents: payload.thresholdCents,
            accountName: payload.accountName,
            budgetId: payload.budgetId,
            category: payload.category,
            utilizationBasisPoints: payload.utilizationBasisPoints,
            spentCents: payload.spentCents,
            limitCents: payload.limitCents,
          },
          ...next,
        ];
      });

      if (payload.budgetId) {
        setBudgets((current) =>
          current.map((budget) =>
            budget.id === payload.budgetId
              ? {
                  ...budget,
                  alertState: payload.severity === 'critical' ? 'CRITICAL' : 'WARNING',
                  spentCents: payload.spentCents ?? budget.spentCents,
                  limitCents: payload.limitCents ?? budget.limitCents,
                  remainingCents:
                    typeof payload.spentCents === 'number' && typeof payload.limitCents === 'number'
                      ? payload.limitCents - payload.spentCents
                      : budget.remainingCents,
                  utilizationBasisPoints:
                    payload.utilizationBasisPoints ?? budget.utilizationBasisPoints,
                  lastAlertStateChangedAt: new Date().toISOString(),
                }
              : budget,
          ),
        );
      }
    },
    onAlertResolved: (payload) => {
      setAlerts((current) => current.filter((alert) => alert.alertId !== payload.alertId));

      if (payload.budgetId) {
        setBudgets((current) =>
          current.map((budget) =>
            budget.id === payload.budgetId
              ? {
                  ...budget,
                  alertState: 'NORMAL',
                  lastAlertStateChangedAt: new Date().toISOString(),
                }
              : budget,
          ),
        );
      }
    },
    onInsightReady: (payload) => {
      setInsight(payload.insightText);
      setInsightGeneratedAt(new Date().toISOString());
      setInsightHistory((current) => [
        {
          id: `${payload.weekEnding}-${payload.insightText.slice(0, 24)}`,
          weekEnding: payload.weekEnding,
          insightText: payload.insightText,
          model: 'claude-sonnet-4-20250514',
          createdAt: new Date().toISOString(),
        },
        ...current,
      ]);
    },
  });

  const cashOnHandCents = useMemo(() => {
    return accounts
      .filter((account) => account.type === 'DEPOSITORY')
      .reduce((sum, account) => sum + (account.currentBalanceCents ?? 0), 0);
  }, [accounts]);

  const monthlyRunwayText = useMemo(() => {
    if (!netWorth) {
      return 'Waiting for live balances';
    }

    const liabilitiesShare = netWorth.liabilitiesCents / 100;
    const assetsShare = Math.max(netWorth.assetsCents / 100, 1);
    const ratio = assetsShare / Math.max(liabilitiesShare, 1);
    return `${ratio.toFixed(1)}x asset coverage`;
  }, [netWorth]);

  async function handleAuthenticate(email: string, password: string) {
    setAuthLoading(true);
    setAuthError(null);

    try {
      const response =
        authMode === 'login'
          ? await api.login(email, password)
          : await api.register(email, password);

      setStoredToken(response.token);
      setToken(response.token);
      setUser(response.user);
    } catch (error) {
      setAuthError((error as Error).message);
    } finally {
      setAuthLoading(false);
    }
  }

  function handleSignOut() {
    clearStoredToken();
    setToken(null);
    setUser(null);
    setNetWorth(null);
    setAccounts([]);
    setTransactions([]);
    setAlerts([]);
    setBudgets([]);
    setSpendingByCategory([]);
    setInsight(null);
    setInsightHistory([]);
    setPlaidItems([]);
    setLinkToken(null);
    resetBudgetForm();
  }

  async function handleCreateLinkToken() {
    if (!token) {
      return;
    }

    setPlaidLoading(true);
    setPlaidError(null);
    try {
      const response = await api.createPlaidLinkToken(token);
      setLinkToken(response.linkToken);
    } catch (error) {
      setPlaidError((error as Error).message);
    } finally {
      setPlaidLoading(false);
    }
  }

  async function handleExchangePublicToken(publicToken: string) {
    if (!token) {
      return;
    }

    setPlaidLoading(true);
    setPlaidError(null);
    try {
      await api.exchangePlaidPublicToken(token, publicToken);
      setLinkToken(null);
      await loadDashboard(token);
    } catch (error) {
      setPlaidError((error as Error).message);
    } finally {
      setPlaidLoading(false);
    }
  }

  async function handleCreateSandboxItem() {
    if (!token) {
      return;
    }

    setPlaidLoading(true);
    setPlaidError(null);
    try {
      await api.createSandboxPlaidItem(token);
      await loadDashboard(token);
    } catch (error) {
      setPlaidError((error as Error).message);
    } finally {
      setPlaidLoading(false);
    }
  }

  async function handleRefreshSandboxItem(itemId: string) {
    if (!token) {
      return;
    }

    setPlaidLoading(true);
    setPlaidError(null);
    try {
      await api.refreshSandboxPlaidItem(token, itemId);
      await loadDashboard(token);
    } catch (error) {
      setPlaidError((error as Error).message);
    } finally {
      setPlaidLoading(false);
    }
  }

  function handleEditBudget(budget: Budget) {
    setEditingBudgetId(budget.id);
    setBudgetForm({
      category: budget.category,
      targetPercent: syncPercentFromLimit((budget.limitCents / 100).toFixed(2)),
      limitDollars: (budget.limitCents / 100).toFixed(2),
      isActive: budget.isActive,
      alertEnabled: budget.alertEnabled,
    });
    setBudgetError(null);
    setActivePage('Budgets');
  }

  async function handleSubmitBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!token) {
      return;
    }

    const limitNumber = Number.parseFloat(budgetForm.limitDollars);
    if (!budgetForm.category.trim() || Number.isNaN(limitNumber) || limitNumber < 0) {
      setBudgetError('Enter a category and a valid monthly limit.');
      return;
    }

    setBudgetSaving(true);
    setBudgetError(null);

    try {
      const payload = {
        category: budgetForm.category.trim(),
        limitCents: Math.round(limitNumber * 100),
        periodStart: monthRange.start,
        periodEnd: monthRange.end,
        isActive: budgetForm.isActive,
        alertEnabled: budgetForm.alertEnabled,
      };

      if (editingBudgetId) {
        const existing = budgets.find((budget) => budget.id === editingBudgetId);
        await api.updateBudget(token, editingBudgetId, {
          ...payload,
          periodStart: existing?.periodStart ?? payload.periodStart,
          periodEnd: existing?.periodEnd ?? payload.periodEnd,
        });
      } else {
        await api.createBudget(token, payload);
      }

      await loadBudgetWorkspace(token);
      resetBudgetForm();
    } catch (error) {
      setBudgetError((error as Error).message);
    } finally {
      setBudgetSaving(false);
    }
  }

  async function handleDeleteBudget(id: string) {
    if (!token) {
      return;
    }

    setBudgetSaving(true);
    setBudgetError(null);

    try {
      await api.deleteBudget(token, id);
      await loadBudgetWorkspace(token);
      if (editingBudgetId === id) {
        resetBudgetForm();
      }
    } catch (error) {
      setBudgetError((error as Error).message);
    } finally {
      setBudgetSaving(false);
    }
  }

  function renderPlaceholderPage(config: {
    eyebrow: string;
    title: string;
    description: string;
    bullets: string[];
    icon: React.ReactNode;
  }) {
    return (
      <div className="placeholder-page">
        <section className="hero-strip hero-strip--placeholder">
          <div className="hero-copy">
            <div className="eyebrow">{config.eyebrow}</div>
            <h1>{config.title}</h1>
            <p>{config.description}</p>
          </div>
          <div className="placeholder-mark">{config.icon}</div>
        </section>

        <section className="section-block">
          <div className="section-header">
            <div className="section-title">
              <div className="eyebrow">Planned Surface</div>
              <h2>What will live here</h2>
            </div>
          </div>

          <div className="placeholder-list">
            {config.bullets.map((bullet) => (
              <div className="placeholder-row" key={bullet}>
                {bullet}
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  function renderOverviewPage() {
    return (
      <>
        <section className="hero-strip">
          <div className="hero-copy">
            <div className="eyebrow">Live Balance Sheet</div>
            <h1>{formatCompactCurrency(netWorth?.netWorthCents)}</h1>
            <p>
              {netWorth ? `As of ${formatDateTime(netWorth.asOf)}` : 'Waiting for the first sync'}
              {liveConnection.lastSyncAt
                ? ` · Last event ${formatDateTime(liveConnection.lastSyncAt)}`
                : ' · No live event yet'}
            </p>
          </div>

          <div className="hero-stats">
            <StatCard
              label="Cash on Hand"
              value={formatCompactCurrency(cashOnHandCents)}
              meta="Depository balances"
              icon={<Wallet size={16} strokeWidth={1.8} />}
            />
            <StatCard
              label="Liabilities"
              value={formatCompactCurrency(netWorth?.liabilitiesCents)}
              meta={monthlyRunwayText}
              icon={<TrendingUp size={16} strokeWidth={1.8} />}
            />
            <StatCard
              label="System"
              value={systemHealth?.status === 'ok' ? 'Healthy' : 'Unknown'}
              meta={
                systemHealth
                  ? `DB ${systemHealth.db} · Redis ${systemHealth.redis}`
                  : 'Checking services'
              }
              icon={<Server size={16} strokeWidth={1.8} />}
            />
          </div>
        </section>

        <section className="section-block">
          <div className="section-header">
            <div className="section-title">
              <div className="eyebrow">Balances</div>
              <h2>
                <PiggyBank size={22} strokeWidth={1.5} className="icon-section" />
                Current Composition
              </h2>
            </div>
          </div>

          <div className="snapshot-grid">
            <div className="snapshot-metric">
              <span className="snapshot-label">
                <Landmark size={14} strokeWidth={1.8} className="icon-inline" />
                Checking
              </span>
              <strong>{formatCurrency(netWorth?.breakdown.checkingCents)}</strong>
            </div>
            <div className="snapshot-metric">
              <span className="snapshot-label">
                <PiggyBank size={14} strokeWidth={1.8} className="icon-inline" />
                Savings
              </span>
              <strong>{formatCurrency(netWorth?.breakdown.savingsCents)}</strong>
            </div>
            <div className="snapshot-metric">
              <span className="snapshot-label">
                <TrendingUp size={14} strokeWidth={1.8} className="icon-inline" />
                Investments
              </span>
              <strong>{formatCurrency(netWorth?.breakdown.investmentCents)}</strong>
            </div>
            <div className="snapshot-metric">
              <span className="snapshot-label">
                <CreditCard size={14} strokeWidth={1.8} className="icon-inline" />
                Credit Cards
              </span>
              <strong>{formatCurrency(netWorth?.breakdown.creditCardBalanceCents)}</strong>
            </div>
            <div className="snapshot-metric">
              <span className="snapshot-label">
                <HandCoins size={14} strokeWidth={1.8} className="icon-inline" />
                Loans
              </span>
              <strong>{formatCurrency(netWorth?.breakdown.loanBalanceCents)}</strong>
            </div>
          </div>
        </section>

        <div className="content-grid">
          <div className="content-main">
            <section className="section-block">
              <div className="section-header">
                <div className="section-title">
                  <div className="eyebrow">Connections</div>
                  <h2>
                    <Link2 size={22} strokeWidth={1.5} className="icon-section" />
                    Plaid
                  </h2>
                </div>
              </div>

              <PlaidPanel
                isSandbox={(import.meta.env.VITE_PLAID_ENV ?? 'sandbox') === 'sandbox'}
                linkToken={linkToken}
                loadingLinkToken={plaidLoading}
                plaidError={plaidError}
                plaidItems={plaidItems}
                onCreateLinkToken={handleCreateLinkToken}
                onExchangePublicToken={handleExchangePublicToken}
                onCreateSandboxItem={handleCreateSandboxItem}
                onRefreshSandboxItem={handleRefreshSandboxItem}
              />
            </section>

            <section className="section-block">
              <div className="section-header">
                <div className="section-title">
                  <div className="eyebrow">Accounts</div>
                  <h2>
                    <CircleDollarSign size={22} strokeWidth={1.5} className="icon-section" />
                    Where the Money Lives
                  </h2>
                </div>
              </div>

              <AccountsList accounts={accounts} />
            </section>

            <section className="section-block">
              <div className="section-header">
                <div className="section-title">
                  <div className="eyebrow">Activity</div>
                  <h2>
                    <ArrowDownUp size={22} strokeWidth={1.5} className="icon-section" />
                    Recent Transactions
                  </h2>
                </div>
              </div>

              <TransactionsList transactions={transactions} />
            </section>
          </div>

          <div className="content-side">
            <section className="section-block">
              <div className="section-header">
                <div className="section-title">
                  <div className="eyebrow">Attention</div>
                  <h2>
                    <AlertTriangle size={22} strokeWidth={1.5} className="icon-section" />
                    Alerts
                  </h2>
                </div>
              </div>

              <AlertsPanel alerts={alerts} />
            </section>

            <section className="section-block">
              <div className="section-header">
                <div className="section-title">
                  <div className="eyebrow">Guidance</div>
                  <h2>
                    <Lightbulb size={22} strokeWidth={1.5} className="icon-section" />
                    Weekly Insight
                  </h2>
                </div>
              </div>

              <InsightPanel
                insight={insight}
                generatedAt={insightGeneratedAt}
                history={insightHistory}
              />
            </section>
          </div>
        </div>
      </>
    );
  }

  function renderBudgetsPage() {
    const monthlyIncome = Number.parseFloat(monthlyTakeHomeDollars);
    const spendingMap = new Map(
      spendingByCategory.map((entry) => [entry.category.toLowerCase(), entry.totalCents]),
    );
    const totalBudgetedCents = budgets
      .filter((budget) => budget.isActive)
      .reduce((sum, budget) => sum + budget.limitCents, 0);
    const totalSpentAgainstBudgetsCents = budgets
      .filter((budget) => budget.isActive)
      .reduce((sum, budget) => sum + budget.spentCents, 0);
    const categorySuggestions = spendingByCategory
      .filter(
        (entry) =>
          !budgets.some(
            (budget) => budget.category.toLowerCase() === entry.category.toLowerCase(),
          ),
      )
      .slice(0, 6);

    return (
      <div className="budgets-page">
        <section className="hero-strip">
          <div className="hero-copy">
            <div className="eyebrow">Budgets</div>
            <h1>{formatCompactCurrency(totalBudgetedCents)}</h1>
            <p>
              Planned for {monthRange.label}. {budgets.filter((budget) => budget.isActive).length}{' '}
              active category budgets with live spending matched from synced transactions.
            </p>
          </div>

          <div className="hero-stats">
            <StatCard
              label="Spent So Far"
              value={formatCompactCurrency(totalSpentAgainstBudgetsCents)}
              meta={monthRange.label}
              icon={<Receipt size={16} strokeWidth={1.8} />}
            />
            <StatCard
              label="Remaining"
              value={formatCompactCurrency(totalBudgetedCents - totalSpentAgainstBudgetsCents)}
              meta={
                totalBudgetedCents > 0
                  ? `${formatPercent((totalSpentAgainstBudgetsCents / totalBudgetedCents) * 100)} used`
                  : 'No active budget limits yet'
              }
              icon={<CheckCircle2 size={16} strokeWidth={1.8} />}
            />
            <StatCard
              label="Tracked Categories"
              value={String(spendingByCategory.length)}
              meta="Observed in this month’s spending"
              icon={<BarChart3 size={16} strokeWidth={1.8} />}
            />
          </div>
        </section>

        <section className="section-block">
          <div className="section-header">
            <div className="section-title">
              <div className="eyebrow">Research</div>
              <h2>
                <Lightbulb size={22} strokeWidth={1.5} className="icon-section" />
                Advisor-Backed Budget Models
              </h2>
            </div>
          </div>

          <div className="guide-grid">
            {budgetGuideCards.map((card) => (
              <article className="guide-card" key={card.id}>
                <div className="guide-card-top">
                  <div>
                    <div className="eyebrow">{card.source}</div>
                    <h3>{card.title}</h3>
                  </div>
                  <a
                    className="ghost-button"
                    href={card.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={13} strokeWidth={2} />
                    Source
                  </a>
                </div>
                <p>{card.summary}</p>
                <div className="guide-points">
                  {card.recommendations.map((point) => (
                    <div className="guide-point" key={point}>
                      {point}
                    </div>
                  ))}
                </div>
                {card.quickSet ? (
                  <button
                    className="ghost-button"
                    type="button"
                    onClick={() => applyBudgetGuide(card.quickSet!.category, card.quickSet!.percent)}
                  >
                    Use {card.quickSet.percent}% for {card.quickSet.category}
                  </button>
                ) : null}
              </article>
            ))}
          </div>
        </section>

        <div className="content-grid">
          <div className="content-main">
            <section className="section-block">
              <div className="section-header">
                <div className="section-title">
                  <div className="eyebrow">Month Plan</div>
                  <h2>
                    <BarChart3 size={22} strokeWidth={1.5} className="icon-section" />
                    Category Budgets
                  </h2>
                </div>
              </div>

              {budgets.length === 0 ? (
                <div className="empty-state">
                  <BarChart3 size={20} strokeWidth={1.5} className="icon-empty" />
                  No budgets yet. Start with a category you spend on every month and set a hard cap.
                </div>
              ) : (
                <div className="budget-list">
                  {budgets.map((budget) => {
                    const spentCents = budget.spentCents;
                    const remainingCents = budget.remainingCents;
                    const utilizationPercent = budget.utilizationBasisPoints / 100;

                    return (
                      <article className="budget-row" key={budget.id}>
                        <div className="budget-row-top">
                          <div>
                            <h3>{budget.category}</h3>
                            <p>
                              {budget.isActive ? 'Active' : 'Paused'} ·{' '}
                              {budget.alertEnabled ? budget.alertState : 'Alerts off'} · {monthRange.label}
                            </p>
                          </div>
                          <div className="budget-row-actions">
                            <button
                              className="ghost-button"
                              type="button"
                              onClick={() => handleEditBudget(budget)}
                            >
                              <PencilLine size={14} strokeWidth={2} />
                              Edit
                            </button>
                            <button
                              className="ghost-button"
                              type="button"
                              onClick={() => void handleDeleteBudget(budget.id)}
                            >
                              <Trash2 size={14} strokeWidth={2} />
                              Delete
                            </button>
                          </div>
                        </div>

                        <div className="budget-row-metrics">
                          <span>{formatCurrency(spentCents)} spent</span>
                          <span>{formatCurrency(budget.limitCents)} cap</span>
                          {Number.isNaN(monthlyIncome) || monthlyIncome <= 0 ? null : (
                            <span>{formatPercent((budget.limitCents / 100 / monthlyIncome) * 100)} of income</span>
                          )}
                          <span className={remainingCents >= 0 ? 'positive' : 'negative'}>
                            {remainingCents >= 0 ? 'Remaining ' : 'Over by '}
                            {formatCurrency(Math.abs(remainingCents))}
                          </span>
                        </div>

                        <div className="budget-progress">
                          <div
                            className={`budget-progress-bar ${utilizationPercent >= 100 ? 'budget-progress-bar--danger' : utilizationPercent >= 80 ? 'budget-progress-bar--warning' : ''}`}
                            style={{ width: `${Math.min(utilizationPercent, 100)}%` }}
                          />
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <div className="content-side">
            <section className="section-block">
              <div className="section-header">
                <div className="section-title">
                  <div className="eyebrow">{editingBudgetId ? 'Edit Budget' : 'New Budget'}</div>
                  <h2>
                    <Plus size={22} strokeWidth={1.5} className="icon-section" />
                    Monthly Limit
                  </h2>
                </div>
              </div>

              <form className="budget-form" onSubmit={handleSubmitBudget}>
                <label>
                  <span className="input-label">
                    <DollarSign size={14} strokeWidth={1.8} />
                    Monthly take-home pay
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={monthlyTakeHomeDollars}
                    onChange={(event) => {
                      const nextValue = event.target.value;
                      setMonthlyTakeHomeDollars(nextValue);
                      setBudgetForm((current) => ({
                        ...current,
                        targetPercent: syncPercentFromLimit(current.limitDollars, nextValue),
                      }));
                    }}
                    placeholder="5000.00"
                  />
                </label>

                <label>
                  <span className="input-label">
                    <Tag size={14} strokeWidth={1.8} />
                    Category
                  </span>
                  <input
                    type="text"
                    value={budgetForm.category}
                    onChange={(event) =>
                      setBudgetForm((current) => ({
                        ...current,
                        category: event.target.value,
                      }))
                    }
                    placeholder="Groceries"
                    list="budget-category-suggestions"
                    required
                  />
                </label>

                <label>
                  <span className="input-label">
                    <Percent size={14} strokeWidth={1.8} />
                    Target percent of take-home
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={budgetForm.targetPercent}
                    onChange={(event) =>
                      setBudgetForm((current) => ({
                        ...current,
                        targetPercent: event.target.value,
                        limitDollars: syncLimitFromPercent(event.target.value),
                      }))
                    }
                    placeholder={monthlyTakeHomeDollars ? '12.5' : 'Set take-home pay first'}
                    disabled={!monthlyTakeHomeDollars}
                  />
                </label>

                <label>
                  <span className="input-label">
                    <Target size={14} strokeWidth={1.8} />
                    Monthly limit
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={budgetForm.limitDollars}
                    onChange={(event) =>
                      setBudgetForm((current) => ({
                        ...current,
                        limitDollars: event.target.value,
                        targetPercent: syncPercentFromLimit(event.target.value),
                      }))
                    }
                    placeholder="450.00"
                    required
                  />
                </label>

                <label className="budget-toggle">
                  <input
                    type="checkbox"
                    checked={budgetForm.isActive}
                    onChange={(event) =>
                      setBudgetForm((current) => ({
                        ...current,
                        isActive: event.target.checked,
                      }))
                    }
                  />
                  <Power size={14} strokeWidth={1.8} />
                  Active this month
                </label>

                <label className="budget-toggle">
                  <input
                    type="checkbox"
                    checked={budgetForm.alertEnabled}
                    onChange={(event) =>
                      setBudgetForm((current) => ({
                        ...current,
                        alertEnabled: event.target.checked,
                      }))
                    }
                  />
                  <Bell size={14} strokeWidth={1.8} />
                  Show alerts at 80% and 100%
                </label>

                <div className="timestamp">{monthRange.label}</div>
                {Number.isNaN(monthlyIncome) || monthlyIncome <= 0 ? (
                  <div className="banner">
                    Add monthly take-home pay if you want source-backed percentages to convert into
                    dollar caps.
                  </div>
                ) : null}

                {budgetError ? <div className="banner banner--error">{budgetError}</div> : null}

                <div className="plaid-actions">
                  <button className="primary-button" type="submit" disabled={budgetSaving}>
                    {budgetSaving
                      ? 'Saving...'
                      : editingBudgetId
                        ? 'Save Budget'
                        : 'Create Budget'}
                  </button>
                  {editingBudgetId ? (
                    <button
                      className="ghost-button"
                      type="button"
                      onClick={resetBudgetForm}
                    >
                      Cancel
                    </button>
                  ) : null}
                </div>

                <datalist id="budget-category-suggestions">
                  {categorySuggestions.map((entry) => (
                    <option key={entry.category} value={entry.category} />
                  ))}
                </datalist>
              </form>
            </section>

            <section className="section-block">
              <div className="section-header">
                <div className="section-title">
                  <div className="eyebrow">Observed Spend</div>
                  <h2>
                    <Receipt size={22} strokeWidth={1.5} className="icon-section" />
                    This Month
                  </h2>
                </div>
              </div>

              {spendingByCategory.length === 0 ? (
                <div className="empty-state">
                  <Receipt size={20} strokeWidth={1.5} className="icon-empty" />
                  Spending categories will appear here after more synced transactions land.
                </div>
              ) : (
                <div className="stack-list">
                  {spendingByCategory.slice(0, 6).map((entry) => (
                    <article className="list-card" key={entry.category}>
                      <div className="list-card-left">
                        <span className="list-icon">
                          <Receipt size={16} strokeWidth={1.8} />
                        </span>
                        <div>
                          <h3>{entry.category}</h3>
                          <p>{entry.transactionCount} transactions</p>
                        </div>
                      </div>
                      <div className="metric-block">
                        <strong>{formatCurrency(entry.totalCents)}</strong>
                        <span>{formatPercent(entry.percentOfTotal * 100)} of tracked spend</span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  }

  function renderAccountsPage() {
    const institutionGroups = plaidItems
      .map((item) => ({
        ...item,
        accounts: accounts.filter((account) => account.institution.itemId === item.id),
      }))
      .filter((group) => group.accounts.length > 0);

    const ungroupedAccounts = accounts.filter(
      (account) => !institutionGroups.some((group) => group.id === account.institution.itemId),
    );

    return (
      <div className="accounts-page">
        <section className="hero-strip">
          <div className="hero-copy">
            <div className="eyebrow">Accounts</div>
            <h1>{accounts.length}</h1>
            <p>
              {institutionGroups.length > 0
                ? `${institutionGroups.length} institution connections with live balances and sync status.`
                : 'Connect Plaid to start grouping institutions, balances, and sync state.'}
            </p>
          </div>

          <div className="hero-stats">
            <StatCard
              label="Institutions"
              value={String(institutionGroups.length)}
              meta="Connected through Plaid"
              icon={<Landmark size={16} strokeWidth={1.8} />}
            />
            <StatCard
              label="Depository"
              value={String(accounts.filter((account) => account.type === 'DEPOSITORY').length)}
              meta={formatCompactCurrency(
                accounts
                  .filter((account) => account.type === 'DEPOSITORY')
                  .reduce((sum, account) => sum + (account.currentBalanceCents ?? 0), 0),
              )}
              icon={<PiggyBank size={16} strokeWidth={1.8} />}
            />
            <StatCard
              label="Credit & Loans"
              value={String(
                accounts.filter((account) => account.type === 'CREDIT' || account.type === 'LOAN')
                  .length,
              )}
              meta={formatCompactCurrency(
                accounts
                  .filter((account) => account.type === 'CREDIT' || account.type === 'LOAN')
                  .reduce((sum, account) => sum + (account.currentBalanceCents ?? 0), 0),
              )}
              icon={<CreditCard size={16} strokeWidth={1.8} />}
            />
          </div>
        </section>

        <section className="section-block">
          <div className="section-header">
            <div className="section-title">
              <div className="eyebrow">Connections</div>
              <h2>
                <Link2 size={22} strokeWidth={1.5} className="icon-section" />
                Institution Overview
              </h2>
            </div>
          </div>

          {institutionGroups.length === 0 && ungroupedAccounts.length === 0 ? (
            <div className="empty-state">
              <CircleDollarSign size={20} strokeWidth={1.5} className="icon-empty" />
              No account connections yet. Use Plaid from the overview page to create the first item.
            </div>
          ) : (
            <div className="institution-groups">
              {institutionGroups.map((group) => (
                <section className="institution-group" key={group.id}>
                  <div className="institution-header">
                    <div>
                      <div className="eyebrow">Institution</div>
                      <h3>{group.institutionName}</h3>
                    </div>
                    <div className="institution-meta">
                      <span className={`status-chip status-chip--${group.status.toLowerCase().replace(/_/g, '-')}`}>
                        {group.status.replace(/_/g, ' ')}
                      </span>
                      <span>
                        {group.lastSyncedAt
                          ? `Last sync ${formatDateTime(group.lastSyncedAt)}`
                          : 'Awaiting first sync'}
                      </span>
                    </div>
                  </div>

                  <AccountsList accounts={group.accounts} />
                </section>
              ))}

              {ungroupedAccounts.length > 0 ? (
                <section className="institution-group">
                  <div className="institution-header">
                    <div>
                      <div className="eyebrow">Institution</div>
                      <h3>Other linked accounts</h3>
                    </div>
                    <div className="institution-meta">
                      <span>Grouped from direct account payloads</span>
                    </div>
                  </div>

                  <AccountsList accounts={ungroupedAccounts} />
                </section>
              ) : null}
            </div>
          )}
        </section>

        <section className="section-block">
          <div className="section-header">
            <div className="section-title">
              <div className="eyebrow">Recent Activity</div>
              <h2>
                <ArrowDownUp size={22} strokeWidth={1.5} className="icon-section" />
                Transactions Across Accounts
              </h2>
            </div>
          </div>

          <TransactionsList transactions={transactions} />
        </section>
      </div>
    );
  }

  function renderPageContent() {
    if (activePage === 'Budgets') {
      return renderBudgetsPage();
    }

    if (activePage === 'AI Coach') {
      return renderPlaceholderPage({
        eyebrow: 'AI Coach',
        title: 'Guidance, anomalies, and questions.',
        description:
          'This page will become the place for asking the finance assistant questions and reviewing generated insight history.',
        bullets: [
          'Ask questions against your personal finance data',
          'Weekly insight history and anomaly explanations',
          'Suggested actions around spending, debt, and savings',
        ],
        icon: <BrainCircuit size={48} strokeWidth={1.4} />,
      });
    }

    if (activePage === 'Accounts') {
      return renderAccountsPage();
    }

    return renderOverviewPage();
  }

  if (!token) {
    return (
      <main className="shell shell--auth">
        <div className="orb orb-a" />
        <div className="orb orb-b" />
        <AuthPanel
          mode={authMode}
          loading={authLoading}
          error={authError}
          onSubmit={handleAuthenticate}
          onToggleMode={() =>
            setAuthMode((current) => (current === 'login' ? 'register' : 'login'))
          }
        />
      </main>
    );
  }

  return (
    <main className="shell shell--app">
      <div className="orb orb-a" />
      <div className="orb orb-b" />

      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="eyebrow">Financial Planner</div>
          <h2>Private Ledger</h2>
          <p>{user?.email ?? 'Connected user'}</p>
        </div>

        <nav className="sidebar-nav" aria-label="App navigation">
          {futurePages.map((page) => (
            <button
              key={page.name}
              type="button"
              className={`nav-link nav-link--${page.status} ${activePage === page.name ? 'nav-link--active' : ''}`}
              onClick={() => setActivePage(page.name)}
            >
              <span className="nav-link-label">
                <page.icon size={16} strokeWidth={1.8} />
                {page.name}
              </span>
              <small>
                {page.name === activePage ? 'Open' : page.status === 'live' ? 'Ready' : 'Soon'}
              </small>
            </button>
          ))}
        </nav>

        <div className="sidebar-footnote">
          <div className="eyebrow">Connection</div>
          <p className="connection-status">
            {liveConnection.status === 'live' ? (
              <>
                <Wifi size={14} strokeWidth={1.8} className="icon-inline icon-accent" />
                Live updates active
              </>
            ) : (
              <>
                <WifiOff size={14} strokeWidth={1.8} className="icon-inline icon-muted" />
                Reconnecting...
              </>
            )}
          </p>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-summary">
            <div className="eyebrow">{activePage}</div>
            <p>
              {activePage === 'Overview'
                ? 'Your financial snapshot — balances, institutions, alerts, and AI guidance at a glance.'
                : activePage === 'Budgets'
                  ? 'Set monthly limits, compare them with live spending, and keep category discipline in one place.'
                : 'This workspace has its own surface now, so new features can land without crowding the overview.'}
            </p>
          </div>

          <div className="topbar-actions">
            <div className={`live-pill live-pill--${liveConnection.status}`}>
              <span className="live-dot" />
              {liveConnection.status === 'live' ? 'Live' : liveConnection.status}
            </div>
            <button
              className="ghost-button"
              type="button"
              onClick={() => token && void loadDashboard(token)}
            >
              <RefreshCw size={14} strokeWidth={2} />
              Refresh
            </button>
            <button className="ghost-button" type="button" onClick={handleSignOut}>
              <LogOut size={14} strokeWidth={2} />
              Sign Out
            </button>
          </div>
        </header>

        {dashboardError ? <div className="banner banner--error">{dashboardError}</div> : null}
        {loadingDashboard ? <div className="banner banner--loading">Loading dashboard data...</div> : null}

        {renderPageContent()}
      </div>
    </main>
  );
}
