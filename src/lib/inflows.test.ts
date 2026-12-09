import { describe, expect, it } from 'vitest';
import { clientTotals, copyInflows, inflowReminders, inflowTotals, inflowsOf } from './inflows';
import { buildNotices } from './notifications';
import { reducer, createInitialData } from './store';
import { mergeData } from './sync/merge';
import type { FinanceData, Inflow } from './types';

const rates = { USD: 40, EUR: 45, date: '2026-12-01', source: 'manual' as const };
const a: Inflow = { id: 'a', month: '2026-12', client: 'Znaesh Agency', date: '2026-12-05', amount: 2000000, currency: 'UAH' };
const b: Inflow = { id: 'b', month: '2026-12', client: 'Up Dent', date: '2026-12-10', amount: 50000, currency: 'USD', fact: 1990000, paid: true, invoiced: true };
const c: Inflow = { id: 'c', month: '2026-11', client: 'znaesh agency', date: '2026-11-31'.replace('31', '30'), amount: 1000000, currency: 'UAH', fact: 1000000, paid: true };

describe('inflows', () => {
  it('sorts by date and sums plan in UAH', () => {
    const data = { inflows: [b, a, c], rates };
    expect(inflowsOf(data, '2026-12').map((x) => x.id)).toEqual(['a', 'b']);
    const t = inflowTotals(inflowsOf(data, '2026-12'), data);
    expect(t).toEqual({ plan: 2000000 + 2000000, fact: 1990000, count: 2, paid: 1, pending: 2000000 });
  });

  it('copies to next month without fact/flags, clamping the day', () => {
    const src: Inflow = { ...a, month: '2027-01', date: '2027-01-31', fact: 5, paid: true, invoiced: true };
    const [copy] = copyInflows([src], '2027-01', '2027-02', undefined, () => 'n1');
    expect(copy).toEqual({ id: 'n1', month: '2027-02', client: 'Znaesh Agency', date: '2027-02-28', amount: 2000000, currency: 'UAH' });
  });

  it('groups clients case-insensitively per year', () => {
    const rows = clientTotals({ inflows: [a, b, c], rates }, 2026);
    expect(rows[0]).toMatchObject({ client: 'Up Dent', fact: 1990000 });
    expect(rows.find((r) => r.client === 'Znaesh Agency')).toMatchObject({ plan: 3000000, fact: 1000000, count: 2 });
  });

  it('reminds to invoice on the plan date, then to await payment', () => {
    expect(inflowReminders({ inflows: [a] }, '2026-12-04')).toEqual([]);
    expect(inflowReminders({ inflows: [a] }, '2026-12-05')[0]).toMatchObject({ kind: 'invoice', overdue: 0 });
    const inv = { ...a, invoiced: true };
    expect(inflowReminders({ inflows: [inv] }, '2026-12-08')).toEqual([]);
    expect(inflowReminders({ inflows: [inv] }, '2026-12-12')[0]).toMatchObject({ kind: 'await', overdue: 7 });
    expect(inflowReminders({ inflows: [b] }, '2026-12-12')).toEqual([]);
  });

  it('shows the reminder in the bell', () => {
    const data: FinanceData = { ...createInitialData(), inflows: [a], rates };
    const n = buildNotices(data, '2026-12-05', (x) => String(x / 100));
    expect(n.find((x) => x.id === 'inflow-invoice-a')).toMatchObject({ title: 'Виставити рахунок клієнту Znaesh Agency', target: 'inflows' });
  });

  it('store actions and sync merge keep deletions', () => {
    let s: FinanceData = { ...createInitialData(), inflows: [] };
    s = reducer(s, { type: 'inflow/upsert', inflow: a });
    s = reducer(s, { type: 'inflow/upsert', inflow: c });
    s = reducer(s, { type: 'inflows/copy', from: '2026-11', to: '2026-12', ids: ['c'] });
    expect(s.inflows!.filter((x) => x.month === '2026-12')).toHaveLength(2);
    const before = s;
    s = reducer(s, { type: 'inflow/delete', id: 'a' });
    const merged = mergeData(s, before);
    expect(merged.inflows!.some((x) => x.id === 'a')).toBe(false);
    expect(merged.inflows).toHaveLength(2);
  });
});

describe('доходи місяця в бюджеті', () => {
  it('надійшло з надходжень, податки з ФОП, чистими', async () => {
    const { incomeBreakdown } = await import('./budgetIncome');
    const data: FinanceData = {
      ...createInitialData(),
      rates,
      inflows: [
        { id: 'x', month: '2026-12', client: 'A', amount: 2000000, currency: 'UAH', fact: 2000000, paid: true, source: 'ФОП' },
        { id: 'y', month: '2026-12', client: 'B', amount: 1000000, currency: 'UAH', source: 'Картка' },
      ],
    };
    const r = incomeBreakdown(data, '2026-12');
    expect(r.source).toBe('inflows');
    expect(r.income).toBe(2000000);
    expect(r.expected).toBe(1000000);
    // ЄП 5 % + ВЗ 1 % від 20 000 + ЄСВ за 2026.
    const { esvMonthly } = await import('./tax');
    expect(r.tax).toBe(100000 + 20000 + esvMonthly(2026));
    expect(r.net).toBe(2000000 - r.tax);
  });
});

describe('запаси поза балансом', () => {
  it('рахунки з excludeFromTotal не входять у загальний баланс, але рахуються як запаси', async () => {
    const { totalInUAH, reservesInUAH } = await import('./rates');
    const { totalsByCurrency } = await import('./finance');
    const accounts = [
      { id: 'card', name: 'Картка', currency: 'UAH' as const, initialBalance: 100000 },
      { id: 'c1', name: 'Готівка', group: 'Готівка', currency: 'UAH' as const, initialBalance: 50000, excludeFromTotal: true },
      { id: 'c2', name: 'Готівка', group: 'Готівка', currency: 'USD' as const, initialBalance: 10000, excludeFromTotal: true },
    ];
    expect(totalInUAH(accounts, [], rates)).toBe(100000);
    expect(totalsByCurrency(accounts, [])).toEqual({ UAH: 100000 });
    expect(reservesInUAH(accounts, [], rates)).toBe(50000 + 400000);
  });
});
