import { describe, expect, it } from 'vitest';
import { findSuspects, fixSuspect } from './duplicates';
import type { Account, Transaction } from './types';

const accounts: Account[] = [
  { id: 'black', name: 'Чорна', currency: 'UAH', initialBalance: 0, monoId: 'm1' },
  { id: 'fop', name: 'ФОП', currency: 'UAH', initialBalance: 0, monoId: 'm2' },
  { id: 'table', name: 'Таблиця', currency: 'UAH', initialBalance: 0, archived: true },
];
const tx = (id: string, type: 'income' | 'expense', accountId: string, amount: number, date: string, mono = true): Transaction => ({
  id, type, accountId, amount, date, ...(mono ? { importKey: `mono:${id}` } : {}),
});

describe('перевірка задвоєнь', () => {
  it('рядок з таблиці + та сама операція з банку — копія, залишаємо банківську', () => {
    const s = findSuspects({ accounts, transactions: [tx('t1', 'expense', 'table', 50000, '2026-11-05', false), tx('m1', 'expense', 'black', 50000, '2026-11-06')] });
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kind: 'copy', a: { id: 'm1' }, b: { id: 't1' } });
    expect(fixSuspect(s[0])).toEqual({ upsert: [], remove: ['t1'] });
  });

  it('дві однакові банківські покупки не чіпаємо', () => {
    expect(findSuspects({ accounts, transactions: [tx('a', 'expense', 'black', 6000, '2026-11-05'), tx('b', 'expense', 'black', 6000, '2026-11-05')] })).toEqual([]);
  });

  it('витрата з ФОП + дохід на Чорну — переказ', () => {
    const s = findSuspects({ accounts, transactions: [tx('e', 'expense', 'fop', 1000000, '2026-12-01'), tx('i', 'income', 'black', 1000000, '2026-12-01')] });
    expect(s[0]).toMatchObject({ kind: 'transfer' });
    const r = fixSuspect(s[0]);
    expect(r.remove).toEqual(['i']);
    expect(r.upsert[0]).toMatchObject({ id: 'e', type: 'transfer', accountId: 'fop', toAccountId: 'black', importKey: 'mono:e+i' });
  });

  it('різні дні (>1) — не пара', () => {
    expect(findSuspects({ accounts, transactions: [tx('e', 'expense', 'fop', 100, '2026-12-01'), tx('i', 'income', 'black', 100, '2026-12-05')] })).toEqual([]);
  });
});
