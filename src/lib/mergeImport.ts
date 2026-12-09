import { newId } from './finance';
import type { FinanceData } from './types';

/** Файл з даними для додавання (не заміни): історія з таблиці тощо. */
export type MergeFile = Partial<Pick<FinanceData, 'accounts' | 'categories' | 'transactions' | 'budgets'>> & {
  kind: 'dh-merge';
  source?: string;
};

export function isMergeFile(v: unknown): v is MergeFile {
  return !!v && typeof v === 'object' && (v as { kind?: unknown }).kind === 'dh-merge';
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Додає дані з файлу до наявних: категорії зіставляються за назвою, вже додані операції (за id)
 * і видалені користувачем не повертаються, бюджети не перезаписують уже встановлені.
 */
export function mergeImport(state: FinanceData, file: MergeFile, makeId: () => string = newId): FinanceData {
  const deleted = new Set(state.deleted ?? []);
  const categories = state.categories.slice();
  const catMap = new Map<string, string>();
  for (const c of file.categories ?? []) {
    const same = categories.find((x) => x.kind === c.kind && norm(x.name) === norm(c.name));
    if (same) catMap.set(c.id, same.id);
    else {
      const id = categories.some((x) => x.id === c.id) || deleted.has(c.id) ? makeId() : c.id;
      categories.push({ ...c, id });
      catMap.set(c.id, id);
    }
  }
  const accounts = state.accounts.slice();
  for (const a of file.accounts ?? []) if (!accounts.some((x) => x.id === a.id) && !deleted.has(a.id)) accounts.push(a);
  const known = new Set(state.transactions.map((t) => t.id));
  const fresh = (file.transactions ?? [])
    .filter((t) => !known.has(t.id) && !deleted.has(t.id) && accounts.some((a) => a.id === t.accountId))
    .map((t) => (t.categoryId ? { ...t, categoryId: catMap.get(t.categoryId) ?? t.categoryId } : t));
  const budgets = state.budgets.slice();
  for (const b of file.budgets ?? []) {
    const categoryId = catMap.get(b.categoryId) ?? b.categoryId;
    if (!budgets.some((x) => x.categoryId === categoryId)) budgets.push({ categoryId, limit: b.limit });
  }
  // Імпортований рахунок, якого ще не було, отримує всі свої операції з файлу, тож його баланс як у файлі.
  return { ...state, categories, accounts, transactions: [...state.transactions, ...fresh], budgets, onboarded: true };
}
