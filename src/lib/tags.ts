import { inPeriod, type Period } from './finance';
import { toUAH } from './rates';
import type { Cents, FinanceData } from './types';

/** «#Відпустка, ремонт  #ремонт» → ['відпустка', 'ремонт'] */
export function parseTags(input: string): string[] {
  const out: string[] = [];
  for (const raw of input.split(/[,;#\n]+/)) {
    const tag = raw.trim().replace(/\s+/g, ' ').toLowerCase();
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

/** Усі теги, від найчастішого. */
export function allTags(data: FinanceData): string[] {
  const counts = new Map<string, number>();
  for (const t of data.transactions) for (const tag of t.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}

export interface TagTotal {
  tag: string;
  expense: Cents;
  income: Cents;
  count: number;
}

/** Суми за тегами за період (у гривні). */
export function tagTotals(data: FinanceData, period: Period): TagTotal[] {
  const currency = new Map(data.accounts.map((a) => [a.id, a.currency]));
  const map = new Map<string, TagTotal>();
  for (const t of data.transactions) {
    if (!t.tags?.length || t.type === 'transfer' || !inPeriod(t.date, period)) continue;
    const v = toUAH(t.amount, currency.get(t.accountId) ?? 'UAH', data.rates);
    if (v === null) continue;
    for (const tag of t.tags) {
      const x = map.get(tag) ?? { tag, expense: 0, income: 0, count: 0 };
      x[t.type] += v;
      x.count++;
      map.set(tag, x);
    }
  }
  return [...map.values()].sort((a, b) => b.expense + b.income - (a.expense + a.income));
}
