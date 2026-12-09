import type { Category, CategoryRule, FinanceData, Transaction } from './types';

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Основна частина опису (до « · », де зазвичай іде коментар). */
export function merchantOf(note: string | undefined): string {
  return (note ?? '').split(' · ')[0].trim();
}

/** Перше правило, що підходить до операції (довший збіг має перевагу). */
export function matchRule(t: Pick<Transaction, 'type' | 'note'>, rules: CategoryRule[], categories: Category[]): CategoryRule | undefined {
  if (t.type === 'transfer' || !t.note) return undefined;
  const note = norm(t.note);
  const kindOf = new Map(categories.map((c) => [c.id, c.kind]));
  return rules
    .filter((r) => r.match.trim() && (r.kind ?? kindOf.get(r.categoryId)) === t.type && note.includes(norm(r.match)))
    .sort((a, b) => b.match.length - a.match.length)[0];
}

/** Ставить категорії за правилами. Повертає ті самі обʼєкти, якщо нічого не змінилось. */
export function applyRules(transactions: Transaction[], rules: CategoryRule[] | undefined, categories: Category[]): Transaction[] {
  if (!rules?.length) return transactions;
  return transactions.map((t) => {
    if (t.splits?.length) return t;
    const rule = matchRule(t, rules, categories);
    return rule && rule.categoryId !== t.categoryId ? { ...t, categoryId: rule.categoryId } : t;
  });
}

/** Скільки наявних операцій змінять категорію, якщо застосувати правила. */
export function rulesPreview(data: FinanceData, rules: CategoryRule[] = data.rules ?? []): Transaction[] {
  const next = applyRules(data.transactions, rules, data.categories);
  return next.filter((t, i) => t !== data.transactions[i]);
}
