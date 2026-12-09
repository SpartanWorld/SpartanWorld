import { describe, expect, it } from 'vitest';
import { debtStates, debtTotals } from './debts';
import { createInitialData, reducer } from './store';

describe('борги і позики', () => {
  it('залишок, прострочка, суми і видалення', () => {
    let d = createInitialData();
    d.rates = { USD: 40, EUR: 45, date: '2026-12-01', source: 'manual' };
    d = reducer(d, { type: 'debt/upsert', debt: { id: 'a', direction: 'lent', person: 'Сашко', currency: 'UAH', amount: 5000_00, date: '2026-10-01', due: '2026-12-01' } });
    d = reducer(d, { type: 'debt/upsert', debt: { id: 'b', direction: 'borrowed', person: 'Мама', currency: 'USD', amount: 300_00, date: '2026-11-01' } });
    d = reducer(d, { type: 'debt/upsert', debt: { id: 'c', direction: 'lent', person: 'Оля', currency: 'UAH', amount: 1000_00, date: '2026-11-01' } });
    d = reducer(d, { type: 'debtPayment/upsert', payment: { id: 'p1', debtId: 'a', date: '2026-11-01', amount: 2000_00 } });
    d = reducer(d, { type: 'debtPayment/upsert', payment: { id: 'p2', debtId: 'c', date: '2026-11-05', amount: 1000_00 } });
    const s = debtStates(d, '2026-12-09');
    expect(s.map((x) => [x.debt.id, x.remaining, x.overdue, x.done])).toEqual([
      ['a', 3000_00, true, false],
      ['b', 300_00, false, false],
      ['c', 0, false, true],
    ]);
    expect(debtTotals(d, '2026-12-09')).toEqual({ lent: 3000_00, borrowed: 12_000_00 });
    d = reducer(d, { type: 'debt/delete', id: 'a' });
    expect(d.debtPayments?.map((p) => p.id)).toEqual(['p2']);
  });
});
