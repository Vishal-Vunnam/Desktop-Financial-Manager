import {
  Landmark,
  PiggyBank,
  TrendingUp,
  CreditCard,
  HandCoins,
  Wallet,
  CircleDot,
} from 'lucide-react';
import type { Account } from '../types';
import { formatCurrency } from '../lib/format';

const accountTypeIcons: Record<string, typeof Landmark> = {
  DEPOSITORY: Landmark,
  INVESTMENT: TrendingUp,
  CREDIT: CreditCard,
  LOAN: HandCoins,
  BROKERAGE: TrendingUp,
  OTHER: Wallet,
};

interface AccountsListProps {
  accounts: Account[];
}

export function AccountsList({ accounts }: AccountsListProps) {
  if (accounts.length === 0) {
    return (
      <div className="empty-state">
        <CircleDot size={20} strokeWidth={1.5} className="icon-empty" />
        No synced accounts yet. Connect Plaid and run the first sync.
      </div>
    );
  }

  return (
    <div className="stack-list">
      {accounts.map((account) => {
        const Icon = accountTypeIcons[account.type] ?? Wallet;
        return (
          <article className="list-card" key={account.id}>
            <div className="list-card-left">
              <span className="list-icon">
                <Icon size={18} strokeWidth={1.6} />
              </span>
              <div>
                <h3>{account.name}</h3>
                <p>
                  {account.institution?.name ?? 'Linked institution'} · {account.type}
                  {account.subtype ? ` / ${account.subtype}` : ''}
                </p>
              </div>
            </div>
            <div className="metric-block">
              <strong>{formatCurrency(account.currentBalanceCents)}</strong>
              <span>
                {account.type === 'CREDIT' && account.limitCents !== null
                  ? `Limit ${formatCurrency(account.limitCents)}`
                  : account.availableBalanceCents !== null
                  ? `Available ${formatCurrency(account.availableBalanceCents)}`
                  : account.lastUpdatedAt
                    ? `Updated ${new Date(account.lastUpdatedAt).toLocaleDateString()}`
                    : 'Live balance'}
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
