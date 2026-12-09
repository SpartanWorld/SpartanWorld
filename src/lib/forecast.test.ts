import { describe, expect, it } from 'vitest';
import { forecast } from './forecast';
import { createInitialData } from './store';

function data() {
  const d = createInitialData();
  d.accounts = [{ id: 'a', name: 'Картка', currency: 'UAH', initialBalance: 10_000_00 }];
  d.transactions = ['2026-09', '2026-10', '2026-11'].flatMap((m) => [
    { id: `i${m}`, type: 'income' as const, accountId: 'a', amount: 60_000_00, date: `${m}-05` },
    { id: `e${m}`, type: 'expense' as const, accountId: 'a', amount: 30_000_00, date: `${m}-10` },
  ]);
  return d;
}

describe('прогноз балансу', () => {
  it('рахує за середніми доходами і витратами', () => {
    const f = forecast(data(), '2026-12-01', 90)!;
    expect(f.start).toBe(100_000_00);
    expect(f.avgIncome).toBe(60_000_00);
    expect(f.avgExpense).toBe(30_000_00);
    // Грудень цілком (31 день): +30 000.
    expect(f.at(31)).toBeCloseTo(130_000_00, -2);
  });

  it('використовує план місяця замість середніх витрат', () => {
    const d = data();
    d.plan = [{ id: 'p', month: '2026-12', categoryId: 'x', amount: 70_000_00 }];
    const f = forecast(d, '2026-12-01', 31)!;
    expect(f.at(31)).toBeCloseTo(90_000_00, -2);
    expect(f.min.balance).toBeLessThanOrEqual(f.start);
  });
});
