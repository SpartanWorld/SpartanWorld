import type { FinanceData, Transaction } from './types';

const TYPE_LABEL = { income: 'Дохід', expense: 'Витрата', transfer: 'Переказ' } as const;

function cell(value: string): string {
  return /[;"\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Сума для Excel з українською локаллю: кома як десятковий роздільник, без пробілів. */
function amount(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

/**
 * CSV для Excel/Google Таблиць: роздільник «;», BOM для коректної кирилиці.
 * Витрати зі знаком мінус, перекази — сума списання.
 */
export function transactionsToCsv(data: Pick<FinanceData, 'accounts' | 'categories'>, list: Transaction[]): string {
  const account = new Map(data.accounts.map((a) => [a.id, a]));
  const category = new Map(data.categories.map((c) => [c.id, c.name]));
  const rows = [['Дата', 'Тип', 'Рахунок', 'Категорія', 'Сума', 'Валюта', 'Нотатка']];
  for (const t of list) {
    const acc = account.get(t.accountId);
    const cat =
      t.type === 'transfer' ? `→ ${account.get(t.toAccountId ?? '')?.name ?? '?'}` : (t.categoryId && category.get(t.categoryId)) || '';
    rows.push([
      t.date,
      TYPE_LABEL[t.type],
      acc?.name ?? '',
      cat,
      amount(t.type === 'income' ? t.amount : -t.amount),
      acc?.currency ?? 'UAH',
      t.note ?? '',
    ]);
  }
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

export interface TxFilter {
  type: '' | Transaction['type'];
  accountId: string;
  /** '' = усі, 'none' = без категорії */
  categoryId: string;
  /** '' = усі */
  tag?: string;
}

export const EMPTY_FILTER: TxFilter = { type: '', accountId: '', categoryId: '', tag: '' };

export function matchesFilter(t: Transaction, f: TxFilter): boolean {
  if (f.type && t.type !== f.type) return false;
  if (f.accountId && t.accountId !== f.accountId && t.toAccountId !== f.accountId) return false;
  if (f.tag && !t.tags?.includes(f.tag)) return false;
  if (f.categoryId === 'none') return t.type !== 'transfer' && !t.categoryId;
  if (f.categoryId && t.categoryId !== f.categoryId) return false;
  return true;
}
