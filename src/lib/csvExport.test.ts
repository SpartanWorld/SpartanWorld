import { describe, expect, it } from 'vitest';
import { parseCsv } from './csvImport';
import { EMPTY_FILTER, matchesFilter, transactionsToCsv } from './csvExport';
import { createInitialData } from './store';
import type { Transaction } from './types';

const tx: Transaction[] = [
  { id: '1', type: 'expense', accountId: 'card', amount: 123450, categoryId: 'cat-1', date: '2026-12-02', note: 'Сільпо; акція "1+1"' },
  { id: '2', type: 'income', accountId: 'card', amount: 3000000, categoryId: 'cat-10', date: '2026-12-01' },
  { id: '3', type: 'transfer', accountId: 'card', toAccountId: 'cash', amount: 50000, date: '2026-12-03' },
  { id: '4', type: 'expense', accountId: 'cash', amount: 7, date: '2026-12-04' },
];

describe('transactionsToCsv', () => {
  it('produces Excel-friendly CSV that our own parser can read back', () => {
    const csv = transactionsToCsv(createInitialData(), tx);
    expect(csv.startsWith('﻿Дата;Тип;')).toBe(true);
    const rows = parseCsv(csv);
    expect(rows).toEqual([
      ['Дата', 'Тип', 'Рахунок', 'Категорія', 'Сума', 'Валюта', 'Нотатка'],
      ['2026-12-02', 'Витрата', 'Картка', 'Продукти', '-1234,50', 'UAH', 'Сільпо; акція "1+1"'],
      ['2026-12-01', 'Дохід', 'Картка', 'Зарплата', '30000,00', 'UAH', ''],
      ['2026-12-03', 'Переказ', 'Картка', '→ Готівка', '-500,00', 'UAH', ''],
      ['2026-12-04', 'Витрата', 'Готівка', '', '-0,07', 'UAH', ''],
    ]);
  });
});

describe('matchesFilter', () => {
  it('filters by type, account (incl. transfer target) and category', () => {
    const ids = (f: Partial<typeof EMPTY_FILTER>) => tx.filter((t) => matchesFilter(t, { ...EMPTY_FILTER, ...f })).map((t) => t.id);
    expect(ids({})).toEqual(['1', '2', '3', '4']);
    expect(ids({ type: 'expense' })).toEqual(['1', '4']);
    expect(ids({ accountId: 'cash' })).toEqual(['3', '4']);
    expect(ids({ categoryId: 'cat-1' })).toEqual(['1']);
    expect(ids({ categoryId: 'none' })).toEqual(['4']);
  });
});
