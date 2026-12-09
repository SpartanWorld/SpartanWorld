import { monthOf, shiftMonth } from './finance';
import type { Cents, FinanceData, Recurring, Transaction } from './types';

function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** Дата платежу в конкретному місяці (31 число в лютому -> 28/29). */
export function dueDate(r: Pick<Recurring, 'day'>, month: string): string {
  const d = Math.min(Math.max(1, r.day), daysInMonth(month));
  return `${month}-${String(d).padStart(2, '0')}`;
}

/** Наступна дата платежу, яку ще не створено. */
export function nextDueDate(r: Recurring): string {
  const month = r.lastApplied ? shiftMonth(r.lastApplied, 1) : r.startMonth;
  return dueDate(r, month);
}

/**
 * Створює операції для всіх регулярних платежів, дата яких уже настала (до `today` включно)
 * і які ще не були створені. Повертає нові операції та оновлені записи.
 */
export function applyRecurring(
  list: Recurring[],
  today: string,
): { transactions: Transaction[]; recurring: Recurring[] } {
  const transactions: Transaction[] = [];
  const recurring = list.map((r) => {
    if (r.paused) return r;
    let month = r.lastApplied ? shiftMonth(r.lastApplied, 1) : r.startMonth;
    let lastApplied = r.lastApplied;
    // Обмеження на випадок дуже старої дати початку.
    for (let i = 0; i < 120 && month <= monthOf(today); i++) {
      const date = dueDate(r, month);
      if (date > today) break;
      const tx: Transaction = {
        // Детермінований id: якщо два пристрої створять той самий платіж офлайн, синхронізація не задвоїть його.
        id: `rec-${r.id}-${month}`,
        type: r.type,
        accountId: r.accountId,
        amount: r.amount,
        date,
        recurringId: r.id,
      };
      if (r.categoryId) tx.categoryId = r.categoryId;
      if (r.note) tx.note = r.note;
      transactions.push(tx);
      lastApplied = month;
      month = shiftMonth(month, 1);
    }
    return lastApplied === r.lastApplied ? r : { ...r, lastApplied };
  });
  return { transactions, recurring };
}

/** Сума активних регулярних платежів на місяць: [доходи, витрати] у гривні (UAH-рахунки). */
export function recurringMonthlyTotals(data: Pick<FinanceData, 'recurring' | 'accounts'>): {
  income: Cents;
  expense: Cents;
} {
  const uah = new Set(data.accounts.filter((a) => a.currency === 'UAH').map((a) => a.id));
  let income = 0;
  let expense = 0;
  for (const r of data.recurring ?? []) {
    if (r.paused || !uah.has(r.accountId)) continue;
    if (r.type === 'income') income += r.amount;
    else expense += r.amount;
  }
  return { income, expense };
}

/** Найближчі ще не створені платежі, відсортовані за датою. */
export function upcoming(data: Pick<FinanceData, 'recurring'>, limit = 5): Array<{ r: Recurring; date: string }> {
  return (data.recurring ?? [])
    .filter((r) => !r.paused)
    .map((r) => ({ r, date: nextDueDate(r) }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit);
}
