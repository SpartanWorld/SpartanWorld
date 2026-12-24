import { expandSplits, monthOf, shiftMonth } from './finance';
import type { Category, Cents, FinanceData, PlanItem, Transaction } from './types';

export interface PlanItemRow {
  item: PlanItem;
  /** Факт рядка: ручна поправка, віднесені операції або витрати з назвою рядка в описі (null, якщо нічого). */
  fact: Cents | null;
  /** Факт поправлено вручну. */
  manual: boolean;
}

export interface PlanRow {
  categoryId: string;
  category: Category | undefined;
  plan: Cents;
  fact: Cents;
  /** Факт з операцій (без ручної поправки). */
  autoFact: Cents;
  /** Факт категорії поправлено вручну. */
  manual: boolean;
  items: PlanItemRow[];
  /** Операції, що рахуються в цю категорію цього місяця. */
  transactions: Transaction[];
  /** Ліміт узято з місячного бюджету категорії (рядків плану немає). */
  fromBudget: boolean;
  done: boolean;
}

export interface PlanTable {
  rows: PlanRow[];
  plan: Cents;
  fact: Cents;
  doneCount: number;
  itemCount: number;
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Таблиця бюджету на місяць: план за рядками, факт з операцій (гривневі рахунки), статус «оплачено».
 * Операцію можна віднести до рядка плану (planItemId) — тоді вона рахується в категорію й факт цього рядка.
 * Факт категорії чи рядка можна поправити вручну. Порядок категорій — з data.planOrder.
 */
export function planTable(data: FinanceData, month: string): PlanTable {
  const uah = new Set(data.accounts.filter((a) => a.currency === 'UAH').map((a) => a.id));
  const items = (data.plan ?? []).filter((p) => p.month === month);
  const itemById = new Map(items.map((i) => [i.id, i]));
  const expenses = expandSplits(data.transactions).filter((t) => t.type === 'expense' && monthOf(t.date) === month && uah.has(t.accountId));
  // Категорія, у яку рахується операція: рядок плану, якщо віднесено, інакше власна.
  const catOf = (t: Transaction) => (t.planItemId && itemById.get(t.planItemId)?.categoryId) || t.categoryId;
  const txBy = new Map<string, Transaction[]>();
  for (const t of expenses) {
    const c = catOf(t);
    if (!c) continue;
    if (!txBy.has(c)) txBy.set(c, []);
    txBy.get(c)!.push(t);
  }
  const autoOf = (id: string) => (txBy.get(id) ?? []).reduce((s, t) => s + t.amount, 0);
  const overrides = new Map((data.planFacts ?? []).filter((f) => f.month === month).map((f) => [f.categoryId, f.amount]));

  const order: string[] = [];
  const byCat = new Map<string, PlanItem[]>();
  for (const it of items) {
    if (!byCat.has(it.categoryId)) {
      byCat.set(it.categoryId, []);
      order.push(it.categoryId);
    }
    byCat.get(it.categoryId)!.push(it);
  }
  const category = (id: string) => data.categories.find((c) => c.id === id);
  const make = (categoryId: string, plan: Cents, list: PlanItem[], fromBudget: boolean): PlanRow => {
    const auto = autoOf(categoryId);
    const manual = overrides.has(categoryId);
    const txs = txBy.get(categoryId) ?? [];
    return {
      categoryId,
      category: category(categoryId),
      plan,
      autoFact: auto,
      fact: manual ? overrides.get(categoryId)! : auto,
      manual,
      transactions: txs,
      items: list.map((item) => {
        if (item.fact !== undefined) return { item, fact: item.fact, manual: true };
        const assigned = txs.filter((t) => t.planItemId === item.id);
        const byName = item.name
          ? txs.filter((t) => !t.planItemId && t.note && norm(t.note).includes(norm(item.name!)))
          : [];
        const all = [...assigned, ...byName];
        return { item, fact: all.length ? all.reduce((s, t) => s + t.amount, 0) : item.name ? 0 : null, manual: false };
      }),
      fromBudget,
      done: list.length > 0 && list.every((i) => i.done),
    };
  };
  const rows: PlanRow[] = order.map((id) => make(id, byCat.get(id)!.reduce((s, i) => s + i.amount, 0), byCat.get(id)!, false));
  for (const b of data.budgets) {
    if (byCat.has(b.categoryId)) continue;
    rows.push(make(b.categoryId, b.limit, [], true));
  }
  const planned = new Set(rows.map((r) => r.categoryId));
  const extra = new Set([...txBy.keys(), ...overrides.keys()]);
  const unplanned = [...extra]
    .filter((id) => !planned.has(id))
    .map((id) => make(id, 0, [], false))
    .filter((r) => r.fact !== 0 || r.manual)
    .sort((a, b) => b.fact - a.fact);
  let all = [...rows, ...unplanned];
  const pos = new Map((data.planOrder ?? []).map((id, i) => [id, i]));
  if (pos.size) {
    all = all
      .map((r, i) => ({ r, k: pos.get(r.categoryId) ?? pos.size + i }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.r);
  }
  return {
    rows: all,
    plan: all.reduce((s, r) => s + r.plan, 0),
    fact: all.reduce((s, r) => s + r.fact, 0),
    doneCount: items.filter((i) => i.done).length,
    itemCount: items.length,
  };
}

/** Місяці, для яких є план, від найновішого. */
export function planMonths(data: FinanceData): string[] {
  return [...new Set((data.plan ?? []).map((p) => p.month))].sort().reverse();
}

/** Місяць, з якого найлогічніше копіювати: найближчий попередній з планом, інакше найновіший. */
export function defaultCopySource(data: FinanceData, month: string): string | undefined {
  const months = planMonths(data).filter((m) => m !== month);
  return months.find((m) => m < month) ?? months[0];
}

/**
 * Рядки місяця `from` для місяця `to` (без позначок «оплачено»).
 * Рядки, які вже є в `to` (та сама категорія і назва), пропускаються — повторне копіювання нічого не дублює.
 */
export function copyPlanFrom(data: FinanceData, from: string, to: string, makeId: () => string): PlanItem[] {
  const key = (p: PlanItem) => `${p.categoryId}|${norm(p.name ?? '')}`;
  const existing = new Set((data.plan ?? []).filter((p) => p.month === to).map(key));
  return (data.plan ?? [])
    .filter((p) => p.month === from && !existing.has(key(p)))
    .map((p) => ({ ...p, id: makeId(), month: to, done: false }));
}

/** Рядки попереднього місяця для копіювання (без позначок «оплачено»). */
export function copyPlan(data: FinanceData, month: string, makeId: () => string): PlanItem[] {
  return copyPlanFrom(data, shiftMonth(month, -1), month, makeId);
}

/**
 * Переносить пункт плану: у категорію `categoryId`, перед пунктом `beforeId` (null — у кінець категорії).
 * Порядок пунктів — це порядок у масиві.
 */
export function movePlanItem(plan: PlanItem[], id: string, categoryId: string, beforeId: string | null): PlanItem[] {
  const item = plan.find((p) => p.id === id);
  if (!item || beforeId === id) return plan;
  const rest = plan.filter((p) => p.id !== id);
  let at = beforeId ? rest.findIndex((p) => p.id === beforeId) : -1;
  if (at === -1) {
    const last = rest.filter((p) => p.month === item.month && p.categoryId === categoryId).at(-1);
    at = last ? rest.indexOf(last) + 1 : rest.length;
  }
  return [...rest.slice(0, at), { ...item, categoryId }, ...rest.slice(at)];
}
