import { received } from './inflowSplit';
import { expandSplits, monthOf } from './finance';
import type { Cents, FinanceData, TaxSettings, Transaction } from './types';

export type { TaxSettings };

export const DEFAULT_TAX: TaxSettings = { group: 3, rate3: 0.05 };

/** Державні показники на рік (у копійках). 2027 — за проєктом бюджету, уточнюється після ухвалення. */
export interface YearParams {
  minWage: Cents;
  /** Прожитковий мінімум для працездатних осіб (база ЄП 1 групи). */
  subsistence: Cents;
  draft?: boolean;
}

export const YEAR_PARAMS: Record<number, YearParams> = {
  2025: { minWage: 800_000, subsistence: 302_800 },
  2026: { minWage: 864_700, subsistence: 332_800 },
  2027: { minWage: 954_600, subsistence: 369_100, draft: true },
};

export function paramsFor(year: number): YearParams {
  if (YEAR_PARAMS[year]) return YEAR_PARAMS[year];
  const years = Object.keys(YEAR_PARAMS).map(Number).sort((a, b) => a - b);
  return { ...YEAR_PARAMS[year < years[0] ? years[0] : years[years.length - 1]], draft: true };
}

/** Граничний дохід групи за рік: 167 / 834 / 1167 мінімальних зарплат. */
export function groupLimit(group: TaxSettings['group'], year: number): Cents {
  const k = group === 1 ? 167 : group === 2 ? 834 : 1167;
  return k * paramsFor(year).minWage;
}

/** Мінімальний ЄСВ на місяць: 22 % мінімальної зарплати. */
export const esvMonthly = (year: number): Cents => Math.round(paramsFor(year).minWage * 0.22);

export interface MonthTax {
  month: string;
  income: Cents;
  ep: Cents;
  vz: Cents;
  esv: Cents;
}

/** Нарахування за місяць. */
export function monthTax(settings: TaxSettings, month: string, income: Cents): MonthTax {
  const year = Number(month.slice(0, 4));
  const p = paramsFor(year);
  let ep: Cents;
  let vz: Cents;
  if (settings.group === 3) {
    ep = Math.round(income * settings.rate3);
    vz = Math.round(income * 0.01);
  } else {
    ep = settings.group === 1 ? Math.round(p.subsistence * 0.1) : Math.round(p.minWage * 0.2);
    vz = Math.round(p.minWage * 0.1);
  }
  return { month, income, ep, vz, esv: esvMonthly(year) };
}

export function fopAccountIds(data: FinanceData, settings: TaxSettings): Set<string> {
  if (settings.accountIds?.length) return new Set(settings.accountIds);
  return new Set(data.accounts.filter((a) => /фоп/i.test(a.name)).map((a) => a.id));
}

/** Одна сума, що входить у дохід ФОП. */
export interface FopIncomeItem {
  id: string;
  month: string;
  date?: string;
  label: string;
  /** ₴ */
  amount: Cents;
  /** Звідки: ручні «Надходження» чи операція з рахунку. */
  source: 'inflow' | 'transaction';
}

/**
 * З чого складається дохід ФОП: операції «дохід» на рахунках ФОП (без переказів між своїми рахунками),
 * а для місяців, де є оплачені «Надходження» з позначкою ФОП, — саме вони: вони точніші за банк.
 */
export function fopIncomeItems(data: FinanceData, settings: TaxSettings): FopIncomeItem[] {
  const ids = fopAccountIds(data, settings);
  const currency = new Map(data.accounts.map((a) => [a.id, a.currency]));
  // Валютний дохід — у гривні за поточним курсом НБУ (наближено; без курсу не враховується).
  const rate = (c: string | undefined) => (c === 'UAH' ? 1 : c === 'USD' ? data.rates?.USD : c === 'EUR' ? data.rates?.EUR : undefined);
  const manual: FopIncomeItem[] = [];
  for (const x of data.inflows ?? []) {
    const amount = received(x);
    if (!amount || !/^(fop|фоп)$/i.test(x.source ?? '')) continue;
    manual.push({ id: x.id, month: x.date ? monthOf(x.date) : x.month, date: x.date, label: x.client, amount, source: 'inflow' });
  }
  const manualMonths = new Set(manual.map((x) => x.month));
  const bank: FopIncomeItem[] = [];
  for (const t of data.transactions) {
    // Перекази своїх і скасування покупок не оподатковуються; рекламний бюджет клієнта в складі платежу — так.
    if (t.type !== 'income' || t.internal || !ids.has(t.accountId) || manualMonths.has(monthOf(t.date))) continue;
    const r = rate(currency.get(t.accountId));
    if (!r) continue;
    bank.push({ id: t.id, month: monthOf(t.date), date: t.date, label: t.note || 'Без опису', amount: Math.round(t.amount * r), source: 'transaction' });
  }
  return [...manual, ...bank].sort((a, b) => (a.date ?? a.month).localeCompare(b.date ?? b.month));
}

/** Доходи ФОП за місяцями. */
export function fopIncomeByMonth(data: FinanceData, settings: TaxSettings): Map<string, Cents> {
  const result = new Map<string, Cents>();
  for (const x of fopIncomeItems(data, settings)) result.set(x.month, (result.get(x.month) ?? 0) + x.amount);
  return result;
}

export type TaxKind = 'ep' | 'vz' | 'esv' | 'other';

// \b у JS не працює з кирилицею, тому межі слова задаємо вручну.
const L = 'а-яіїєґʼ\'a-z0-9';
const word = (w: string) => new RegExp(`(^|[^${L}])${w}($|[^${L}])`, 'i');
const EP = word('єп');
const VZ = word('вз');
const DIIA = word('дія');
const TAX_WORDS = /(єдин[а-яіїєґ]* подат|єсв|єдин[а-яіїєґ]* внес|військов|податк|податок|дпс|казначейств)/i;

/** Чи схожа витрата на сплату податку (категорія «Податки» або характерні слова в описі). */
export function isTaxPayment(t: Transaction, taxCategoryIds: Set<string>): boolean {
  if (t.type !== 'expense') return false;
  if (t.categoryId && taxCategoryIds.has(t.categoryId)) return true;
  return !!t.note && (TAX_WORDS.test(t.note) || EP.test(t.note) || VZ.test(t.note) || DIIA.test(t.note));
}

/** До якого податку належить сплата; комісії та невідоме — «інше». */
export function taxKind(note: string | undefined): TaxKind {
  const s = (note ?? '').toLowerCase();
  if (/комісі/.test(s)) return 'other';
  if (/єсв|єдин[а-яіїєґ]* внес/.test(s)) return 'esv';
  if (/військов/.test(s) || VZ.test(s)) return 'vz';
  if (/єдин[а-яіїєґ]* подат/.test(s) || EP.test(s)) return 'ep';
  return 'other';
}

export interface TaxPaid {
  ep: Cents;
  vz: Cents;
  esv: Cents;
  other: Cents;
  total: Cents;
  items: Transaction[];
}

/** Фактичні сплати податків за період [from, to] (дати YYYY-MM-DD включно). */
export function taxPaid(data: FinanceData, from: string, to: string): TaxPaid {
  const cats = new Set(data.categories.filter((c) => /податк/i.test(c.name)).map((c) => c.id));
  const items = expandSplits(data.transactions)
    .filter((t) => t.date >= from && t.date <= to && isTaxPayment(t, cats))
    .sort((a, b) => b.date.localeCompare(a.date));
  const paid: TaxPaid = { ep: 0, vz: 0, esv: 0, other: 0, total: 0, items };
  for (const t of items) {
    paid[taxKind(t.note)] += t.amount;
    paid.total += t.amount;
  }
  return paid;
}

export interface QuarterTax {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  months: MonthTax[];
  income: Cents;
  ep: Cents;
  vz: Cents;
  esv: Cents;
  /** Крайній строк сплати ЄП і ВЗ (3 група: 50 днів після кварталу). */
  payBy: string;
  /** Крайній строк ЄСВ: 20 число місяця після кварталу. */
  esvBy: string;
  /** Подати декларацію: 40 днів після кварталу. */
  declareBy: string;
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Розрахунок по кварталах року. */
export function yearTax(data: FinanceData, settings: TaxSettings, year: number): QuarterTax[] {
  const income = fopIncomeByMonth(data, settings);
  const quarters: QuarterTax[] = [];
  for (let q = 1 as 1 | 2 | 3 | 4; q <= 4; q = (q + 1) as 1 | 2 | 3 | 4) {
    const months = [0, 1, 2].map((i) => {
      const m = `${year}-${String((q - 1) * 3 + i + 1).padStart(2, '0')}`;
      return monthTax(settings, m, income.get(m) ?? 0);
    });
    const end = new Date(year, q * 3, 0);
    quarters.push({
      year,
      quarter: q,
      months,
      income: months.reduce((s, m) => s + m.income, 0),
      ep: months.reduce((s, m) => s + m.ep, 0),
      vz: months.reduce((s, m) => s + m.vz, 0),
      esv: months.reduce((s, m) => s + m.esv, 0),
      payBy: iso(addDays(end, 50)),
      esvBy: iso(new Date(year, q * 3, 20)),
      declareBy: iso(addDays(end, 40)),
    });
    if (q === 4) break;
  }
  return quarters;
}

/** Рядки плану «Податки» на місяць: ЄП, ЄСВ, ВЗ. Для майбутнього місяця — за доходом останнього місяця з доходом. */
export function planTaxes(data: FinanceData, settings: TaxSettings, month: string): MonthTax {
  const income = fopIncomeByMonth(data, settings);
  let base = income.get(month);
  if (base === undefined) {
    const past = [...income.keys()].filter((m) => m < month).sort();
    base = past.length ? income.get(past[past.length - 1])! : 0;
  }
  return monthTax(settings, month, base);
}
