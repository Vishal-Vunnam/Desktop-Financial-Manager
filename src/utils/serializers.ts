import type { AccountType } from '@prisma/client';

import type { AccountDto, TransactionDto } from '../types/api';

type SerializedAccountInput = {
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
  plaidItem: {
    id: string;
    institutionName: string;
    status: string;
    lastSyncedAt: Date | null;
  };
};

type SerializedTransactionInput = {
  id: string;
  amountCents: number;
  currency: string;
  date: Date;
  name: string;
  merchantName: string | null;
  category: string[];
  personalCategory: string | null;
  pending: boolean;
  notes: string | null;
  isSubscription: boolean;
  account: {
    id: string;
    name: string;
    type: AccountType;
    plaidItem: {
      institutionName: string;
    };
  };
};

export function serializeAccount(account: SerializedAccountInput): AccountDto {
  return {
    id: account.id,
    name: account.name,
    officialName: account.officialName,
    type: account.type,
    subtype: account.subtype,
    currency: account.currency,
    currentBalanceCents: account.currentBalanceCents,
    availableBalanceCents: account.availableBalanceCents,
    limitCents: account.limitCents,
    isoCurrencyCode: account.isoCurrencyCode,
    lastUpdatedAt: account.lastUpdatedAt,
    institution: {
      itemId: account.plaidItem.id,
      name: account.plaidItem.institutionName,
      status: account.plaidItem.status,
      lastSyncedAt: account.plaidItem.lastSyncedAt,
    },
  };
}

export function serializeTransaction(
  transaction: SerializedTransactionInput,
): TransactionDto {
  return {
    id: transaction.id,
    amountCents: transaction.amountCents,
    currency: transaction.currency,
    date: transaction.date,
    displayName: transaction.merchantName ?? transaction.name,
    merchantName: transaction.merchantName,
    primaryCategory: transaction.personalCategory ?? transaction.category[0] ?? null,
    category: transaction.category,
    personalCategory: transaction.personalCategory,
    pending: transaction.pending,
    notes: transaction.notes,
    isSubscription: transaction.isSubscription,
    account: {
      id: transaction.account.id,
      name: transaction.account.name,
      type: transaction.account.type,
      institutionName: transaction.account.plaidItem.institutionName,
    },
  };
}
