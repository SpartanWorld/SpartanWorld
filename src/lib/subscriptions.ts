import { toUAH } from './rates';
import type { Cents, FinanceData } from './types';

export interface Subscription {
  key: string;
  name: string;
  /** Типова сума списання (медіана), у валюті рахунку. */
  amount: Cents;
  currency: string;
  /** Сума в гривні на рік. */
  yearlyUAH: Cents;
  period: 'month' | 'year';
  count: number;
  last: string;
  next: string;
  categoryId?: string;
}

const DAY = 86_400_000;

/** «Netflix.com 1234» → «netflix.com»: прибираємо номери, щоб списання групувались. */
export function subKey(note: string): string {
  return note
    .split(' · ')[0]
    .toLowerCase()
    .replace(/[*#]?\d[\d\s*#-]*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

function addDays(iso: string, days: number) {
  const d = new Date(Date.parse(`${iso}T12:00:00`) + days * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Шукає регулярні списання: той самий отримувач, схожа сума (±15 %), інтервал ~місяць (25–35 днів) або ~рік,
 * щонайменше 3 списання (для річних — 2), останнє — не давніше за 1,5 періоду.
 */
export function findSubscriptions(data: FinanceData, today: string): Subscription[] {
  const accounts = new Map(data.accounts.filter((a) => !a.archived).map((a) => [a.id, a]));
  const groups = new Map<string, Array<{ date: string; amount: Cents; note: string; categoryId?: string; currency: string }>>();
  for (const t of data.transactions) {
    if (t.type !== 'expense' || !t.note) continue;
    const acc = accounts.get(t.accountId);
    if (!acc) continue;
    const key = subKey(t.note);
    if (key.length < 3) continue;
    const list = groups.get(key) ?? [];
    list.push({ date: t.date, amount: t.amount, note: t.note.split(' · ')[0], categoryId: t.categoryId, currency: acc.currency });
    groups.set(key, list);
  }
  const result: Subscription[] = [];
  for (const [key, all] of groups) {
    if (all.length < 2) continue;
    all.sort((a, b) => a.date.localeCompare(b.date));
    const med = median(all.map((x) => x.amount));
    // Лише списання зі схожою сумою; не більше одного на 20 днів (інакше це звичайні покупки).
    const similar = all.filter((x) => Math.abs(x.amount - med) <= med * 0.15);
    const gaps = similar.slice(1).map((x, i) => (Date.parse(x.date) - Date.parse(similar[i].date)) / DAY);
    if (gaps.length === 0) continue;
    const g = median(gaps);
    const period = g >= 25 && g <= 35 ? 'month' : g >= 350 && g <= 380 ? 'year' : null;
    if (!period) continue;
    if (period === 'month' && (similar.length < 3 || gaps.some((x) => x < 20))) continue;
    // Звичайні покупки в одному магазині теж бувають раз на місяць: вимагаємо, щоб схожі суми були більшістю.
    if (similar.length < all.length * 0.7) continue;
    const last = similar[similar.length - 1];
    const days = (Date.parse(today) - Date.parse(last.date)) / DAY;
    if (days > (period === 'month' ? 45 : 400)) continue;
    const amount = median(similar.map((x) => x.amount));
    const uah = toUAH(amount, last.currency as 'UAH' | 'USD' | 'EUR', data.rates) ?? 0;
    result.push({
      key,
      name: last.note,
      amount,
      currency: last.currency,
      yearlyUAH: period === 'month' ? uah * 12 : uah,
      period,
      count: similar.length,
      last: last.date,
      next: addDays(last.date, period === 'month' ? Math.round(g) : 365),
      categoryId: last.categoryId,
    });
  }
  return result.sort((a, b) => b.yearlyUAH - a.yearlyUAH);
}
