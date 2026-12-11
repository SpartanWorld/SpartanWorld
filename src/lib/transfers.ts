import type { Account, ExchangeRates, Transaction } from './types';

/** Слова, що вказують на переказ між своїми рахунками. */
const OWN_WORDS = /(сво[юєїй]|власн|між рахунк|рахун\S* фоп|з фоп|на фоп|з чорн|з біл|на чорн|на біл|з гривнев|з доларов|з євров|на гривнев|на доларов|на євров|з картки|на картку \*{0,4}\d{4})/i;
/** Слова, що вказують на обмін валют. */
const FX_WORDS = /(обмін|конверт|продаж\S* валют|купівл\S* валют|exchange|валютн)/i;

const DAY = 86_400_000;
const dayDiff = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

/** Скільки гривень коштує одиниця валюти за курсом НБУ. */
function uahPer(currency: string, rates?: ExchangeRates): number | undefined {
  if (currency === 'UAH') return 1;
  if (!rates) return undefined;
  return currency === 'USD' ? rates.USD : currency === 'EUR' ? rates.EUR : undefined;
}

export interface PairOptions {
  /** Які операції можна обʼєднувати (наприклад, лише імпортовані з банку). */
  eligible: (t: Transaction) => boolean;
  rates?: ExchangeRates;
}

/**
 * Знаходить пари «витрата з одного свого рахунку + дохід на інший свій рахунок» і робить з них переказ.
 * - Та сама валюта і сума, той самий день — переказ.
 * - Та сама валюта і сума, сусідній день — якщо в описі є ознаки переказу між своїми рахунками.
 * - Різні валюти, до 1 дня — якщо в описі є ознаки обміну (курс у межах 10 % від НБУ),
 *   або без ознак, коли курс майже як у НБУ (−5…+6 %): поповнення валютної картки з гривневої.
 */
export function pairOwnTransfers(
  transactions: Transaction[],
  accounts: Account[],
  { eligible, rates }: PairOptions,
): { transactions: Transaction[]; removed: string[] } {
  const acc = new Map(accounts.filter((a) => !a.archived).map((a) => [a.id, a]));
  const ok = (t: Transaction) => acc.has(t.accountId) && eligible(t);
  const incomes = transactions.filter((t) => t.type === 'income' && ok(t));
  if (incomes.length === 0) return { transactions, removed: [] };
  const used = new Set<string>();
  const replaced = new Map<string, Transaction>();

  const candidates = (exp: Transaction) => {
    const cur = acc.get(exp.accountId)!.currency;
    const words = (t: Transaction, re: RegExp) => re.test(exp.note ?? '') || re.test(t.note ?? '');
    const same = (i: Transaction) => acc.get(i.accountId)!.currency === cur;
    const pass1 = incomes.find((i) => same(i) && i.amount === exp.amount && i.date === exp.date && !used.has(i.id) && i.accountId !== exp.accountId);
    if (pass1) return pass1;
    const pass2 = incomes.find(
      (i) => same(i) && i.amount === exp.amount && dayDiff(i.date, exp.date) <= 1 && words(i, OWN_WORDS) && !used.has(i.id) && i.accountId !== exp.accountId,
    );
    if (pass2) return pass2;
    return incomes.find((i) => {
      if (used.has(i.id) || i.accountId === exp.accountId || same(i) || dayDiff(i.date, exp.date) > 1) return false;
      const a = uahPer(cur, rates);
      const b = uahPer(acc.get(i.accountId)!.currency, rates);
      const ratio = a && b ? (exp.amount * a) / (i.amount * b) : null;
      if (words(i, FX_WORDS) || words(i, OWN_WORDS)) return ratio === null || (ratio > 0.9 && ratio < 1.1);
      // Без підказок в описі: обмін між своїми рахунками впізнаємо за курсом, близьким до НБУ (спред банку до ~5 %).
      return ratio !== null && ratio > 0.95 && ratio < 1.06;
    });
  };

  for (const exp of transactions) {
    if (exp.type !== 'expense' || !ok(exp)) continue;
    const inc = candidates(exp);
    if (!inc) continue;
    used.add(inc.id);
    const cross = acc.get(inc.accountId)!.currency !== acc.get(exp.accountId)!.currency;
    const tr: Transaction = {
      id: exp.id,
      type: 'transfer',
      accountId: exp.accountId,
      toAccountId: inc.accountId,
      amount: exp.amount,
      date: exp.date,
      note: exp.note,
      importKey: `${exp.importKey}+${inc.importKey?.replace(/^mono:/, '') ?? inc.id}`,
    };
    if (cross) tr.toAmount = inc.amount;
    replaced.set(exp.id, tr);
  }
  if (used.size === 0) return { transactions, removed: [] };
  return {
    transactions: transactions.filter((t) => !used.has(t.id)).map((t) => replaced.get(t.id) ?? t),
    removed: [...used],
  };
}

/** Банки Monobank: «З банки «Відпустка»», «Часткове зняття з банки», «Із банки», «банок». */
const JAR = /(^|[^а-яіїєґa-z])(банк[иуа]|банок)([^а-яіїєґa-z]|$)/i;
/** Скасування / повернення покупки. */
const REFUND = /(скасув|повернен|відмін|refund|cancel|reversal|chargeback)/i;

const merchant = (note?: string) =>
  (note ?? '')
    .split('·')[0]
    .toLowerCase()
    .replace(/(скасування|повернення|відміна|refund|cancel\S*|reversal)[.:\s]*/gi, '')
    .replace(/[^а-яіїєґa-z0-9]+/gi, ' ')
    .trim();

/** Чи схожий дохід на переказ своїх коштів (з банки, з іншої своєї картки) або скасування покупки. */
export function looksInternalIncome(t: Transaction): boolean {
  if (t.type !== 'income') return false;
  const note = t.note ?? '';
  if (JAR.test(note) || REFUND.test(note)) return true;
  return !!t.importKey?.startsWith('mono:') && (OWN_WORDS.test(note) || FX_WORDS.test(note));
}

const days = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / DAY;

/**
 * Позначає як `internal` (не дохід і не витрата): зняття з банок, перекази своїх, скасування й
 * повернення покупок. Повернення шукає й саму покупку (той самий рахунок і сума, той самий
 * продавець, до 60 днів раніше) — повністю повернена покупка теж не рахується витратою.
 * Не чіпає операції, де користувач уже вирішив сам (`internal` задано). Повертає null, якщо змін немає.
 */
export function flagInternal(transactions: Transaction[]): Transaction[] | null {
  const flag = new Set<string>();
  const expenses = transactions.filter((t) => t.type === 'expense');
  const usedExp = new Set(expenses.filter((e) => e.refundOf).map((e) => e.refundOf as string));
  const pairs = new Map<string, string>();
  for (const t of transactions) {
    if (t.type !== 'income' || t.internal !== undefined) continue;
    const m = merchant(t.note);
    const orig = m
      ? expenses.find(
          (e) =>
            !usedExp.has(e.id) &&
            e.accountId === t.accountId &&
            e.amount === t.amount &&
            days(t.date, e.date) >= 0 &&
            days(t.date, e.date) <= 60 &&
            merchant(e.note) === m,
        )
      : undefined;
    if (orig) {
      usedExp.add(orig.id);
      flag.add(t.id);
      if (orig.internal === undefined) {
        flag.add(orig.id);
        pairs.set(orig.id, t.id);
      }
    } else if (looksInternalIncome(t)) flag.add(t.id);
  }
  if (!flag.size) return null;
  return transactions.map((t) =>
    flag.has(t.id) ? { ...t, internal: true, ...(pairs.has(t.id) ? { refundOf: pairs.get(t.id) } : {}) } : t,
  );
}
