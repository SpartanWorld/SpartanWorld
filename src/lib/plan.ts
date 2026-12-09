import { monthOf, shiftMonth } from './finance';
import type { Category, Cents, FinanceData, PlanItem } from './types';

export interface PlanItemRow {
  item: PlanItem;
  /** Витрати з цієї категорії, в описі яких є назва рядка (null, якщо рядок без назви). */
  fact: Cents | null;
}

export interface PlanRow {
  categoryId: string;
  category: Category | undefined;
  plan: Cents;
  fact: Cents;
  items: PlanItemRow[];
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

/** Таблиця бюджету на місяць: план за рядками, факт з операцій (гривневі рахунки), статус «оплачено». */
export function planTable(data: FinanceData, month: string): PlanTable {
  const uah = new Set(data.accounts.filter((a) => a.currency === 'UAH').map((a) => a.id));
  const expenses = data.transactions.filter((t) => t.type === 'expense' && monthOf(t.date) === month && uah.has(t.accountId));
  const factBy = new Map<string, Cents>();
  for (const t of expenses) if (t.categoryId) factBy.set(t.categoryId, (factBy.get(t.categoryId) ?? 0) + t.amount);

  const items = (data.plan ?? []).filter((p) => p.month === month);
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
  const rows: PlanRow[] = order.map((categoryId) => {
    const list = byCat.get(categoryId)!;
    return {
      categoryId,
      category: category(categoryId),
      plan: list.reduce((s, i) => s + i.amount, 0),
      fact: factBy.get(categoryId) ?? 0,
      items: list.map((item) => ({
        item,
        fact: item.name
          ? expenses
              .filter((t) => t.categoryId === categoryId && t.note && norm(t.note).includes(norm(item.name!)))
              .reduce((s, t) => s + t.amount, 0)
          : null,
      })),
      fromBudget: false,
      done: list.every((i) => i.done),
    };
  });
  for (const b of data.budgets) {
    if (byCat.has(b.categoryId)) continue;
    rows.push({ categoryId: b.categoryId, category: category(b.categoryId), plan: b.limit, fact: factBy.get(b.categoryId) ?? 0, items: [], fromBudget: true, done: false });
  }
  const planned = new Set(rows.map((r) => r.categoryId));
  const unplanned = [...factBy.entries()]
    .filter(([id]) => !planned.has(id))
    .sort((a, b) => b[1] - a[1])
    .map(([categoryId, fact]) => ({ categoryId, category: category(categoryId), plan: 0, fact, items: [], fromBudget: false, done: false }));
  const all = [...rows, ...unplanned];
  return {
    rows: all,
    plan: all.reduce((s, r) => s + r.plan, 0),
    fact: all.reduce((s, r) => s + r.fact, 0),
    doneCount: items.filter((i) => i.done).length,
    itemCount: items.length,
  };
}

/** Рядки попереднього місяця для копіювання (без позначок «оплачено»). */
export function copyPlan(data: FinanceData, month: string, makeId: () => string): PlanItem[] {
  const prev = shiftMonth(month, -1);
  return (data.plan ?? [])
    .filter((p) => p.month === prev)
    .map((p) => ({ ...p, id: makeId(), month, done: false }));
}
