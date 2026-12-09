import { describe, expect, it } from 'vitest';
import { applyRules, matchRule, merchantOf } from './rules';
import { createInitialData, reducer } from './store';
import type { Category, CategoryRule, Transaction } from './types';

const cats: Category[] = [
  { id: 'food', name: 'Продукти', kind: 'expense', color: '', icon: '' },
  { id: 'taxi', name: 'Таксі', kind: 'expense', color: '', icon: '' },
  { id: 'work', name: 'Клієнти', kind: 'income', color: '', icon: '' },
];
const rules: CategoryRule[] = [
  { id: 'r1', match: 'Сільпо', categoryId: 'food' },
  { id: 'r2', match: 'bolt', categoryId: 'taxi' },
  { id: 'r3', match: 'Bolt Food', categoryId: 'food' },
  { id: 'r4', match: 'Upwork', categoryId: 'work' },
];
const tx = (note: string, type: Transaction['type'] = 'expense'): Transaction => ({ id: note, type, accountId: 'a', amount: 1, date: '2026-12-01', note });

describe('правила автокатегорій', () => {
  it('регістр не важливий, довший збіг перемагає, тип має збігатися', () => {
    expect(matchRule(tx('СІЛЬПО Київ'), rules, cats)?.categoryId).toBe('food');
    expect(matchRule(tx('Bolt'), rules, cats)?.categoryId).toBe('taxi');
    expect(matchRule(tx('Bolt Food Kyiv'), rules, cats)?.categoryId).toBe('food');
    expect(matchRule(tx('Upwork payout', 'income'), rules, cats)?.categoryId).toBe('work');
    expect(matchRule(tx('Upwork fee'), rules, cats)).toBeUndefined();
  });

  it('не чіпає операції без змін', () => {
    const list = [tx('АТБ'), { ...tx('Сільпо'), categoryId: 'food' }];
    expect(applyRules(list, rules, cats)).toEqual(list);
    expect(applyRules(list, rules, cats)[0]).toBe(list[0]);
  });

  it('merchantOf відкидає коментар', () => {
    expect(merchantOf('Сільпо · на свято')).toBe('Сільпо');
  });

  it('імпорт одразу ставить категорію за правилом', () => {
    let d = createInitialData();
    d = { ...d, categories: [...d.categories, ...cats], rules };
    d = reducer(d, { type: 'transactions/import', transactions: [tx('Сільпо 123')] });
    expect(d.transactions[0].categoryId).toBe('food');
  });
});
