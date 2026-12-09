import { describe, expect, it } from 'vitest';
import { copyPlan, copyPlanFrom, defaultCopySource, planMonths, planTable } from './plan';
import { createInitialData, reducer } from './store';

describe('plan table', () => {
  it('groups items, computes facts and done status', () => {
    let d = createInitialData();
    d = reducer(d, { type: 'category/upsert', category: { id: 'tax', name: 'Податки', kind: 'expense', color: '#000' } });
    d = reducer(d, {
      type: 'plan/upsert',
      items: [
        { id: 'p1', month: '2026-12', categoryId: 'tax', name: 'ЄП', amount: 500_000, done: true },
        { id: 'p2', month: '2026-12', categoryId: 'tax', name: 'ЄСВ', amount: 100_000 },
        { id: 'p3', month: '2026-11', categoryId: 'tax', name: 'ЄП', amount: 1 },
      ],
    });
    d = reducer(d, { type: 'budget/set', budget: { categoryId: 'cat-1', limit: 800_000 } });
    d = reducer(d, { type: 'transaction/upsert', transaction: { id: 't1', type: 'expense', accountId: 'card', amount: 510_000, categoryId: 'tax', note: 'ЄП за грудень', date: '2026-12-05' } });
    d = reducer(d, { type: 'transaction/upsert', transaction: { id: 't2', type: 'expense', accountId: 'card', amount: 3000, categoryId: 'cat-6', date: '2026-12-06' } });
    const t = planTable(d, '2026-12');
    expect(t.rows.map((r) => r.categoryId)).toEqual(['tax', 'cat-1', 'cat-6']);
    const tax = t.rows[0];
    expect(tax).toMatchObject({ plan: 600_000, fact: 510_000, done: false });
    expect(tax.items.map((i) => i.fact)).toEqual([510_000, 0]);
    expect(t.rows[1]).toMatchObject({ fromBudget: true, plan: 800_000 });
    expect(t.rows[2]).toMatchObject({ plan: 0, fact: 3000 });
    expect([t.doneCount, t.itemCount]).toEqual([1, 2]);
    const copied = copyPlan(d, '2027-01', () => 'n');
    expect(copied).toHaveLength(2);
    expect(copied.every((c) => !c.done && c.month === '2027-01')).toBe(true);
  });

  it('deleting a plan row keeps it deleted after merge import', () => {
    let d = reducer(createInitialData(), { type: 'plan/upsert', items: [{ id: 'x', month: '2026-12', categoryId: 'cat-1', amount: 1 }] });
    d = reducer(d, { type: 'plan/delete', id: 'x' });
    d = reducer(d, { type: 'data/merge', file: { kind: 'dh-merge', plan: [{ id: 'x', month: '2026-12', categoryId: 'cat-1', amount: 1 }] } });
    expect(d.plan).toEqual([]);
  });
});

describe('копіювання плану з будь-якого місяця', () => {
  it('копіює грудень у січень наступного року без позначок і без дублів', () => {
    const data = createInitialData();
    data.plan = [
      { id: 'a', month: '2026-12', categoryId: 'c1', name: 'ЄП', amount: 100, done: true },
      { id: 'b', month: '2026-12', categoryId: 'c1', name: 'ЄСВ', amount: 200, done: true },
      { id: 'c', month: '2027-01', categoryId: 'c1', name: 'єп', amount: 150 },
    ];
    let n = 0;
    expect(planMonths(data)).toEqual(['2027-01', '2026-12']);
    expect(defaultCopySource(data, '2027-01')).toBe('2026-12');
    expect(defaultCopySource(data, '2027-03')).toBe('2027-01');
    const items = copyPlanFrom(data, '2026-12', '2027-01', () => `n${++n}`);
    expect(items).toEqual([{ id: 'n1', month: '2027-01', categoryId: 'c1', name: 'ЄСВ', amount: 200, done: false }]);
  });
});
