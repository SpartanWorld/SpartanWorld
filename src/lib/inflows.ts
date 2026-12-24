import { newId } from './finance';
import { planTransit, received, receivedOwn } from './inflowSplit';
import { toUAH } from './rates';
import type { Cents, FinanceData, Inflow } from './types';

export function inflowsOf(data: Pick<FinanceData, 'inflows'>, month: string): Inflow[] {
  return (data.inflows ?? [])
    .filter((x) => x.month === month)
    .sort((a, b) => (a.order ?? Infinity) === (b.order ?? Infinity) ? byDate(a, b) : (a.order ?? Infinity) - (b.order ?? Infinity));
}

function byDate(a: Inflow, b: Inflow): number {
  return (a.date ?? `${a.month}-99`).localeCompare(b.date ?? `${b.month}-99`) || a.client.localeCompare(b.client);
}

/** План у гривнях (за курсом); null — немає курсу. */
export function planUAH(x: Inflow, data: Pick<FinanceData, 'rates'>): Cents | null {
  return toUAH(x.amount, x.currency, data.rates);
}

/** Моя частина плану в гривнях (без рекламного бюджету клієнта). */
export function ownPlanUAH(x: Inflow, data: Pick<FinanceData, 'rates'>): Cents | null {
  return toUAH(x.amount - planTransit(x), x.currency, data.rates);
}

export interface InflowTotals {
  /** Суми разом із рекламним бюджетом клієнтів. */
  plan: Cents;
  /** Отримано: лише оплачені. */
  fact: Cents;
  count: number;
  paid: number;
  /** Ще очікується (план неоплачених). */
  pending: Cents;
  /** Ті самі суми без рекламного бюджету клієнтів. */
  ownPlan: Cents;
  ownFact: Cents;
  ownPending: Cents;
}

export function inflowTotals(items: Inflow[], data: Pick<FinanceData, 'rates'>): InflowTotals {
  const t: InflowTotals = { plan: 0, fact: 0, count: items.length, paid: 0, pending: 0, ownPlan: 0, ownFact: 0, ownPending: 0 };
  for (const x of items) {
    const p = planUAH(x, data) ?? 0;
    const own = ownPlanUAH(x, data) ?? 0;
    t.plan += p;
    t.ownPlan += own;
    t.fact += received(x);
    t.ownFact += receivedOwn(x);
    if (x.paid) t.paid += 1;
    else {
      t.pending += p;
      t.ownPending += own;
    }
  }
  return t;
}

function shiftDate(date: string, to: string): string {
  const [y, m] = to.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const day = Math.min(Number(date.slice(8, 10)), last);
  return `${to}-${String(day).padStart(2, '0')}`;
}

/** Копія вибраних надходжень місяця `from` у місяць `to`: та сама дата дня, без факту й позначок. */
export function copyInflows(all: Inflow[], from: string, to: string, ids?: string[], makeId: () => string = newId): Inflow[] {
  const pick = ids ? new Set(ids) : null;
  return all
    .filter((x) => x.month === from && (!pick || pick.has(x.id)))
    .map((x) => {
      const { fact: _f, paid: _p, invoiced: _i, ...rest } = x;
      return { ...rest, id: makeId(), month: to, date: x.date ? shiftDate(x.date, to) : undefined };
    });
}

export interface ClientTotal {
  client: string;
  plan: Cents;
  fact: Cents;
  count: number;
}

/** Підсумки по клієнтах за рік — лише з ручних надходжень, без рекламних бюджетів. */
export function clientTotals(data: Pick<FinanceData, 'inflows' | 'rates'>, year: number): ClientTotal[] {
  const map = new Map<string, ClientTotal>();
  for (const x of data.inflows ?? []) {
    if (!x.month.startsWith(`${year}-`)) continue;
    const key = x.client.trim().toLowerCase();
    const row = map.get(key) ?? { client: x.client.trim(), plan: 0, fact: 0, count: 0 };
    row.plan += ownPlanUAH(x, data) ?? 0;
    row.fact += receivedOwn(x);
    row.count += 1;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.fact - a.fact || b.plan - a.plan);
}

/** Унікальні назви клієнтів (для підказок у полі). */
export function clientNames(data: Pick<FinanceData, 'inflows'>): string[] {
  const seen = new Map<string, string>();
  for (const x of data.inflows ?? []) {
    const k = x.client.trim().toLowerCase();
    if (k && !seen.has(k)) seen.set(k, x.client.trim());
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'uk'));
}

function days(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export interface InflowReminder {
  inflow: Inflow;
  kind: 'invoice' | 'await';
  /** Скільки днів минуло від дати плану (0 — сьогодні). */
  overdue: number;
}

/**
 * Нагадування: у день плану (і після, до 45 днів) — виставити рахунок, якщо ще не виставлено;
 * якщо виставлено, але через 7+ днів не оплачено — нагадати про оплату.
 */
export function inflowReminders(data: Pick<FinanceData, 'inflows'>, today: string): InflowReminder[] {
  const out: InflowReminder[] = [];
  for (const x of data.inflows ?? []) {
    if (x.paid || !x.date) continue;
    const d = days(x.date, today);
    if (d < 0 || d > 45) continue;
    if (!x.invoiced) out.push({ inflow: x, kind: 'invoice', overdue: d });
    else if (d >= 7) out.push({ inflow: x, kind: 'await', overdue: d });
  }
  return out.sort((a, b) => b.overdue - a.overdue);
}

const LEGACY: Record<string, string> = { fop: 'ФОП', card: 'Картка' };
/** Назва джерела для показу (старі значення fop/card → ФОП/Картка). */
export const sourceLabel = (s?: string) => (s ? LEGACY[s] ?? s : '');

/** Варіанти «Куди»: стандартні + ті, що вже траплялись у записах. */
export function sourceOptions(data: Pick<FinanceData, 'inflows'>): string[] {
  const out = ['ФОП', 'Картка', 'Готівка'];
  for (const x of data.inflows ?? []) {
    const l = sourceLabel(x.source);
    if (l && !out.some((o) => o.toLowerCase() === l.toLowerCase())) out.push(l);
  }
  return out;
}
