import { describe, expect, it } from 'vitest';
import { accountBalance } from '../finance';
import { createInitialData, reducer } from '../store';
import type { MonoAccount, MonoStatementItem } from './api';
import { CASH_CATEGORY, itemsToTransactions, jarsToGoals, knownMonoIds, monoAccountName, newLocalAccount, ownBalance } from './importer';

const black: MonoAccount = {
  id: 'acc-black',
  balance: 1_050_000,
  creditLimit: 1_000_000,
  currencyCode: 980,
  type: 'black',
  maskedPan: ['537541******1234'],
};
const white: MonoAccount = { id: 'acc-white', balance: 20_000, creditLimit: 0, currencyCode: 980, type: 'white', maskedPan: ['444111******9876'] };
const usd: MonoAccount = { id: 'acc-usd', balance: 5000, creditLimit: 0, currencyCode: 840, type: 'black', maskedPan: [] };

const t = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
const item = (id: string, amount: number, mcc = 0, time = t('2026-12-05T12:00:00')): MonoStatementItem => ({
  id,
  time,
  description: `op ${id}`,
  mcc,
  amount,
});

function setup() {
  let data = createInitialData();
  data = reducer(data, { type: 'mono/apply', accounts: [newLocalAccount(black)!, newLocalAccount(white)!], transactions: [] });
  return data;
}

describe('monobank importer', () => {
  it('names accounts and counts own money without credit limit', () => {
    expect(monoAccountName(black)).toBe('Mono Чорна ••1234');
    expect(monoAccountName(usd)).toBe('Mono Чорна USD');
    expect(ownBalance(black)).toBe(50_000);
    expect(newLocalAccount({ ...usd, currencyCode: 985 })).toBeNull();
  });

  it('maps items to transactions with MCC categories, cash withdrawals and jars', () => {
    let data = setup();
    data = reducer(data, { type: 'category/upsert', category: { id: 'sv', name: 'Відкладення', kind: 'expense', color: '#000' } });
    const acc = data.accounts.find((a) => a.id === 'mono-acc-black')!;
    const txs = itemsToTransactions(
      [item('1', -25_000, 5411), item('2', 1_000_000), item('3', -50_000, 6011), item('4', -1000, 4829), { ...item('5', -3000, 4829), description: 'На банку «Відпустка»' }],
      acc,
      data.categories,
    );
    expect(txs.map((x) => x.type)).toEqual(['expense', 'income', 'expense', 'expense', 'expense']);
    const groceries = data.categories.find((c) => c.name === 'Продукти')!;
    expect(txs[0]).toMatchObject({ id: 'mono-1', amount: 25_000, categoryId: groceries.id, date: '2026-12-05', note: 'op 1' });
    expect(txs[2]).toMatchObject({ categoryId: CASH_CATEGORY.id, amount: 50_000 });
    expect(txs[3].categoryId).toBeUndefined();
    expect(txs[4].categoryId).toBe('sv');
    const applied = reducer(data, { type: 'mono/apply', transactions: txs });
    expect(applied.categories.some((c) => c.id === CASH_CATEGORY.id)).toBe(true);
  });

  it('converts old cash transfers into expenses', () => {
    let data = setup();
    data = { ...data, transactions: [{ id: 'mono-9', type: 'transfer', accountId: 'mono-acc-black', toAccountId: 'cash', amount: 500, date: '2026-12-01', importKey: 'mono:9' }] };
    const fixed = reducer(data, { type: 'mono/apply', transactions: [] });
    expect(fixed.transactions[0]).toMatchObject({ type: 'expense', categoryId: CASH_CATEGORY.id });
    expect(fixed.transactions[0].toAccountId).toBeUndefined();
    expect(accountBalance(fixed.accounts.find((a) => a.id === 'cash')!, fixed.transactions)).toBe(0);
    expect(reducer(fixed, { type: 'mono/apply', transactions: [] })).toBe(fixed);
  });

  it('turns jars into goals and updates them', () => {
    const data = setup();
    const goals = jarsToGoals([{ id: 'j1', title: 'Відпустка', currencyCode: 980, balance: 150_000, goal: 500_000 }, { id: 'j2', title: 'USD', currencyCode: 840, balance: 1000, goal: null }], [], 41.5);
    expect(goals).toHaveLength(2);
    expect(goals[1]).toMatchObject({ saved: 41_500, target: 41_500, monoJarId: 'j2' });
    const withGoals = reducer(data, { type: 'mono/apply', transactions: [], goals });
    expect(withGoals.goals?.map((g) => g.id)).toEqual(['jar-j1', 'jar-j2']);
    const updated = jarsToGoals([{ id: 'j1', title: 'Відпустка', currencyCode: 980, balance: 200_000, goal: 500_000 }], withGoals.goals!);
    const after = reducer(withGoals, { type: 'mono/apply', transactions: [], goals: updated });
    expect(after.goals?.find((g) => g.id === 'jar-j1')?.saved).toBe(200_000);
    expect(reducer(after, { type: 'mono/apply', transactions: [], goals: updated })).toBe(after);
  });

  it('does not duplicate on repeated import and respects deleted operations', () => {
    let data = setup();
    const acc = data.accounts.find((a) => a.id === 'mono-acc-black')!;
    const batch = itemsToTransactions([item('1', -100), item('2', -200)], acc, data.categories);
    data = reducer(data, { type: 'mono/apply', transactions: batch });
    data = reducer(data, { type: 'transaction/delete', id: 'mono-2' });
    const again = reducer(data, { type: 'mono/apply', transactions: batch });
    expect(again.transactions.map((x) => x.id)).toEqual(['mono-1']);
    expect(again).toBe(data);
  });

  it('pairs transfers between own cards', () => {
    let data = setup();
    const b = data.accounts.find((a) => a.id === 'mono-acc-black')!;
    const w = data.accounts.find((a) => a.id === 'mono-acc-white')!;
    data = reducer(data, { type: 'mono/apply', transactions: itemsToTransactions([item('out', -30_000)], b, data.categories) });
    data = reducer(data, { type: 'mono/apply', transactions: itemsToTransactions([item('in', 30_000)], w, data.categories) });
    expect(data.transactions).toHaveLength(1);
    expect(data.transactions[0]).toMatchObject({ type: 'transfer', accountId: b.id, toAccountId: w.id, amount: 30_000 });
    expect(knownMonoIds(data)).toEqual(new Set(['out', 'in']));
    // Повторний імпорт доходу не повертає його.
    const again = reducer(data, { type: 'mono/apply', transactions: itemsToTransactions([item('in', 30_000)], w, data.categories) });
    expect(again.transactions).toHaveLength(1);
  });

  it('aligns account balance with the bank', () => {
    let data = setup();
    const acc = data.accounts.find((a) => a.id === 'mono-acc-black')!;
    data = reducer(data, {
      type: 'mono/apply',
      transactions: itemsToTransactions([item('1', -10_000), item('2', 4000)], acc, data.categories),
      balances: { [acc.id]: ownBalance(black) },
    });
    const updated = data.accounts.find((a) => a.id === acc.id)!;
    expect(accountBalance(updated, data.transactions)).toBe(50_000);
    const same = reducer(data, { type: 'mono/apply', transactions: [], balances: { [acc.id]: 50_000 } });
    expect(same).toBe(data);
  });
});
