import { categoryNameForMcc } from '../csvImport';
import { accountBalance } from '../finance';
import type { Account, Category, CurrencyCode, FinanceData, Transaction } from '../types';
import type { MonoAccount, MonoStatementItem } from './api';

const CURRENCIES: Record<number, CurrencyCode> = { 980: 'UAH', 840: 'USD', 978: 'EUR' };
const CASH_MCC = 6011;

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

/** Готівковий рахунок, куди записуємо зняття в банкоматі (якщо такий є). */
export function findCashAccount(accounts: Account[]): Account | undefined {
  return accounts.find((a) => !a.archived && !a.monoId && a.currency === 'UAH' && /готів/i.test(a.name));
}

/** Операції виписки → транзакції застосунку. Id детерміновані, тож повторний імпорт нічого не дублює. */
export function itemsToTransactions(
  items: MonoStatementItem[],
  account: Account,
  categories: Category[],
  cashAccount?: Account,
): Transaction[] {
  const byName = new Map(categories.map((c) => [`${c.kind}:${c.name}`, c.id]));
  const result: Transaction[] = [];
  for (const item of items) {
    if (!item.amount) continue;
    const base = {
      id: `mono-${item.id}`,
      accountId: account.id,
      amount: Math.abs(item.amount),
      date: localDate(item.time),
      importKey: `mono:${item.id}`,
    };
    const note = [item.description, item.comment].filter((s) => s && s.trim()).join(' · ').trim();
    const mcc = item.mcc || item.originalMcc || 0;
    let tx: Transaction;
    if (item.amount < 0 && mcc === CASH_MCC && cashAccount && account.currency === 'UAH') {
      tx = { ...base, type: 'transfer', toAccountId: cashAccount.id };
    } else if (item.amount > 0) {
      tx = { ...base, type: 'income' };
    } else {
      tx = { ...base, type: 'expense' };
      const name = categoryNameForMcc(item.mcc) ?? (item.originalMcc ? categoryNameForMcc(item.originalMcc) : undefined);
      const categoryId = name ? byName.get(`expense:${name}`) : undefined;
      if (categoryId) tx.categoryId = categoryId;
    }
    if (note) tx.note = note;
    result.push(tx);
  }
  return result;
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
): { transactions: Transaction[]; removed: string[] } {
  const monoAccounts = new Map(accounts.filter((a) => a.monoId).map((a) => [a.id, a]));
  const isMono = (t: Transaction) => t.importKey?.startsWith('mono:') && !t.importKey.includes('+') && monoAccounts.has(t.accountId);
  const incomes = transactions.filter((t) => t.type === 'income' && isMono(t));
  if (incomes.length === 0) return { transactions, removed: [] };
  const used = new Set<string>();
  const replaced = new Map<string, Transaction>();
  for (const exp of transactions) {
    if (exp.type !== 'expense' || !isMono(exp)) continue;
    const cur = monoAccounts.get(exp.accountId)!.currency;
    const inc = incomes.find(
      (i) =>
        !used.has(i.id) &&
        i.accountId !== exp.accountId &&
        i.amount === exp.amount &&
        i.date === exp.date &&
        monoAccounts.get(i.accountId)!.currency === cur,
    );
    if (!inc) continue;
    used.add(inc.id);
    replaced.set(exp.id, {
      id: exp.id,
      type: 'transfer',
      accountId: exp.accountId,
      toAccountId: inc.accountId,
      amount: exp.amount,
      date: exp.date,
      note: exp.note,
      importKey: `${exp.importKey}+${inc.importKey!.slice(5)}`,
    });
  }
  if (used.size === 0) return { transactions, removed: [] };
  return {
    transactions: transactions.filter((t) => !used.has(t.id)).map((t) => replaced.get(t.id) ?? t),
    removed: [...used],
  };
}

export interface MonoApply {
  /** Нові або оновлені рахунки (привʼязка до Monobank). */
  accounts?: Account[];
  transactions: Transaction[];
  /** Поточний баланс з банку за id локального рахунку: підганяємо початковий залишок, щоб збігався. */
  balances?: Record<string, number>;
}

export function applyMono(state: FinanceData, action: MonoApply): FinanceData {
  let accounts = state.accounts;
  let changed = false;
  for (const acc of action.accounts ?? []) {
    const i = accounts.findIndex((a) => a.id === acc.id);
    accounts = i === -1 ? [...accounts, acc] : accounts.map((a, j) => (j === i ? { ...a, ...acc } : a));
    changed = true;
  }
  const known = knownMonoIds(state);
  const fresh = action.transactions.filter((t) => {
    const id = t.importKey?.slice(5) ?? '';
    if (known.has(id)) return false;
    known.add(id);
    return true;
  });
  const paired = pairMonoTransfers([...state.transactions, ...fresh], accounts);
  const transactions = paired.transactions;
  if (action.balances) {
    accounts = accounts.map((a) => {
      const target = action.balances![a.id];
      if (target === undefined) return a;
      const initialBalance = target - accountBalance({ ...a, initialBalance: 0 }, transactions);
      if (initialBalance === a.initialBalance) return a;
      changed = true;
      return { ...a, initialBalance };
    });
  }
  if (fresh.length === 0 && paired.removed.length === 0 && !changed) return state;
  const deleted = paired.removed.length ? [...new Set([...(state.deleted ?? []), ...paired.removed])] : state.deleted;
  return { ...state, accounts, transactions, ...(deleted ? { deleted } : {}) };
}
