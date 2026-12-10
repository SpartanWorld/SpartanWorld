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

/** Зняття з банки Monobank: «З банки «Відпустка»», «Із банки…». */
const JAR_OUT = /(^|[\s«"'(])(з|із)\s+банки/i;

/** Чи схожий дохід з банку на переказ своїх коштів (з банки або з іншої своєї картки). */
export function looksInternalIncome(t: Transaction): boolean {
  if (t.type !== 'income' || !t.importKey?.startsWith('mono:')) return false;
  const note = t.note ?? '';
  return JAR_OUT.test(note) || OWN_WORDS.test(note);
}

/**
 * Позначає банківські доходи-перекази своїх коштів як `internal`. Не чіпає операції,
 * де користувач уже вирішив сам (`internal: false`). Повертає null, якщо нічого не змінилось.
 */
export function flagInternal(transactions: Transaction[]): Transaction[] | null {
  let changed = false;
  const out = transactions.map((t) => {
    if (t.internal !== undefined || !looksInternalIncome(t)) return t;
    changed = true;
    return { ...t, internal: true };
  });
  return changed ? out : null;
}
