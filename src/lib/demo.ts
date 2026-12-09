import { monthOf, shiftMonth, todayISO } from './finance';
import { createInitialData } from './store';
import type { FinanceData, Transaction } from './types';

/** Демо-дані за останні 6 місяців, щоб спробувати застосунок без введення власних операцій. */
export function createDemoData(today = todayISO()): FinanceData {
  const data = createInitialData();
  data.onboarded = true;
  data.accounts = [
    { id: 'card', name: 'Картка', currency: 'UAH', initialBalance: 1_500_000 },
    { id: 'cash', name: 'Готівка', currency: 'UAH', initialBalance: 300_000 },
    { id: 'usd', name: 'Долари', currency: 'USD', initialBalance: 50_000 },
  ];
  const month = monthOf(today);
  const day = Number(today.slice(8, 10));
  let n = 0;
  const tx: Transaction[] = [];
  const add = (m: string, d: number, type: Transaction['type'], amount: number, categoryId: string, note: string, accountId = 'card') => {
    const dd = String(Math.min(d, 28)).padStart(2, '0');
    tx.push({ id: `demo${String(++n).padStart(4, '0')}`, type, accountId, amount: amount * 100, categoryId, date: `${m}-${dd}`, note });
  };
  for (let i = 5; i >= 0; i--) {
    const m = shiftMonth(month, -i);
    const last = i === 0 ? day : 28; // у поточному місяці — лише до сьогодні
    const k = 1 + (i % 3) * 0.08;
    const items: Array<[number, Transaction['type'], number, string, string, string?]> = [
      [1, 'income', 42000, 'cat-10', 'Зарплата'],
      [2, 'expense', Math.round(2900 * k), 'cat-1', 'Сільпо'],
      [3, 'transfer', 2500, '', 'Зняття готівки'],
      [4, 'expense', Math.round(1450 * k), 'cat-3', 'Uklon'],
      [6, 'expense', 3300, 'cat-4', 'Комуналка'],
      [9, 'expense', Math.round(1800 * k), 'cat-1', 'Ринок', 'cash'],
      [12, 'expense', Math.round(1200 * k), 'cat-2', 'Кава і обіди'],
      [15, 'income', 5000 + i * 300, 'cat-11', 'Фриланс'],
      [16, 'expense', Math.round(2600 * k), 'cat-1', 'АТБ'],
      [19, 'expense', Math.round(900 * k), 'cat-6', 'Кіно'],
      [22, 'expense', Math.round(1700 * k), 'cat-2', 'Ресторан'],
      [25, 'expense', 399, 'cat-8', 'Netflix'],
      [27, 'expense', Math.round(650 * k), 'cat-3', 'Метро і таксі'],
    ];
    for (const [d, type, amount, cat, note, acc] of items) if (d <= last) add(m, d, type, amount, cat, note, acc);
    for (const t of tx) if (t.type === 'transfer' && !t.toAccountId) {
      t.toAccountId = 'cash';
      delete t.categoryId;
    }
  }
  data.transactions = tx;
  data.budgets = [
    { categoryId: 'cat-1', limit: 800_000 },
    { categoryId: 'cat-2', limit: 125_000 },
    { categoryId: 'cat-3', limit: 140_000 },
  ];
  data.recurring = [
    { id: 'demo-rec-1', type: 'income', accountId: 'card', categoryId: 'cat-10', amount: 4_200_000, note: 'Зарплата', day: 1, startMonth: month, lastApplied: month },
    { id: 'demo-rec-2', type: 'expense', accountId: 'card', categoryId: 'cat-8', amount: 39_900, note: 'Netflix', day: 25, startMonth: month, lastApplied: day >= 25 ? month : shiftMonth(month, -1) },
  ];
  data.goals = [
    { id: 'demo-goal-1', name: 'Відпустка', target: 3_000_000, saved: 1_200_000, deadline: shiftMonth(month, 6), icon: 'travel', color: '#4f7b8a' },
    { id: 'demo-goal-2', name: 'Подушка безпеки', target: 10_000_000, saved: 3_500_000, icon: 'piggy', color: '#2f5d3a' },
  ];
  return data;
}
