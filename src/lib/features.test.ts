import { describe, expect, it } from 'vitest';
import { buildImport, categoryNameForMcc, detectColumns, parseCsv, parseDate, parseSignedAmount } from './csvImport';
import { monthlyTrend } from './finance';
import { parseNbuRates, ratesAreStale, toUAH, totalInUAH } from './rates';
import { createInitialData, reducer } from './store';
import type { Account, ExchangeRates } from './types';

const MONO_CSV = `﻿"Дата i час операції","Деталі операції",MCC,"Сума в валюті картки (UAH)","Сума в валюті операції",Валюта,Курс,"Сума комісій (UAH)","Сума кешбеку (UAH)","Залишок після операції"
"05.12.2026 18:20:11","Сільпо",5411,-1234.50,-1234.50,UAH,—,—,12.34,10000.00
"05.12.2026 13:02:00","Uber, Київ",4121,-180.00,-180.00,UAH,—,—,—,8765.50
"01.12.2026 09:00:00","Зарплата від ТОВ ""Ромашка""",4829,30000.00,30000.00,UAH,—,—,—,38765.50
"02.12.2026 10:00:00","Невідомо",1234,-50.00,-50.00,UAH,—,—,—,38715.50
"битий рядок",,,abc,,,,,,
`;

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, commas inside fields and BOM', () => {
    const rows = parseCsv(MONO_CSV);
    expect(rows).toHaveLength(6);
    expect(rows[0][0]).toBe('Дата i час операції');
    expect(rows[2][1]).toBe('Uber, Київ');
    expect(rows[3][1]).toBe('Зарплата від ТОВ "Ромашка"');
  });
  it('detects semicolon delimiter', () => {
    expect(parseCsv('Дата;Сума;Опис\n01.12.2026;-10,5;кава\n')).toEqual([
      ['Дата', 'Сума', 'Опис'],
      ['01.12.2026', '-10,5', 'кава'],
    ]);
  });
});

describe('field parsers', () => {
  it('parses dates', () => {
    expect(parseDate('05.12.2026 18:20:11')).toBe('2026-12-05');
    expect(parseDate('2026-12-05')).toBe('2026-12-05');
    expect(parseDate('5/1/26')).toBe('2026-01-05');
    expect(parseDate('вчора')).toBeNull();
  });
  it('parses signed amounts', () => {
    expect(parseSignedAmount('-1 234,50')).toBe(-123450);
    expect(parseSignedAmount('30000.00')).toBe(3000000);
    expect(parseSignedAmount('—')).toBeNull();
  });
  it('maps MCC codes', () => {
    expect(categoryNameForMcc(5411)).toBe('Продукти');
    expect(categoryNameForMcc(4121)).toBe('Транспорт');
    expect(categoryNameForMcc(1234)).toBeUndefined();
  });
  it('prefers the card-currency amount column', () => {
    const cols = detectColumns(parseCsv(MONO_CSV)[0]);
    expect(cols).toEqual({ date: 0, description: 1, mcc: 2, amount: 3 });
    expect(detectColumns(['foo', 'bar'])).toBeNull();
  });
});

describe('buildImport', () => {
  let n = 0;
  const makeId = () => `id${++n}`;

  it('creates transactions with categories and skips duplicates on re-import', () => {
    const data = createInitialData();
    const rows = parseCsv(MONO_CSV);
    const first = buildImport(rows, 'card', data.categories, data.transactions, makeId)!;
    expect(first.invalid).toBe(1);
    expect(first.transactions).toHaveLength(4);
    const [food, taxi, salary, unknown] = first.transactions;
    expect(food).toMatchObject({ type: 'expense', amount: 123450, date: '2026-12-05', note: 'Сільпо' });
    expect(data.categories.find((c) => c.id === food.categoryId)?.name).toBe('Продукти');
    expect(data.categories.find((c) => c.id === taxi.categoryId)?.name).toBe('Транспорт');
    expect(salary).toMatchObject({ type: 'income', amount: 3000000 });
    expect(salary.categoryId).toBeUndefined();
    expect(unknown.categoryId).toBeUndefined();

    const after = reducer(data, { type: 'transactions/import', transactions: first.transactions });
    const second = buildImport(rows, 'card', after.categories, after.transactions, makeId)!;
    expect(second.transactions).toHaveLength(0);
    expect(second.duplicates).toBe(4);
  });

  it('returns null for unrecognised files', () => {
    expect(buildImport(parseCsv('a,b\n1,2'), 'card', [], [], makeId)).toBeNull();
  });
});

describe('rates', () => {
  const rates: ExchangeRates = { USD: 41.5, EUR: 44.25, date: '2026-12-07', source: 'nbu' };

  it('parses the NBU response', () => {
    const json = [
      { r030: 840, txt: 'Долар США', rate: 41.5, cc: 'USD', exchangedate: '07.12.2026' },
      { r030: 978, txt: 'Євро', rate: 44.25, cc: 'EUR', exchangedate: '07.12.2026' },
    ];
    expect(parseNbuRates(json)).toEqual(rates);
    expect(parseNbuRates({})).toBeNull();
    expect(parseNbuRates([json[0]])).toBeNull();
  });

  it('converts to UAH', () => {
    expect(toUAH(10_000, 'USD', rates)).toBe(415_000);
    expect(toUAH(10_000, 'UAH', undefined)).toBe(10_000);
    expect(toUAH(10_000, 'EUR', undefined)).toBeNull();
  });

  it('totals balances across currencies', () => {
    const accounts: Account[] = [
      { id: 'a', name: 'A', currency: 'UAH', initialBalance: 100_000 },
      { id: 'b', name: 'B', currency: 'USD', initialBalance: 10_000 },
    ];
    expect(totalInUAH(accounts, [], rates)).toBe(515_000);
    expect(totalInUAH(accounts, [], undefined)).toBeNull();
  });

  it('knows when rates are stale', () => {
    expect(ratesAreStale(undefined, '2026-12-07')).toBe(true);
    expect(ratesAreStale({ ...rates, RON: 9.4 }, '2026-12-07')).toBe(false);
    // Старий запис без лея оновлюємо один раз.
    expect(ratesAreStale(rates, '2026-12-07')).toBe(true);
    expect(ratesAreStale({ ...rates, RON: 9.4 }, '2026-12-08')).toBe(true);
    expect(ratesAreStale({ ...rates, source: 'manual' }, '2027-01-01')).toBe(false);
  });
});

describe('monthlyTrend', () => {
  it('returns one point per month, oldest first, UAH only, without transfers', () => {
    const data = createInitialData();
    data.accounts.push({ id: 'usd', name: 'USD', currency: 'USD', initialBalance: 0 });
    data.transactions = [
      { id: '1', type: 'income', accountId: 'card', amount: 1000, date: '2026-12-01' },
      { id: '2', type: 'expense', accountId: 'card', amount: 300, date: '2026-12-02' },
      { id: '3', type: 'expense', accountId: 'cash', amount: 200, date: '2026-10-15' },
      { id: '4', type: 'expense', accountId: 'usd', amount: 999, date: '2026-12-02' },
      { id: '5', type: 'transfer', accountId: 'card', toAccountId: 'cash', amount: 500, date: '2026-12-03' },
      { id: '6', type: 'expense', accountId: 'card', amount: 777, date: '2026-06-30' },
    ];
    expect(monthlyTrend(data, '2026-12', 3)).toEqual([
      { month: '2026-10', income: 0, expense: 200 },
      { month: '2026-11', income: 0, expense: 0 },
      { month: '2026-12', income: 1000, expense: 300 },
    ]);
  });
});

describe('formatting and structure', () => {
  it('formats money with ₴ and hides zero kopecks', async () => {
    const { formatMoney, formatSigned } = await import('./finance');
    const nb = (s: string) => s.replace(/\s/g, ' ');
    expect(nb(formatMoney(840_000))).toBe('8 400 ₴');
    expect(nb(formatMoney(123_450))).toBe('1 234,50 ₴');
    expect(nb(formatSigned(4_800_000))).toBe('+48 000 ₴');
    expect(nb(formatSigned(-2_640_000))).toBe('−26 400 ₴');
  });

  it('groups small categories into «Інше»', async () => {
    const { expenseStructure } = await import('./finance');
    const data = createInitialData();
    const amounts = [500, 300, 200, 100, 50];
    data.transactions = amounts.map((amount, i) => ({
      id: String(i),
      type: 'expense' as const,
      accountId: 'card',
      amount,
      categoryId: `cat-${i + 1}`,
      date: '2026-12-01',
    }));
    const s = expenseStructure(data, '2026-12', 3);
    expect(s.map((x) => [x.name, x.total])).toEqual([
      ['Продукти', 500],
      ['Кафе та ресторани', 300],
      ['Транспорт', 200],
      ['Інше', 150],
    ]);
    expect(s.reduce((a, x) => a + x.share, 0)).toBeCloseTo(1);
    // 4 категорії при top=3 — показуємо всі, без «Інше»
    data.transactions.pop();
    expect(expenseStructure(data, '2026-12', 3).map((x) => x.name)).not.toContain('Інше');
  });
});
