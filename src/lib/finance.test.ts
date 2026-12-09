import { describe, expect, it } from 'vitest';
import {
  accountBalance,
  budgetProgress,
  centsToInput,
  expensesByCategory,
  monthSummary,
  parseAmount,
  shiftMonth,
  totalsByCurrency,
} from './finance';
import { createInitialData, isFinanceData, reducer } from './store';
import type { FinanceData } from './types';

function sample(): FinanceData {
  const data = createInitialData();
  data.accounts = [
    { id: 'card', name: 'Картка', currency: 'UAH', initialBalance: 100_000 },
    { id: 'cash', name: 'Готівка', currency: 'UAH', initialBalance: 0 },
    { id: 'usd', name: 'Долари', currency: 'USD', initialBalance: 50_000 },
  ];
  data.transactions = [
    { id: '1', type: 'income', accountId: 'card', amount: 3_000_000, categoryId: 'cat-10', date: '2026-12-01' },
    { id: '2', type: 'expense', accountId: 'card', amount: 150_000, categoryId: 'cat-1', date: '2026-12-02' },
    { id: '3', type: 'expense', accountId: 'cash', amount: 50_000, categoryId: 'cat-1', date: '2026-12-03' },
    { id: '4', type: 'expense', accountId: 'card', amount: 80_000, categoryId: 'cat-3', date: '2026-11-30' },
    { id: '5', type: 'transfer', accountId: 'card', toAccountId: 'cash', amount: 200_000, date: '2026-12-04' },
    { id: '6', type: 'transfer', accountId: 'usd', toAccountId: 'card', amount: 10_000, toAmount: 420_000, date: '2026-12-05' },
    { id: '7', type: 'expense', accountId: 'usd', amount: 1_000, date: '2026-12-05' },
  ];
  data.budgets = [
    { categoryId: 'cat-1', limit: 180_000 },
    { categoryId: 'cat-3', limit: 100_000 },
  ];
  return data;
}

describe('parseAmount', () => {
  it('parses common formats into cents', () => {
    expect(parseAmount('12')).toBe(1200);
    expect(parseAmount('12,5')).toBe(1250);
    expect(parseAmount('1 234.56')).toBe(123456);
    expect(parseAmount('0.07')).toBe(7);
  });
  it('rejects invalid input', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('1.234')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
  });
  it('round-trips through centsToInput', () => {
    for (const c of [0, 7, 1250, 123456, 100]) expect(parseAmount(centsToInput(c))).toBe(c);
  });
});

describe('shiftMonth', () => {
  it('handles year boundaries', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-06', 0)).toBe('2026-06');
  });
});

describe('balances', () => {
  it('applies income, expenses and transfers', () => {
    const d = sample();
    const [card, cash, usd] = d.accounts;
    // 1000 + 30000 - 1500 - 800 - 2000 + 4200 = 30900 грн
    expect(accountBalance(card, d.transactions)).toBe(3_090_000);
    // 0 - 500 + 2000 = 1500 грн
    expect(accountBalance(cash, d.transactions)).toBe(150_000);
    // 500 - 100 - 10 = 390 $
    expect(accountBalance(usd, d.transactions)).toBe(39_000);
  });
  it('totals by currency and skips archived accounts', () => {
    const d = sample();
    expect(totalsByCurrency(d.accounts, d.transactions)).toEqual({ UAH: 3_240_000, USD: 39_000 });
    d.accounts[1].archived = true;
    expect(totalsByCurrency(d.accounts, d.transactions).UAH).toBe(3_090_000);
  });
});

describe('monthly reports', () => {
  it('summarises income and expense per currency, ignoring transfers', () => {
    expect(monthSummary(sample(), '2026-12')).toEqual([
      { currency: 'UAH', income: 3_000_000, expense: 200_000, net: 2_800_000 },
      { currency: 'USD', income: 0, expense: 1_000, net: -1_000 },
    ]);
  });
  it('groups expenses by category within the month', () => {
    const rows = expensesByCategory(sample(), '2026-12');
    expect(rows.map((r) => [r.categoryId, r.total])).toEqual([['cat-1', 200_000]]);
  });
  it('computes budget progress', () => {
    const [food, transport] = budgetProgress(sample(), '2026-12');
    expect(food.spent).toBe(200_000);
    expect(food.remaining).toBe(-20_000);
    expect(food.ratio).toBeCloseTo(200 / 180);
    expect(transport.spent).toBe(0);
  });
});

describe('reducer', () => {
  it('does not delete an account that has transactions', () => {
    const d = sample();
    expect(reducer(d, { type: 'account/delete', id: 'card' })).toBe(d);
  });
  it('detaches transactions and budgets when a category is deleted', () => {
    const next = reducer(sample(), { type: 'category/delete', id: 'cat-1' });
    expect(next.transactions.find((t) => t.id === '2')?.categoryId).toBeUndefined();
    expect(next.budgets.map((b) => b.categoryId)).toEqual(['cat-3']);
  });
  it('replaces a budget for the same category', () => {
    const next = reducer(sample(), { type: 'budget/set', budget: { categoryId: 'cat-1', limit: 1 } });
    expect(next.budgets.filter((b) => b.categoryId === 'cat-1')).toEqual([{ categoryId: 'cat-1', limit: 1 }]);
  });
  it('upserts transactions', () => {
    const d = sample();
    const edited = reducer(d, { type: 'transaction/upsert', transaction: { ...d.transactions[1], amount: 1 } });
    expect(edited.transactions).toHaveLength(d.transactions.length);
    expect(edited.transactions[1].amount).toBe(1);
  });
});

describe('isFinanceData', () => {
  it('validates backups', () => {
    expect(isFinanceData(createInitialData())).toBe(true);
    expect(isFinanceData({ version: 2 })).toBe(false);
    expect(isFinanceData(null)).toBe(false);
  });
});

describe('розбивка операції', () => {
  it('рахує частини в різних категоріях', async () => {
    const { expandSplits, expensesByCategory } = await import('./finance');
    const data = {
      accounts: [{ id: 'a', name: 'К', currency: 'UAH' as const, initialBalance: 0 }],
      categories: [],
      transactions: [
        { id: 't', type: 'expense' as const, accountId: 'a', amount: 1000, date: '2026-12-01', categoryId: 'food', splits: [{ categoryId: 'food', amount: 700 }, { categoryId: 'home', amount: 300 }] },
      ],
    };
    expect(expandSplits(data.transactions)).toHaveLength(2);
    expect(expensesByCategory(data, '2026-12').map((c) => [c.categoryId, c.total])).toEqual([['food', 700], ['home', 300]]);
  });
});
