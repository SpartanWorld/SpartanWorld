import { describe, expect, it } from 'vitest';
import { goalProgress, monthsBetween } from './goals';
import { applyRecurring, dueDate, nextDueDate, recurringMonthlyTotals, upcoming } from './recurring';
import { createInitialData, reducer } from './store';
import type { Goal, Recurring } from './types';

let n = 0;
const makeId = () => `r${++n}`;

const rent: Recurring = {
  id: 'rent',
  type: 'expense',
  accountId: 'card',
  categoryId: 'cat-4',
  amount: 1_200_000,
  note: 'Оренда',
  day: 31,
  startMonth: '2026-10',
};

describe('recurring', () => {
  it('clamps the day to the end of short months', () => {
    expect(dueDate(rent, '2026-11')).toBe('2026-11-30');
    expect(dueDate(rent, '2027-02')).toBe('2027-02-28');
    expect(dueDate({ day: 5 }, '2026-12')).toBe('2026-12-05');
  });

  it('back-fills every due month up to today, but not future dates', () => {
    const { transactions, recurring } = applyRecurring([rent], '2026-12-08', makeId);
    expect(transactions.map((t) => t.date)).toEqual(['2026-10-31', '2026-11-30']);
    expect(transactions[0]).toMatchObject({ type: 'expense', amount: 1_200_000, categoryId: 'cat-4', note: 'Оренда', recurringId: 'rent' });
    expect(recurring[0].lastApplied).toBe('2026-11');
    expect(nextDueDate(recurring[0])).toBe('2026-12-31');
  });

  it('is idempotent and skips paused items', () => {
    const first = applyRecurring([rent], '2026-12-08', makeId);
    const second = applyRecurring(first.recurring, '2026-12-08', makeId);
    expect(second.transactions).toHaveLength(0);
    expect(second.recurring[0]).toBe(first.recurring[0]);
    expect(applyRecurring([{ ...rent, paused: true }], '2027-06-01', makeId).transactions).toHaveLength(0);
  });

  it('creates the payment on its due day', () => {
    const netflix: Recurring = { ...rent, id: 'nf', day: 8, startMonth: '2026-12', amount: 39_900 };
    expect(applyRecurring([netflix], '2026-12-07', makeId).transactions).toHaveLength(0);
    expect(applyRecurring([netflix], '2026-12-08', makeId).transactions).toHaveLength(1);
  });

  it('applies through the reducer and only once', () => {
    let data = createInitialData();
    data = reducer(data, { type: 'recurring/upsert', recurring: rent });
    data = reducer(data, { type: 'recurring/apply', today: '2026-12-08' });
    expect(data.transactions).toHaveLength(2);
    const again = reducer(data, { type: 'recurring/apply', today: '2026-12-08' });
    expect(again).toBe(data);
  });

  it('summarises monthly totals and upcoming payments', () => {
    const data = createInitialData();
    data.recurring = [
      rent,
      { ...rent, id: 'salary', type: 'income', amount: 4_000_000, day: 1, note: 'Зарплата' },
      { ...rent, id: 'gym', amount: 90_000, day: 15, paused: true, note: 'Спортзал' },
    ];
    expect(recurringMonthlyTotals(data)).toEqual({ income: 4_000_000, expense: 1_200_000 });
    expect(upcoming(data).map((u) => [u.r.id, u.date])).toEqual([
      ['salary', '2026-10-01'],
      ['rent', '2026-10-31'],
    ]);
  });
});

describe('goals', () => {
  const trip: Goal = { id: 'g', name: 'Відпустка', target: 6_000_000, saved: 1_500_000, deadline: '2027-05', color: '#000' };

  it('counts months between', () => {
    expect(monthsBetween('2026-12', '2027-05')).toBe(5);
    expect(monthsBetween('2026-12', '2026-12')).toBe(0);
  });

  it('computes how much to save per month', () => {
    // грудень..травень = 6 місяців, лишилось 45 000 ₴ -> 7 500 ₴/міс
    expect(goalProgress(trip, '2026-12-08')).toEqual({
      ratio: 0.25,
      remaining: 4_500_000,
      monthsLeft: 6,
      perMonth: 750_000,
      done: false,
    });
  });

  it('handles overdue, no deadline and completed goals', () => {
    expect(goalProgress(trip, '2027-09-01').perMonth).toBe(4_500_000);
    expect(goalProgress({ ...trip, deadline: undefined }, '2026-12-08').perMonth).toBeNull();
    expect(goalProgress({ ...trip, saved: 7_000_000 }, '2026-12-08')).toMatchObject({ done: true, remaining: 0 });
  });

  it('never lets savings go negative', () => {
    let data = reducer(createInitialData(), { type: 'goal/upsert', goal: trip });
    data = reducer(data, { type: 'goal/contribute', id: 'g', amount: -9_999_999 });
    expect(data.goals![0].saved).toBe(0);
    data = reducer(data, { type: 'goal/contribute', id: 'g', amount: 250_000 });
    expect(data.goals![0].saved).toBe(250_000);
  });
});
