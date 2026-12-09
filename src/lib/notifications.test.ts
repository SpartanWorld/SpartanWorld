import { describe, expect, it } from 'vitest';
import { createDemoData } from './demo';
import { buildNotices, compareWithPrevious } from './notifications';
import { createInitialData, reducer } from './store';
import type { FinanceData } from './types';

const fmt = (c: number) => String(c / 100);

function sample(): FinanceData {
  const d = createInitialData();
  d.transactions = [
    { id: '1', type: 'expense', accountId: 'card', amount: 110_000, categoryId: 'cat-1', date: '2026-12-02' },
    { id: '2', type: 'expense', accountId: 'card', amount: 92_000, categoryId: 'cat-3', date: '2026-12-03' },
    { id: '3', type: 'expense', accountId: 'card', amount: 50_000, categoryId: 'cat-1', date: '2026-11-10' },
    { id: '4', type: 'expense', accountId: 'card', amount: 30_000, categoryId: 'cat-2', date: '2026-11-11' },
  ];
  d.budgets = [
    { categoryId: 'cat-1', limit: 100_000 },
    { categoryId: 'cat-3', limit: 100_000 },
    { categoryId: 'cat-2', limit: 100_000 },
  ];
  return d;
}

describe('buildNotices', () => {
  it('reports over-budget first, then near-limit budgets', () => {
    const n = buildNotices(sample(), '2026-12-09', fmt);
    expect(n.map((x) => [x.id, x.tone])).toEqual([
      ['over-cat-1', 'danger'],
      ['warn-cat-3', 'warn'],
    ]);
  });

  it('lists recurring payments due within 3 days', () => {
    const d = sample();
    d.budgets = [];
    d.recurring = [
      { id: 'a', type: 'expense', accountId: 'card', amount: 39_900, note: 'Netflix', day: 10, startMonth: '2026-12' },
      { id: 'b', type: 'expense', accountId: 'card', amount: 1, note: 'Далеко', day: 25, startMonth: '2026-12' },
    ];
    const n = buildNotices(d, '2026-12-09', fmt);
    expect(n.map((x) => x.title)).toEqual(['Netflix: завтра']);
  });

  it('warns about overdue goals', () => {
    const d = sample();
    d.budgets = [];
    d.goals = [{ id: 'g', name: 'Ноутбук', target: 100, saved: 10, deadline: '2026-11', color: '#000' }];
    expect(buildNotices(d, '2026-12-09', fmt).map((x) => x.id)).toEqual(['goal-late-g']);
  });
});

describe('compareWithPrevious', () => {
  it('compares category spending with the previous month', () => {
    const r = compareWithPrevious(sample(), '2026-12');
    expect(r.prevMonth).toBe('2026-11');
    expect(r.current).toBe(202_000);
    expect(r.previous).toBe(80_000);
    expect(r.changes.map((c) => [c.name, c.diff])).toEqual([
      ['Транспорт', 92_000],
      ['Продукти', 60_000],
      ['Кафе та ресторани', -30_000],
    ]);
  });
});

describe('compareWithPrevious for the current month', () => {
  it('uses the same days of the previous month', () => {
    const d = sample();
    d.transactions.push({ id: '5', type: 'expense', accountId: 'card', amount: 1, categoryId: 'cat-1', date: '2026-11-03' });
    const r = compareWithPrevious(d, '2026-12', '2026-12-05');
    expect(r.uptoDay).toBe(5);
    expect(r.previous).toBe(1); // 10 і 11 листопада не враховуються
    expect(r.current).toBe(202_000);
  });
});

describe('onboarding and demo', () => {
  it('stores starting balances and marks onboarding done', () => {
    const d = reducer(createInitialData(), { type: 'onboarding/finish', balances: { card: 500_000 } });
    expect(d.onboarded).toBe(true);
    expect(d.accounts.find((a) => a.id === 'card')?.initialBalance).toBe(500_000);
    expect(d.accounts.find((a) => a.id === 'cash')?.initialBalance).toBe(0);
  });

  it('builds demo data without future-dated transactions', () => {
    const d = createDemoData('2026-12-09');
    expect(d.onboarded).toBe(true);
    expect(d.transactions.length).toBeGreaterThan(50);
    expect(d.transactions.every((t) => t.date <= '2026-12-09')).toBe(true);
    expect(new Set(d.transactions.map((t) => t.id)).size).toBe(d.transactions.length);
  });
});
