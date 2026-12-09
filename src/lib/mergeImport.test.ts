import { describe, expect, it } from 'vitest';
import { createInitialData, reducer } from './store';
import type { MergeFile } from './mergeImport';

const file: MergeFile = {
  kind: 'dh-merge',
  source: 'test',
  accounts: [{ id: 'xl', name: 'Таблиця', currency: 'UAH', initialBalance: 0, archived: true }],
  categories: [
    { id: 'x1', name: 'продукти', kind: 'expense', color: '#000' },
    { id: 'x2', name: 'Податки', kind: 'expense', color: '#111' },
  ],
  transactions: [
    { id: 't1', type: 'expense', accountId: 'xl', amount: 100, categoryId: 'x1', date: '2026-05-01' },
    { id: 't2', type: 'expense', accountId: 'xl', amount: 200, categoryId: 'x2', date: '2026-05-02' },
  ],
  budgets: [
    { categoryId: 'x1', limit: 5000 },
    { categoryId: 'x2', limit: 7000 },
  ],
};

describe('merge import', () => {
  it('adds data, maps categories by name and is idempotent', () => {
    let data = createInitialData();
    data = reducer(data, { type: 'budget/set', budget: { categoryId: 'cat-1', limit: 1 } });
    const merged = reducer(data, { type: 'data/merge', file });
    expect(merged.transactions.find((t) => t.id === 't1')?.categoryId).toBe('cat-1');
    const taxes = merged.categories.find((c) => c.name === 'Податки')!;
    expect(merged.transactions.find((t) => t.id === 't2')?.categoryId).toBe(taxes.id);
    expect(merged.budgets.find((b) => b.categoryId === 'cat-1')?.limit).toBe(1);
    expect(merged.budgets.find((b) => b.categoryId === taxes.id)?.limit).toBe(7000);
    expect(merged.onboarded).toBe(true);
    const again = reducer(merged, { type: 'data/merge', file });
    expect(again.transactions).toHaveLength(2);
    expect(again.categories).toHaveLength(merged.categories.length);
  });

  it('does not bring back deleted operations', () => {
    let data = reducer(createInitialData(), { type: 'data/merge', file });
    data = reducer(data, { type: 'transaction/delete', id: 't1' });
    data = reducer(data, { type: 'data/merge', file });
    expect(data.transactions.map((t) => t.id)).toEqual(['t2']);
  });
});
