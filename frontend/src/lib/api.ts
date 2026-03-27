import type {
  Alert,
  AlertResult,
  ApiResponse,
  AuthPayload,
  AuthUser,
  Budget,
  CategoryBreakdown,
  InsightHistory,
  NetWorthResult,
  PaginatedTransactions,
  PlaidItemSummary,
  WeeklyInsightResponse,
  Account,
} from '../types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000';

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: HttpMethod;
  token?: string | null;
  body?: unknown;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await response.json()) as ApiResponse<T>;

  if (!response.ok || !payload.success || payload.data === null) {
    throw new Error(payload.error ?? 'Request failed');
  }

  return payload.data;
}

export const api = {
  register(email: string, password: string) {
    return request<AuthPayload>('/auth/register', {
      method: 'POST',
      body: { email, password },
    });
  },
  login(email: string, password: string) {
    return request<AuthPayload>('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
  },
  getMe(token: string) {
    return request<AuthUser>('/auth/me', { token });
  },
  getNetWorth(token: string) {
    return request<NetWorthResult>('/net-worth', { token });
  },
  getAccounts(token: string) {
    return request<Account[]>('/accounts', { token });
  },
  getTransactions(token: string) {
    return request<PaginatedTransactions>('/transactions?page=1&pageSize=12', { token });
  },
  getSpending(token: string, start: string, end: string) {
    const params = new URLSearchParams({ start, end });
    return request<CategoryBreakdown[]>(`/transactions/spending?${params.toString()}`, { token });
  },
  getAlerts(token: string) {
    return request<Alert[]>('/alerts', { token });
  },
  getBudgets(token: string) {
    return request<Budget[]>('/budget', { token });
  },
  createBudget(
    token: string,
    body: {
      category: string;
      limitCents: number;
      periodStart: string;
      periodEnd: string;
      isActive: boolean;
      alertEnabled: boolean;
    },
  ) {
    return request<Budget>('/budget', {
      method: 'POST',
      token,
      body,
    });
  },
  updateBudget(
    token: string,
    id: string,
    body: Partial<{
      category: string;
      limitCents: number;
      periodStart: string;
      periodEnd: string;
      isActive: boolean;
      alertEnabled: boolean;
    }>,
  ) {
    return request<Budget>(`/budget/${id}`, {
      method: 'PATCH',
      token,
      body,
    });
  },
  deleteBudget(token: string, id: string) {
    return request<{ deleted: true }>(`/budget/${id}`, {
      method: 'DELETE',
      token,
    });
  },
  getPlaidItems(token: string) {
    return request<PlaidItemSummary[]>('/plaid/items', { token });
  },
  createPlaidLinkToken(token: string) {
    return request<{ linkToken: string }>('/plaid/link/token', {
      method: 'POST',
      token,
    });
  },
  exchangePlaidPublicToken(token: string, publicToken: string) {
    return request<{ itemId: string; institution: string }>('/plaid/exchange', {
      method: 'POST',
      token,
      body: { publicToken },
    });
  },
  createSandboxPlaidItem(token: string) {
    return request<{ itemId: string; institution: string }>('/plaid/sandbox/create', {
      method: 'POST',
      token,
      body: {
        institutionId: 'ins_109508',
        username: 'user_transactions_dynamic',
        password: 'pass_good',
      },
    });
  },
  refreshSandboxPlaidItem(token: string, itemId: string) {
    return request<{ transactionsSynced: number }>(`/plaid/sandbox/refresh/${itemId}`, {
      method: 'POST',
      token,
    });
  },
  evaluateAlerts(token: string) {
    return request<AlertResult[]>('/alerts/evaluate', { token });
  },
  getWeeklyInsight(token: string) {
    return request<WeeklyInsightResponse>('/insights/weekly', { token });
  },
  getInsightHistory(token: string) {
    return request<InsightHistory[]>('/insights/history', { token });
  },
  getHealth() {
    return request<{ status: string; db: string; redis: string }>('/health');
  },
};
