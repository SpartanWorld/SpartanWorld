import { describe, expect, it } from 'vitest';
import { monthSummary, statsView } from './finance';
import { flagInternal, looksInternalIncome } from './transfers';
import type { Account, Transaction } from './types';

const accounts: Account[] = [{ id: 'black', name: 'Чорна', currency: 'UAH', initialBalance: 0, monoId: 'm1' }];
const inc = (id: string, note: string, extra: Partial<Transaction> = {}): Transaction => ({
  id, type: 'income', accountId: 'black', amount: 100000, date: '2026-12-05', note, importKey: `mono:${id}`, ...extra,
});

describe('перекази своїх коштів', () => {
  it('зняття з банки і переказ зі своєї картки — не дохід', () => {
    expect(looksInternalIncome(inc('a', 'З банки «Відпустка»'))).toBe(true);
    expect(looksInternalIncome(inc('b', 'З чорної картки'))).toBe(true);
    expect(looksInternalIncome(inc('c', 'Від: Олена К.'))).toBe(false);
    expect(looksInternalIncome(inc('d', 'Часткове зняття з банки «Авто»'))).toBe(true);
    expect(looksInternalIncome(inc('e', 'Скасування. Bolt'))).toBe(true);
    expect(looksInternalIncome(inc('f', 'Повернення коштів · Каса'))).toBe(true);
    expect(looksInternalIncome(inc('g', 'Від: ПриватБанку'))).toBe(false);
  });

  it('flagInternal не чіпає рішення користувача', () => {
    const out = flagInternal([inc('a', 'З банки «Авто»'), inc('b', 'З банки «Авто»', { internal: false }), inc('c', 'Оплата від клієнта')])!;
    expect(out.map((t) => t.internal)).toEqual([true, false, undefined]);
    expect(flagInternal(out)).toBeNull();
  });

  it('statsView прибирає internal із доходів', () => {
    const data = { accounts, transactions: [inc('a', 'Клієнт'), inc('b', 'З банки', { internal: true })] };
    const s = monthSummary(statsView(data), '2026-12');
    expect(s.find((x) => x.currency === 'UAH')?.income).toBe(100000);
    expect(statsView({ accounts, transactions: [inc('a', 'Клієнт')] }).transactions[0].type).toBe('income');
  });

  it('повернення покупки: не дохід, і сама покупка не витрата', () => {
    const buy: Transaction = { id: 'x', type: 'expense', accountId: 'black', amount: 25000, date: '2026-12-01', note: 'Bolt', importKey: 'mono:x' };
    const back = inc('y', 'Bolt', { amount: 25000, date: '2026-12-02' });
    const other: Transaction = { ...buy, id: 'z', note: 'Сільпо' };
    const out = flagInternal([buy, back, other])!;
    expect(out.map((t) => t.internal)).toEqual([true, true, undefined]);
    expect(out[0].refundOf).toBe('y');
    expect(flagInternal(out)).toBeNull();
  });
});

describe('частина платежу — не мій дохід', () => {
  it('рекламний бюджет клієнта не рахується доходом, але податок — з усієї суми', async () => {
    const { fopIncomeByMonth, DEFAULT_TAX } = await import('./tax');
    const pay = inc('kgc', 'БО КГЦ', {
      amount: 6382989,
      splits: [
        { amount: 1082989, note: 'Моя оплата' },
        { amount: 5300000, note: 'Рекламний бюджет клієнта', internal: true },
      ],
    });
    const data = { accounts, transactions: [pay] };
    expect(monthSummary(statsView(data), '2026-12').find((x) => x.currency === 'UAH')?.income).toBe(1082989);
    const fop = fopIncomeByMonth({ ...data, categories: [], budgets: [], version: 1 } as never, { ...DEFAULT_TAX, accountIds: ['black'] } as never);
    expect(fop.get('2026-12')).toBe(6382989);
  });
});

describe('доходи з «Надходжень»', () => {
  const inflows = [
    { id: 'i1', month: '2026-10', client: 'КГЦ', amount: 1000000, currency: 'UAH' as const, fact: 1000000, paid: true },
    { id: 'i2', month: '2026-10', client: 'Dental', amount: 500000, currency: 'UAH' as const },
  ];
  const bank = [inc('a', 'БО КГЦ', { amount: 6382989, date: '2026-10-04' }), inc('b', 'Клієнт', { amount: 300000, date: '2026-11-04' })];
  it('за місяць із фактом доходом є оплати клієнтів, а не зарахування на рахунки', () => {
    const s = statsView({ accounts, transactions: bank, inflows });
    expect(monthSummary(s, '2026-10').find((x) => x.currency === 'UAH')?.income).toBe(1000000);
    expect(monthSummary(s, '2026-11').find((x) => x.currency === 'UAH')?.income).toBe(300000);
  });
  it('можна рахувати з банку', () => {
    const s = statsView({ accounts, transactions: bank, inflows, incomeSource: 'bank' as const });
    expect(monthSummary(s, '2026-10').find((x) => x.currency === 'UAH')?.income).toBe(6382989);
  });
});
