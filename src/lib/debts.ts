import { toUAH } from './rates';
import type { Cents, Debt, DebtPayment, FinanceData } from './types';

export interface DebtState {
  debt: Debt;
  payments: DebtPayment[];
  paid: Cents;
  remaining: Cents;
  overdue: boolean;
  /** Повністю повернено (або закрито вручну). */
  done: boolean;
}

export function debtStates(data: FinanceData, today: string): DebtState[] {
  const pays = data.debtPayments ?? [];
  return (data.debts ?? [])
    .map((debt) => {
      const payments = pays.filter((p) => p.debtId === debt.id).sort((a, b) => b.date.localeCompare(a.date));
      const paid = payments.reduce((s, p) => s + p.amount, 0);
      const remaining = Math.max(0, debt.amount - paid);
      const done = !!debt.closed || remaining === 0;
      return { debt, payments, paid, remaining, done, overdue: !done && !!debt.due && debt.due < today };
    })
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.debt.due ?? '9999').localeCompare(b.debt.due ?? '9999') || b.debt.date.localeCompare(a.debt.date));
}

/** Скільки мені винні і скільки винен я (активні борги, у гривні). */
export function debtTotals(data: FinanceData, today: string): { lent: Cents; borrowed: Cents } {
  const totals = { lent: 0, borrowed: 0 };
  for (const s of debtStates(data, today)) {
    if (s.done) continue;
    totals[s.debt.direction] += toUAH(s.remaining, s.debt.currency, data.rates) ?? 0;
  }
  return totals;
}
