import { categoryNameForMcc } from '../csvImport';
import { accountBalance } from '../finance';
import { applyRules } from '../rules';
import { flagInternal, pairOwnTransfers } from '../transfers';
import type { Account, Category, CurrencyCode, ExchangeRates, FinanceData, Goal, Transaction } from '../types';
import type { MonoAccount, MonoJar, MonoStatementItem } from './api';

const CURRENCIES: Record<number, CurrencyCode> = { 980: 'UAH', 840: 'USD', 978: 'EUR' };
const CASH_MCC = 6011;
/** Категорія для зняття готівки: однаковий id на всіх пристроях. */
export const CASH_CATEGORY: Category = { id: 'cat-cash', name: 'Готівка', kind: 'expense', color: '#8a9a5b', icon: 'cash' };

export const currencyFor = (code: number): CurrencyCode | undefined => CURRENCIES[code];

const CARD_TYPES: Record<string, string> = {
  black: 'Чорна',
  white: 'Біла',
  platinum: 'Platinum',
  iron: 'Iron',
  fop: 'ФОП',
  yellow: 'Жовта',
  eAid: 'єПідтримка',
  madeInUkraine: 'Made in Ukraine',
};

/** «Mono Чорна ••1234» */
export function monoAccountName(acc: MonoAccount): string {
  const type = CARD_TYPES[acc.type] ?? 'Картка';
  const pan = acc.maskedPan[0]?.slice(-4);
  const cur = currencyFor(acc.currencyCode);
  return `Mono ${type}${cur && cur !== 'UAH' ? ` ${cur}` : ''}${pan ? ` ••${pan}` : ''}`;
}

/** Власні кошти без кредитного ліміту (мінус означає борг). */
export const ownBalance = (acc: MonoAccount): number => acc.balance - acc.creditLimit;

/** Id локального рахунку, створеного з рахунку Monobank: однаковий на всіх пристроях. */
export const localIdFor = (monoId: string) => `mono-${monoId}`;

export function newLocalAccount(acc: MonoAccount): Account | null {
  const currency = currencyFor(acc.currencyCode);
  if (!currency) return null;
  return { id: localIdFor(acc.id), name: monoAccountName(acc), currency, initialBalance: 0, monoId: acc.id };
}

function localDate(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Операції виписки → транзакції застосунку. Id детерміновані, тож повторний імпорт нічого не дублює. */
export function itemsToTransactions(items: MonoStatementItem[], account: Account, categories: Category[]): Transaction[] {
  const byName = new Map(categories.map((c) => [`${c.kind}:${c.name.toLowerCase()}`, c.id]));
  const savings = byName.get('expense:відкладення');
  const result: Transaction[] = [];
  for (const item of items) {
    if (!item.amount) continue;
    const note = [item.description, item.comment].filter((s) => s && s.trim()).join(' · ').trim();
    const mcc = item.mcc || item.originalMcc || 0;
    const tx: Transaction = {
      id: `mono-${item.id}`,
      type: item.amount > 0 ? 'income' : 'expense',
      accountId: account.id,
      amount: Math.abs(item.amount),
      date: localDate(item.time),
      importKey: `mono:${item.id}`,
    };
    if (tx.type === 'expense') {
      // Зняття готівки — витрата (готівку окремо не ведемо), поповнення банки — відкладення.
      const name = categoryNameForMcc(item.mcc) ?? (item.originalMcc ? categoryNameForMcc(item.originalMcc) : undefined);
      const categoryId =
        mcc === CASH_MCC
          ? CASH_CATEGORY.id
          : savings && /банк/i.test(item.description)
            ? savings
            : name
              ? byName.get(`expense:${name.toLowerCase()}`)
              : undefined;
      if (categoryId) tx.categoryId = categoryId;
    }
    if (note) tx.note = note;
    if (tx.type === 'income' && item.counterName?.trim()) tx.client = item.counterName.trim();
    result.push(tx);
  }
  return result;
}

/** Перша версія імпорту записувала зняття готівки переказом на «Готівку». Робимо з них витрати. */
function cashTransfersToExpenses(transactions: Transaction[], accounts: Account[]): Transaction[] | null {
  const mono = new Set(accounts.filter((a) => a.monoId).map((a) => a.id));
  let changed = false;
  const out = transactions.map((t) => {
    if (t.type !== 'transfer' || !t.importKey?.startsWith('mono:') || t.importKey.includes('+')) return t;
    if (!t.toAccountId || mono.has(t.toAccountId)) return t;
    changed = true;
    const { toAccountId: _to, toAmount: _ta, ...rest } = t;
    return { ...rest, type: 'expense' as const, categoryId: CASH_CATEGORY.id };
  });
  return changed ? out : null;
}

/** Банки Monobank як цілі заощаджень (суми в гривні). */
export function jarsToGoals(jars: MonoJar[], existing: Goal[], usdRate?: number, eurRate?: number): Goal[] {
  const rate = (code: number) => (code === 980 ? 1 : code === 840 ? usdRate : code === 978 ? eurRate : undefined);
  const out: Goal[] = [];
  for (const j of jars) {
    const r = rate(j.currencyCode);
    if (!r) continue;
    const prev = existing.find((g) => g.monoJarId === j.id);
    const saved = Math.round(j.balance * r);
    out.push({
      id: prev?.id ?? `jar-${j.id}`,
      name: j.title,
      target: j.goal ? Math.round(j.goal * r) : Math.max(saved, prev?.target ?? 0),
      saved,
      color: prev?.color ?? '#1f3d2b',
      icon: prev?.icon ?? 'piggy',
      monoJarId: j.id,
      ...(prev?.deadline ? { deadline: prev.deadline } : {}),
    });
  }
  return out;
}

/** Id операцій Monobank, які вже є в даних (або видалені користувачем). */
export function knownMonoIds(data: FinanceData): Set<string> {
  const ids = new Set<string>();
  for (const t of data.transactions) {
    if (t.importKey?.startsWith('mono:')) t.importKey.slice(5).split('+').forEach((id) => ids.add(id));
  }
  for (const d of data.deleted ?? []) if (d.startsWith('mono-')) ids.add(d.slice(5));
  return ids;
}

/**
 * Переказ між своїми картками Monobank приходить як витрата з однієї і дохід на іншу.
 * Обʼєднуємо такі пари (той самий день, та сама сума й валюта, різні рахунки Monobank) в один переказ.
 * Повертає нові транзакції та id прибраних доходів.
 */
export function pairMonoTransfers(
  transactions: Transaction[],
  accounts: Account[],
  rates?: ExchangeRates,
): { transactions: Transaction[]; removed: string[] } {
  const monoAccounts = new Set(accounts.filter((a) => a.monoId).map((a) => a.id));
  return pairOwnTransfers(transactions, accounts, {
    rates,
    eligible: (t) => !!t.importKey?.startsWith('mono:') && !t.importKey.includes('+') && monoAccounts.has(t.accountId),
  });
}

/**
 * Виправлення старої помилки: при першому підключенні початковий залишок рахунку Monobank
 * ставав рівним залишку в банку ще до завантаження історії, і операції рахувались двічі.
 * Ознака: залишку з банку ще немає, а початковий залишок дорівнює сумі операцій до копійки.
 */
export function fixDoubledInitial(accounts: Account[], transactions: Transaction[]): Account[] | null {
  let changed = false;
  const next = accounts.map((a) => {
    if (!a.monoId || a.bankBalance !== undefined || a.initialBalance === 0) return a;
    const sum = accountBalance({ ...a, initialBalance: 0 }, transactions);
    if (sum !== a.initialBalance) return a;
    changed = true;
    return { ...a, initialBalance: 0 };
  });
  return changed ? next : null;
}

/**
 * Рядки з імпортованої таблиці (архівні рахунки без Monobank) за місяці, які вже повністю є в імпорті Monobank.
 * Ті самі покупки там записані вдруге, тож звіти рахували б їх двічі. Повертає id рядків, які треба прибрати.
 * Місяць вважається покритим, якщо найраніша операція Monobank не пізніше 3 числа цього місяця.
 */
export function tableDuplicates(transactions: Transaction[], accounts: Account[]): string[] {
  const archived = new Set(accounts.filter((a) => a.archived && !a.monoId).map((a) => a.id));
  if (archived.size === 0) return [];
  let first: string | undefined;
  for (const t of transactions) if (t.importKey?.startsWith('mono:') && (!first || t.date < first)) first = t.date;
  if (!first) return [];
  const firstMonth = first.slice(0, 7);
  const covered = (date: string) => {
    const m = date.slice(0, 7);
    return m > firstMonth || (m === firstMonth && Number(first!.slice(8, 10)) <= 3);
  };
  return transactions.filter((t) => archived.has(t.accountId) && covered(t.date)).map((t) => t.id);
}

/**
 * Перед видаленням рядків таблиці переносимо назву клієнта з доходу таблиці на відповідне надходження Monobank
 * (та сама сума, ±3 дні), щоб не втратити, від кого були гроші.
 */
export function carryClients(transactions: Transaction[], removed: Set<string>): Transaction[] {
  const table = transactions.filter((t) => removed.has(t.id) && t.type === 'income' && t.note);
  if (table.length === 0) return transactions;
  const used = new Set<string>();
  const clientFor = new Map<string, string>();
  for (const row of table) {
    const name = row.client ?? row.note!.split(' · ')[0].trim();
    const match = transactions.find(
      (t) =>
        t.type === 'income' &&
        !removed.has(t.id) &&
        !used.has(t.id) &&
        !t.client &&
        t.importKey?.startsWith('mono:') &&
        t.amount === row.amount &&
        Math.abs(Date.parse(t.date) - Date.parse(row.date)) <= 3 * 86_400_000,
    );
    if (!match || !name) continue;
    used.add(match.id);
    clientFor.set(match.id, name);
  }
  return clientFor.size ? transactions.map((t) => (clientFor.has(t.id) ? { ...t, client: clientFor.get(t.id) } : t)) : transactions;
}

export interface MonoApply {
  /** Нові або оновлені рахунки (привʼязка до Monobank). */
  accounts?: Account[];
  transactions: Transaction[];
  /** Поточний баланс з банку за id локального рахунку: підганяємо початковий залишок, щоб збігався. */
  balances?: Record<string, number>;
  /** Коли отримано balances (мс); за замовчуванням — зараз. */
  balancesAt?: number;
  /** Банки Monobank (цілі заощаджень). */
  goals?: Goal[];
}

export function applyMono(state: FinanceData, action: MonoApply): FinanceData {
  let accounts = state.accounts;
  let changed = false;
  for (const acc of action.accounts ?? []) {
    const i = accounts.findIndex((a) => a.id === acc.id);
    accounts = i === -1 ? [...accounts, acc] : accounts.map((a, j) => (j === i ? { ...a, ...acc } : a));
    changed = true;
  }
  let categories = state.categories;
  const usesCash = action.transactions.some((t) => t.categoryId === CASH_CATEGORY.id);
  const migrated = cashTransfersToExpenses(state.transactions, accounts);
  if ((usesCash || migrated) && !categories.some((c) => c.id === CASH_CATEGORY.id)) {
    categories = [...categories, CASH_CATEGORY];
    changed = true;
  }
  if (migrated) changed = true;
  let goals = state.goals ?? [];
  for (const g of action.goals ?? []) {
    const i = goals.findIndex((x) => x.id === g.id);
    const same = i !== -1 && JSON.stringify(goals[i]) === JSON.stringify(g);
    if (same || (state.deleted ?? []).includes(g.id)) continue;
    goals = i === -1 ? [...goals, g] : goals.map((x, j) => (j === i ? g : x));
    changed = true;
  }
  const known = knownMonoIds(state);
  const fresh = applyRules(action.transactions, state.rules, categories).filter((t) => {
    const id = t.importKey?.slice(5) ?? '';
    if (known.has(id)) return false;
    known.add(id);
    return true;
  });
  const paired = pairMonoTransfers([...(migrated ?? state.transactions), ...fresh], accounts, state.rates);
  const flagged = flagInternal(paired.transactions);
  if (flagged) changed = true;
  const transactions = flagged ?? paired.transactions;
  if (action.balances) {
    accounts = accounts.map((a) => {
      const target = action.balances![a.id];
      if (target === undefined) return a;
      const initialBalance = target - accountBalance({ ...a, initialBalance: 0, bankBalance: undefined }, transactions);
      if (initialBalance === a.initialBalance && target === a.bankBalance) return a;
      changed = true;
      return { ...a, initialBalance, bankBalance: target, bankBalanceAt: action.balancesAt ?? Date.now() };
    });
  }
  const fixed = fixDoubledInitial(accounts, transactions);
  if (fixed) {
    accounts = fixed;
    changed = true;
  }
  const dupes = tableDuplicates(transactions, accounts);
  const removedAll = [...paired.removed, ...dupes];
  const dupeSet = new Set(dupes);
  const finalTx = dupes.length ? carryClients(transactions, dupeSet).filter((t) => !dupeSet.has(t.id)) : transactions;
  if (fresh.length === 0 && removedAll.length === 0 && !changed) return state;
  const deleted = removedAll.length ? [...new Set([...(state.deleted ?? []), ...removedAll])] : state.deleted;
  return { ...state, accounts, categories, goals, transactions: finalTx, ...(deleted ? { deleted } : {}) };
}
