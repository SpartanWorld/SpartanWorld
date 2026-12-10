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
    expect(looksInternalIncome(inc('d', 'З банки', { importKey: undefined }))).toBe(false);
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
});
