import type { Account, Cents, CurrencyCode, ExchangeRates, Transaction } from './types';
import { accountBalance } from './finance';

export const NBU_URL = 'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json';

/** Розбирає відповідь API НБУ: масив об'єктів { cc, rate, exchangedate: "DD.MM.YYYY" }. */
export function parseNbuRates(json: unknown): ExchangeRates | null {
  if (!Array.isArray(json)) return null;
  const find = (cc: string) =>
    json.find((x): x is { cc: string; rate: number; exchangedate: string } =>
      !!x && typeof x === 'object' && (x as { cc?: unknown }).cc === cc && typeof (x as { rate?: unknown }).rate === 'number',
    );
  const usd = find('USD');
  const eur = find('EUR');
  if (!usd || !eur) return null;
  const ron = find('RON');
  const [d, m, y] = String(usd.exchangedate).split('.');
  const date = y && m && d ? `${y}-${m}-${d}` : '';
  return { USD: usd.rate, EUR: eur.rate, ...(ron ? { RON: ron.rate } : {}), date, source: 'nbu' };
}

export async function fetchNbuRates(fetchImpl: typeof fetch = fetch): Promise<ExchangeRates> {
  const res = await fetchImpl(NBU_URL);
  if (!res.ok) throw new Error(`НБУ відповів ${res.status}`);
  const rates = parseNbuRates(await res.json());
  if (!rates) throw new Error('Неочікуваний формат відповіді НБУ');
  return rates;
}

export function rateOf(currency: CurrencyCode, rates: ExchangeRates | undefined): number | null {
  if (currency === 'UAH') return 1;
  const r = rates?.[currency];
  return typeof r === 'number' && r > 0 ? r : null;
}

/** Переводить суму у гривню за курсом. null, якщо курсу немає. */
export function toUAH(cents: Cents, currency: CurrencyCode, rates: ExchangeRates | undefined): Cents | null {
  const r = rateOf(currency, rates);
  return r === null ? null : Math.round(cents * r);
}

/** Загальний баланс усіх активних рахунків у гривні. null, якщо бракує курсу для якоїсь валюти. */
export function totalInUAH(
  accounts: Account[],
  transactions: Transaction[],
  rates: ExchangeRates | undefined,
): Cents | null {
  let total = 0;
  for (const a of accounts) {
    if (a.archived || a.excludeFromTotal) continue;
    const v = toUAH(accountBalance(a, transactions), a.currency, rates);
    if (v === null) return null;
    total += v;
  }
  return total;
}

export function ratesAreStale(rates: ExchangeRates | undefined, today: string): boolean {
  return !rates || (rates.source === 'nbu' && (rates.date < today || rates.RON === undefined));
}

/** Запаси: сума рахунків, виключених із загального балансу, у гривні (без курсу валюта не враховується). */
export function reservesInUAH(accounts: Account[], transactions: Transaction[], rates: ExchangeRates | undefined): Cents {
  let total = 0;
  for (const a of accounts) {
    if (a.archived || !a.excludeFromTotal) continue;
    total += toUAH(accountBalance(a, transactions), a.currency, rates) ?? 0;
  }
  return total;
}
