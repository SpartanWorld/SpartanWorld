import type { FinanceData } from '../types';

type WithId = { id: string };

/**
 * Обʼєднує списки за id. Якщо запис є в обох — береться з `preferred`.
 * Порядок: спершу записи `preferred`, потім нові з `other`.
 */
function unionById<T extends WithId>(preferred: T[] = [], other: T[] = [], deleted: Set<string>): T[] {
  const ids = new Set(preferred.map((x) => x.id));
  return [...preferred, ...other.filter((x) => !ids.has(x.id))].filter((x) => !deleted.has(x.id));
}

/**
 * Злиття даних двох пристроїв.
 * - Записи (рахунки, категорії, операції, регулярні платежі, цілі) обʼєднуються за id,
 *   тож нові записи з обох пристроїв зберігаються.
 * - Видалене на будь-якому пристрої лишається видаленим (список `deleted`).
 * - При одночасній зміні того самого запису перемагає `preferred` (зазвичай — пристрій, де зміни свіжіші).
 * - Бюджети обʼєднуються за категорією; курси — найсвіжіші.
 */
export function mergeData(preferred: FinanceData, other: FinanceData): FinanceData {
  const deletedList = [...new Set([...(preferred.deleted ?? []), ...(other.deleted ?? [])])];
  const deleted = new Set(deletedList);

  // Для регулярних платежів беремо найпізніший lastApplied, щоб не створювати платежі повторно.
  const otherRec = new Map((other.recurring ?? []).map((r) => [r.id, r]));
  const recurring = unionById(preferred.recurring, other.recurring, deleted).map((r) => {
    const o = otherRec.get(r.id);
    if (o?.lastApplied && (!r.lastApplied || o.lastApplied > r.lastApplied)) return { ...r, lastApplied: o.lastApplied };
    return r;
  });

  const rates =
    preferred.rates && other.rates
      ? other.rates.date > preferred.rates.date
        ? other.rates
        : preferred.rates
      : (preferred.rates ?? other.rates);

  // Залишок з банку беремо найсвіжіший, хоч би з якого пристрою він прийшов.
  const otherAcc = new Map(other.accounts.map((a) => [a.id, a]));
  const accounts = unionById(preferred.accounts, other.accounts, deleted).map((a) => {
    const o = otherAcc.get(a.id);
    if (o?.bankBalanceAt && (!a.bankBalanceAt || o.bankBalanceAt > a.bankBalanceAt)) {
      return { ...a, bankBalance: o.bankBalance, bankBalanceAt: o.bankBalanceAt, initialBalance: o.initialBalance };
    }
    return a;
  });

  const merged: FinanceData = {
    ...preferred,
    accounts,
    categories: unionById(preferred.categories, other.categories, deleted),
    transactions: unionById(preferred.transactions, other.transactions, deleted),
    recurring,
    goals: unionById(preferred.goals, other.goals, deleted),
    plan: unionById(preferred.plan, other.plan, deleted),
    planFacts: unionById(preferred.planFacts, other.planFacts, deleted),
    rules: unionById(preferred.rules, other.rules, deleted),
    clients: unionById(preferred.clients, other.clients, deleted),
    assets: unionById(preferred.assets, other.assets, deleted),
    assetValues: unionById(preferred.assetValues, other.assetValues, deleted),
    debts: unionById(preferred.debts, other.debts, deleted),
    debtPayments: unionById(preferred.debtPayments, other.debtPayments, deleted),
    inflows: unionById(preferred.inflows, other.inflows, deleted),
    budgets: [
      ...preferred.budgets,
      ...other.budgets.filter((b) => !preferred.budgets.some((p) => p.categoryId === b.categoryId)),
    ].filter((b) => !deleted.has(b.categoryId) && !deleted.has(`budget:${b.categoryId}`)),
    onboarded: preferred.onboarded || other.onboarded,
    deleted: deletedList,
  };
  if (rates) merged.rates = rates;
  else delete merged.rates;
  return merged;
}

/** Чи є в даних щось, створене користувачем (щоб не вважати «порожній» пристрій джерелом змін). */
export function hasUserContent(d: FinanceData): boolean {
  return (
    d.transactions.length > 0 ||
    (d.goals?.length ?? 0) > 0 ||
    (d.plan?.length ?? 0) > 0 ||
    (d.assets?.length ?? 0) > 0 ||
    (d.debts?.length ?? 0) > 0 ||
    (d.inflows?.length ?? 0) > 0 ||
    (d.recurring?.length ?? 0) > 0 ||
    d.budgets.length > 0 ||
    d.accounts.some((a) => a.initialBalance !== 0)
  );
}
