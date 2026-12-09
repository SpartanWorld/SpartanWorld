import { monthOf, shiftMonth } from './finance';
import { toUAH, totalInUAH } from './rates';
import type { Cents, FinanceData } from './types';

export interface ForecastPoint {
  date: string;
  balance: Cents;
}

export interface Forecast {
  start: Cents;
  points: ForecastPoint[];
  /** Середні доходи й витрати за останні 3 повні місяці (у гривні). */
  avgIncome: Cents;
  avgExpense: Cents;
  min: ForecastPoint;
  at: (days: number) => Cents;
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysIn = (month: string) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();

/**
 * Прогноз загального балансу (у гривні) на `days` днів уперед.
 * Доходи — середні за останні 3 повні місяці. Витрати — план місяця, якщо він є, інакше середні.
 * У поточному місяці враховується вже отримане й витрачене. Суми розподіляються рівномірно по днях.
 */
export function forecast(data: FinanceData, today: string, days = 90): Forecast | null {
  const start = totalInUAH(data.accounts, data.transactions, data.rates);
  if (start === null) return null;
  const currency = new Map(data.accounts.filter((a) => !a.archived).map((a) => [a.id, a.currency]));
  const byMonth = new Map<string, { income: Cents; expense: Cents }>();
  for (const t of data.transactions) {
    if (t.type === 'transfer') continue;
    const cur = currency.get(t.accountId);
    if (!cur) continue;
    const v = toUAH(t.amount, cur, data.rates) ?? 0;
    const m = monthOf(t.date);
    const s = byMonth.get(m) ?? { income: 0, expense: 0 };
    s[t.type] += v;
    byMonth.set(m, s);
  }
  const current = monthOf(today);
  const last3 = [1, 2, 3].map((i) => byMonth.get(shiftMonth(current, -i))).filter(Boolean) as Array<{ income: Cents; expense: Cents }>;
  const avg = (k: 'income' | 'expense') => (last3.length ? Math.round(last3.reduce((s, x) => s + x[k], 0) / last3.length) : 0);
  const avgIncome = avg('income');
  const avgExpense = avg('expense');
  const planOf = (m: string) => (data.plan ?? []).filter((p) => p.month === m).reduce((s, p) => s + p.amount, 0);

  const dailyFor = new Map<string, number>();
  const daily = (m: string) => {
    if (dailyFor.has(m)) return dailyFor.get(m)!;
    const plan = planOf(m);
    let income = avgIncome;
    let expense = plan > 0 ? plan : avgExpense;
    let left = daysIn(m);
    if (m === current) {
      const done = byMonth.get(m) ?? { income: 0, expense: 0 };
      income = Math.max(0, income - done.income);
      expense = Math.max(0, expense - done.expense);
      left = daysIn(m) - Number(today.slice(8, 10)) + 1;
    }
    const v = (income - expense) / Math.max(1, left);
    dailyFor.set(m, v);
    return v;
  };

  const points: ForecastPoint[] = [{ date: today, balance: start }];
  let balance = start;
  const d = new Date(`${today}T12:00:00`);
  for (let i = 1; i <= days; i++) {
    balance += daily(monthOf(iso(d)));
    d.setDate(d.getDate() + 1);
    points.push({ date: iso(d), balance: Math.round(balance) });
  }
  const min = points.reduce((a, b) => (b.balance < a.balance ? b : a));
  return { start, points, avgIncome, avgExpense, min, at: (n) => points[Math.min(n, points.length - 1)].balance };
}
