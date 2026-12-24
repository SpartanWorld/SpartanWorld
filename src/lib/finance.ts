import { received, receivedOwn } from './inflowSplit';
import type {
  Account,
  Budget,
  Category,
  Cents,
  CurrencyCode,
  FinanceData,
  Transaction,
} from './types';

export const CURRENCIES: CurrencyCode[] = ['UAH', 'USD', 'EUR'];

/** Перетворює рядок на кшталт "1 234,56" або "1234.5" у копійки. Повертає null, якщо не число. */
export function parseAmount(input: string): Cents | null {
  const normalized = input.replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) return null;
  const [whole, frac = ''] = normalized.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/** Перетворює копійки на рядок для поля вводу, напр. 123456 -> "1234.56". */
export function centsToInput(cents: Cents): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const frac = abs % 100;
  return `${sign}${Math.floor(abs / 100)}${frac ? '.' + String(frac).padStart(2, '0') : ''}`;
}

/** "8 400 ₴", "1 234,50 ₴", "500 $". Копійки показуються лише якщо вони є. */
export function formatMoney(cents: Cents, currency: CurrencyCode = 'UAH'): string {
  const digits = cents % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat('uk-UA', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
    .format(Math.abs(cents) / 100)
    .replace(/^/, cents < 0 ? '−' : '');
}

/** Зі знаком: "+48 000 ₴" / "−26 400 ₴". */
export function formatSigned(cents: Cents, currency: CurrencyCode = 'UAH'): string {
  return (cents > 0 ? '+' : '') + formatMoney(cents, currency);
}

/** "2026-12-07" -> "2026-12" */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function todayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

export function formatMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const label = new Intl.DateTimeFormat('uk-UA', { month: 'long', year: 'numeric' }).format(
    new Date(y, m - 1, 1),
  );
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Поточний баланс рахунку з урахуванням усіх транзакцій. */
export function accountBalance(account: Account, transactions: Transaction[]): Cents {
  // Для рахунків Monobank джерело правди — залишок у банку, а не сума імпортованих операцій.
  if (account.bankBalance !== undefined) return account.bankBalance;
  let balance = account.initialBalance;
  for (const t of transactions) {
    if (t.type === 'income' && t.accountId === account.id) balance += t.amount;
    else if (t.type === 'expense' && t.accountId === account.id) balance -= t.amount;
    else if (t.type === 'transfer') {
      if (t.accountId === account.id) balance -= t.amount;
      if (t.toAccountId === account.id) balance += t.toAmount ?? t.amount;
    }
  }
  return balance;
}

/** Сума балансів по кожній валюті. */
export function totalsByCurrency(
  accounts: Account[],
  transactions: Transaction[],
): Partial<Record<CurrencyCode, Cents>> {
  const totals: Partial<Record<CurrencyCode, Cents>> = {};
  for (const a of accounts) {
    if (a.archived || a.excludeFromTotal) continue;
    totals[a.currency] = (totals[a.currency] ?? 0) + accountBalance(a, transactions);
  }
  return totals;
}

/** Місяць (YYYY-MM) або довільний період з датами включно (YYYY-MM-DD). */
export type Period = string | { from: string; to: string };

export function inPeriod(date: string, period: Period): boolean {
  return typeof period === 'string' ? monthOf(date) === period : date >= period.from && date <= period.to;
}

/** Останній день місяця YYYY-MM. */
export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
}

/** Місяці YYYY-MM, які перетинає період. */
export function monthsOf(period: Period): string[] {
  if (typeof period === 'string') return [period];
  const out: string[] = [];
  for (let m = monthOf(period.from); m <= monthOf(period.to) && out.length < 120; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

export interface MonthSummary {
  currency: CurrencyCode;
  income: Cents;
  expense: Cents;
  net: Cents;
}

/** Доходи та витрати за місяць, згруповані за валютою рахунку. Перекази не враховуються. */
export function monthSummary(
  data: Pick<FinanceData, 'accounts' | 'transactions'>,
  month: Period,
): MonthSummary[] {
  const currencyOf = new Map(data.accounts.map((a) => [a.id, a.currency]));
  const byCurrency = new Map<CurrencyCode, MonthSummary>();
  for (const t of data.transactions) {
    if (t.type === 'transfer' || !inPeriod(t.date, month)) continue;
    const currency = currencyOf.get(t.accountId) ?? 'UAH';
    const s = byCurrency.get(currency) ?? { currency, income: 0, expense: 0, net: 0 };
    if (t.type === 'income') s.income += t.amount;
    else s.expense += t.amount;
    s.net = s.income - s.expense;
    byCurrency.set(currency, s);
  }
  return [...byCurrency.values()].sort(
    (a, b) => CURRENCIES.indexOf(a.currency) - CURRENCIES.indexOf(b.currency),
  );
}

export interface CategoryTotal {
  category: Category | undefined;
  categoryId: string | undefined;
  total: Cents;
}

/** Операції з розбивкою → окремі частини (для підрахунків за категоріями). Загальні суми не змінюються. */
/**
 * Дані для підрахунків доходів і витрат: перекази своїх коштів (`internal`) стають переказами
 * і не потрапляють ні в доходи, ні у витрати. Баланси рахуйте з оригінальних даних.
 */
/** Рахунок-замінник для доходів із «Надходжень» в аналітиці. */
export const INFLOW_ACCOUNT = '__inflows';

/** Місяці, за які доходи беруться з «Надходжень» (є хоч одна оплата). */
export function inflowIncomeMonths(data: Pick<FinanceData, 'inflows' | 'incomeSource'>): Set<string> {
  const months = new Set<string>();
  if (data.incomeSource === 'bank') return months;
  for (const x of data.inflows ?? []) if (received(x) > 0) months.add(x.month);
  return months;
}

/**
 * Дані для аналітики (Огляд, Звіт, Бюджети). Баланси рахуються з повних даних, не з цих.
 * - перекази своїх і частини-транзит не рахуються;
 * - за місяці з фактом у «Надходженнях» доходом є саме вони (оплати клієнтів у гривні), а банківські
 *   зарахування за ці місяці — ні: там перемішані рекламні бюджети клієнтів, обмін валют, перекази тощо.
 */
export function statsView<T extends { transactions: Transaction[]; inflows?: FinanceData['inflows']; incomeSource?: FinanceData['incomeSource'] }>(
  data: T,
): T {
  const months = inflowIncomeMonths(data);
  const touched = (t: Transaction) =>
    t.type !== 'transfer' && (t.internal || t.splits?.some((p) => p.internal) || (t.type === 'income' && months.has(monthOf(t.date))));
  if (!months.size && !data.transactions.some(touched)) return data;
  const transactions = data.transactions.map((t): Transaction => {
    if (!touched(t)) return t;
    if (t.internal || (t.type === 'income' && months.has(monthOf(t.date)))) return { ...t, type: 'transfer' };
    // Частини-транзит (рекламний бюджет клієнта тощо) не рахуються: лишаємо тільки свої.
    const own = t.splits!.filter((p) => !p.internal);
    if (!own.length) return { ...t, type: 'transfer' };
    const amount = own.reduce((s, p) => s + p.amount, 0);
    return { ...t, amount, splits: own.length > 1 ? own : undefined, categoryId: own[0].categoryId ?? t.categoryId, note: own.length === 1 ? own[0].note || t.note : t.note };
  });
  for (const x of data.inflows ?? []) {
    // Рекламний бюджет клієнта в складі оплати — не дохід.
    const own = receivedOwn(x);
    if (!own || !months.has(x.month)) continue;
    transactions.push({
      id: `inflow-${x.id}`,
      type: 'income',
      accountId: INFLOW_ACCOUNT,
      amount: own,
      date: x.date?.startsWith(x.month) ? x.date : `${x.month}-01`,
      note: x.client,
      client: x.client,
      ...(x.categoryId ? { categoryId: x.categoryId } : {}),
    });
  }
  return { ...data, transactions };
}

/** Скільки з операції рахується (без частин-транзиту). */
export function ownAmount(t: Transaction): number {
  if (t.internal) return 0;
  return t.splits?.some((p) => p.internal) ? t.splits.filter((p) => !p.internal).reduce((s, p) => s + p.amount, 0) : t.amount;
}

export function expandSplits(transactions: Transaction[]): Transaction[] {
  if (!transactions.some((t) => t.splits?.length)) return transactions;
  return transactions.flatMap((t) =>
    t.splits?.length && t.type !== 'transfer'
      ? t.splits.map((s, i) => ({ ...t, id: `${t.id}#${i}`, categoryId: s.categoryId, amount: s.amount, note: s.note || t.note, splits: undefined }))
      : [t],
  );
}

/** Витрати за категоріями за місяць в одній валюті, від найбільшої. */
export function expensesByCategory(
  data: Pick<FinanceData, 'accounts' | 'transactions' | 'categories'>,
  month: Period,
  currency: CurrencyCode = 'UAH',
): CategoryTotal[] {
  const currencyOf = new Map(data.accounts.map((a) => [a.id, a.currency]));
  const totals = new Map<string | undefined, Cents>();
  for (const t of expandSplits(data.transactions)) {
    if (t.type !== 'expense' || !inPeriod(t.date, month)) continue;
    if ((currencyOf.get(t.accountId) ?? 'UAH') !== currency) continue;
    totals.set(t.categoryId, (totals.get(t.categoryId) ?? 0) + t.amount);
  }
  return [...totals.entries()]
    .map(([categoryId, total]) => ({
      categoryId,
      category: data.categories.find((c) => c.id === categoryId),
      total,
    }))
    .sort((a, b) => b.total - a.total);
}

export interface BudgetProgress {
  budget: Budget;
  category: Category | undefined;
  spent: Cents;
  remaining: Cents;
  /** Частка використаного ліміту, 0..∞ */
  ratio: number;
}

/** Бюджети рахуються у гривні (витрати з UAH-рахунків). */
export function budgetProgress(data: FinanceData, month: string): BudgetProgress[] {
  const spentByCategory = new Map(
    expensesByCategory(data, month, 'UAH').map((c) => [c.categoryId, c.total]),
  );
  return data.budgets.map((budget) => {
    const spent = spentByCategory.get(budget.categoryId) ?? 0;
    return {
      budget,
      category: data.categories.find((c) => c.id === budget.categoryId),
      spent,
      remaining: budget.limit - spent,
      ratio: budget.limit > 0 ? spent / budget.limit : spent > 0 ? Infinity : 0,
    };
  });
}

/** Транзакції, відсортовані від нових до старих. */
export function sortTransactions(transactions: Transaction[]): Transaction[] {
  return [...transactions].sort((a, b) =>
    a.date === b.date ? b.id.localeCompare(a.id) : b.date.localeCompare(a.date),
  );
}

export function newId(): string {
  // Префікс з часом робить сортування за id стабільним у межах дня.
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export interface TrendPoint {
  month: string;
  income: Cents;
  expense: Cents;
}

/** Доходи та витрати за останні `count` місяців до `endMonth` включно (в одній валюті). */
export function monthlyTrend(
  data: Pick<FinanceData, 'accounts' | 'transactions'>,
  endMonth: string | string[],
  count = 6,
  currency: CurrencyCode = 'UAH',
): TrendPoint[] {
  const months = Array.isArray(endMonth)
    ? endMonth
    : Array.from({ length: count }, (_, i) => shiftMonth(endMonth, i - count + 1));
  const points = new Map(months.map((m) => [m, { month: m, income: 0, expense: 0 }]));
  const currencyOf = new Map(data.accounts.map((a) => [a.id, a.currency]));
  for (const t of data.transactions) {
    if (t.type === 'transfer') continue;
    if ((currencyOf.get(t.accountId) ?? 'UAH') !== currency) continue;
    const p = points.get(monthOf(t.date));
    if (!p) continue;
    if (t.type === 'income') p.income += t.amount;
    else p.expense += t.amount;
  }
  return months.map((m) => points.get(m)!);
}

/**
 * Динаміка по місяцях у вибраній валюті показу: операції з усіх рахунків переводяться за курсом НБУ
 * (з гривні — діленням на курс валюти). Без курсу валютні операції пропускаються.
 */
export function monthlyTrendIn(
  data: Pick<FinanceData, 'accounts' | 'transactions' | 'rates'>,
  endMonth: string | string[],
  count: number,
  display: CurrencyCode,
): TrendPoint[] {
  const months = Array.isArray(endMonth)
    ? endMonth
    : Array.from({ length: count }, (_, i) => shiftMonth(endMonth, i - count + 1));
  const points = new Map(months.map((m) => [m, { month: m, income: 0, expense: 0 }]));
  const currencyOf = new Map(data.accounts.map((a) => [a.id, a.currency]));
  const rate = (c: CurrencyCode) => (c === 'UAH' ? 1 : data.rates?.[c]);
  const out = rate(display);
  if (!out) return monthlyTrend(data, endMonth, count, 'UAH');
  for (const t of data.transactions) {
    if (t.type === 'transfer') continue;
    const p = points.get(monthOf(t.date));
    if (!p) continue;
    const r = rate(currencyOf.get(t.accountId) ?? 'UAH');
    if (!r) continue;
    const v = Math.round((t.amount * r) / out);
    if (t.type === 'income') p.income += v;
    else p.expense += v;
  }
  return months.map((m) => points.get(m)!);
}

export interface StructureSlice {
  key: string;
  name: string;
  color: string;
  total: Cents;
  share: number;
}

/** Структура витрат: `top` найбільших категорій, решта об'єднується в «Інше». */
export function expenseStructure(
  data: Pick<FinanceData, 'accounts' | 'transactions' | 'categories'>,
  month: Period,
  top = 3,
  currency: CurrencyCode = 'UAH',
): StructureSlice[] {
  const rows = expensesByCategory(data, month, currency);
  const sum = rows.reduce((s, r) => s + r.total, 0);
  if (sum === 0) return [];
  const head = rows.length > top + 1 ? rows.slice(0, top) : rows;
  const tail = rows.length > top + 1 ? rows.slice(top) : [];
  const slices: StructureSlice[] = head.map((r) => ({
    key: r.categoryId ?? 'none',
    name: r.category?.name ?? 'Без категорії',
    color: r.category?.color ?? '#a9b8a0',
    total: r.total,
    share: r.total / sum,
  }));
  if (tail.length) {
    const total = tail.reduce((s, r) => s + r.total, 0);
    slices.push({ key: 'rest', name: 'Інше', color: '#cfdcc4', total, share: total / sum });
  }
  return slices;
}
