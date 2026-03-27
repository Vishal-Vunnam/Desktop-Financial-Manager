import {
  ArrowDownLeft,
  ArrowUpRight,
  ReceiptText,
} from 'lucide-react';
import type { Transaction } from '../types';
import { formatCurrency, formatDate } from '../lib/format';

interface TransactionsListProps {
  transactions: Transaction[];
}

export function TransactionsList({ transactions }: TransactionsListProps) {
  if (transactions.length === 0) {
    return (
      <div className="empty-state">
        <ReceiptText size={20} strokeWidth={1.5} className="icon-empty" />
        Recent transactions will appear here after the first Plaid sync.
      </div>
    );
  }

  return (
    <div className="stack-list">
      {transactions.map((transaction) => {
        const isExpense = transaction.amountCents > 0;
        return (
          <article className="list-card" key={transaction.id}>
            <div className="list-card-left">
              <span className={`list-icon ${isExpense ? 'list-icon--expense' : 'list-icon--income'}`}>
                {isExpense
                  ? <ArrowUpRight size={16} strokeWidth={2} />
                  : <ArrowDownLeft size={16} strokeWidth={2} />
                }
              </span>
              <div>
                <h3>{transaction.displayName}</h3>
                <p>
                  {transaction.account.institutionName ?? 'Linked institution'} ·{' '}
                  {transaction.account.name ?? 'Linked account'} ·{' '}
                  {transaction.primaryCategory ?? 'uncategorized'}
                </p>
              </div>
            </div>
            <div className="metric-block">
              <strong className={isExpense ? 'negative' : 'positive'}>
                {isExpense ? '-' : '+'}
                {formatCurrency(Math.abs(transaction.amountCents))}
              </strong>
              <span>{formatDate(transaction.date)}</span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
