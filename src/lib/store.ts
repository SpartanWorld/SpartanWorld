import type { Cents, PlanFact, Account, Asset, AssetValue, Debt, DebtPayment, Budget, Category, CategoryRule, ClientAlias, ExchangeRates, FinanceData, Goal, Inflow, PlanItem, Recurring, TaxSettings, Transaction } from './types';

import { applyRecurring } from './recurring';
import { applyMono, type MonoApply } from './monobank/importer';
import { mergeImport, type MergeFile } from './mergeImport';
import { applyRules } from './rules';
import { copyInflows } from './inflows';
import { movePlanItem } from './plan';

export const STORAGE_KEY = 'finance-app:v1';

const DEFAULT_CATEGORIES: Array<Omit<Category, 'id'>> = [
  { name: 'Продукти', kind: 'expense', color: '#2f5d3a', icon: 'cart' },
  { name: 'Кафе та ресторани', kind: 'expense', color: '#6b8f5e', icon: 'food' },
  { name: 'Транспорт', kind: 'expense', color: '#8fae84', icon: 'bus' },
  { name: 'Житло та комуналка', kind: 'expense', color: '#b5483f', icon: 'home' },
  { name: "Здоров'я", kind: 'expense', color: '#c98b6b', icon: 'health' },
  { name: 'Розваги', kind: 'expense', color: '#d4a84f', icon: 'film' },
  { name: 'Одяг', kind: 'expense', color: '#7c6a9a', icon: 'shirt' },
  { name: "Зв'язок та підписки", kind: 'expense', color: '#4f7b8a', icon: 'phone' },
  { name: 'Інше', kind: 'expense', color: '#a9b8a0', icon: 'other' },
  { name: 'Зарплата', kind: 'income', color: '#2e7d46', icon: 'work' },
  { name: 'Підробіток', kind: 'income', color: '#55a630', icon: 'cash' },
  { name: 'Інші доходи', kind: 'income', color: '#80b918', icon: 'gift' },
];

export function createInitialData(): FinanceData {
  return {
    version: 1,
    accounts: [
      { id: 'cash', name: 'Готівка', currency: 'UAH', initialBalance: 0 },
      { id: 'card', name: 'Картка', currency: 'UAH', initialBalance: 0 },
    ],
    categories: DEFAULT_CATEGORIES.map((c, i) => ({ ...c, id: `cat-${i + 1}` })),
    transactions: [],
    budgets: [],
  };
}

export function isFinanceData(value: unknown): value is FinanceData {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    v.version === 1 &&
    Array.isArray(v.accounts) &&
    Array.isArray(v.categories) &&
    Array.isArray(v.transactions) &&
    Array.isArray(v.budgets)
  );
}

export function loadData(storage: Storage = localStorage): FinanceData {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isFinanceData(parsed)) return parsed;
    }
  } catch {
    // Пошкоджені дані: починаємо з чистого аркуша, але не перезаписуємо їх, доки користувач щось не змінить.
  }
  return createInitialData();
}

export function saveData(data: FinanceData, storage: Storage = localStorage): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export type Action =
  | { type: 'replace'; data: FinanceData; fromSync?: boolean }
  | { type: 'account/upsert'; account: Account }
  | { type: 'account/delete'; id: string }
  | { type: 'category/upsert'; category: Category }
  | { type: 'category/delete'; id: string }
  | { type: 'transaction/upsert'; transaction: Transaction }
  | { type: 'transaction/delete'; id: string }
  | { type: 'budget/set'; budget: Budget }
  | { type: 'budget/delete'; categoryId: string }
  | { type: 'transactions/import'; transactions: Transaction[] }
  | ({ type: 'mono/apply' } & MonoApply)
  | { type: 'data/merge'; file: MergeFile }
  | { type: 'plan/upsert'; items: PlanItem[] }
  | { type: 'plan/delete'; id: string }
  | { type: 'plan/move'; id: string; categoryId: string; beforeId: string | null }
  | { type: 'planFact/set'; month: string; categoryId: string; amount: Cents | null; id: string }
  | { type: 'planOrder/set'; order: string[] }
  | { type: 'accounts/reorder'; order: string[] }
  | { type: 'transactions/fix'; upsert: Transaction[]; remove: string[] }
  | { type: 'tax/set'; tax: TaxSettings }
  | { type: 'incomeSource/set'; value: 'auto' | 'bank' }
  | { type: 'rule/upsert'; rule: CategoryRule }
  | { type: 'rule/delete'; id: string }
  | { type: 'rules/apply' }
  | { type: 'asset/upsert'; asset: Asset }
  | { type: 'asset/delete'; id: string }
  | { type: 'assetValue/upsert'; value: AssetValue }
  | { type: 'assetValue/delete'; id: string }
  | { type: 'debt/upsert'; debt: Debt }
  | { type: 'debt/delete'; id: string }
  | { type: 'debtPayment/upsert'; payment: DebtPayment }
  | { type: 'debtPayment/delete'; id: string }
  | { type: 'client/upsert'; alias: ClientAlias }
  | { type: 'client/delete'; id: string }
  | { type: 'category/ensure'; category: Category }
  | { type: 'rates/set'; rates: ExchangeRates }
  | { type: 'recurring/upsert'; recurring: Recurring }
  | { type: 'recurring/delete'; id: string }
  | { type: 'recurring/apply'; today: string }
  | { type: 'goal/upsert'; goal: Goal }
  | { type: 'goal/delete'; id: string }
  | { type: 'goal/contribute'; id: string; amount: number }
  | { type: 'inflow/upsert'; inflow: Inflow }
  | { type: 'inflow/delete'; id: string }
  | { type: 'inflows/reorder'; order: string[] }
  | { type: 'inflows/copy'; from: string; to: string; ids: string[] }
  | { type: 'onboarding/finish'; balances?: Record<string, number> };

function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  const i = items.findIndex((x) => x.id === item.id);
  if (i === -1) return [...items, item];
  const copy = items.slice();
  copy[i] = item;
  return copy;
}

function tomb(state: FinanceData, ...ids: string[]): string[] {
  const set = new Set(state.deleted ?? []);
  ids.forEach((id) => set.add(id));
  return [...set];
}

export function reducer(state: FinanceData, action: Action): FinanceData {
  switch (action.type) {
    case 'replace':
      return action.data;
    case 'account/upsert':
      return { ...state, accounts: upsert(state.accounts, action.account) };
    case 'account/delete':
      // Рахунок з транзакціями не видаляємо (UI пропонує архівувати).
      if (state.transactions.some((t) => t.accountId === action.id || t.toAccountId === action.id))
        return state;
      return { ...state, accounts: state.accounts.filter((a) => a.id !== action.id), deleted: tomb(state, action.id) };
    case 'category/upsert':
      return { ...state, categories: upsert(state.categories, action.category) };
    case 'category/delete':
      return {
        ...state,
        categories: state.categories.filter((c) => c.id !== action.id),
        // Транзакції лишаються, але стають "без категорії".
        transactions: state.transactions.map((t) =>
          t.categoryId === action.id ? { ...t, categoryId: undefined } : t,
        ),
        budgets: state.budgets.filter((b) => b.categoryId !== action.id),
        deleted: tomb(state, action.id),
      };
    case 'transaction/upsert':
      return { ...state, transactions: upsert(state.transactions, action.transaction) };
    case 'transaction/delete':
      return {
        ...state,
        transactions: state.transactions.filter((t) => t.id !== action.id),
        deleted: tomb(state, action.id),
      };
    case 'budget/set': {
      const others = state.budgets.filter((b) => b.categoryId !== action.budget.categoryId);
      const key = `budget:${action.budget.categoryId}`;
      const next = { ...state, budgets: [...others, action.budget] };
      if (state.deleted?.includes(key)) next.deleted = state.deleted.filter((d) => d !== key);
      return next;
    }
    case 'budget/delete':
      return {
        ...state,
        budgets: state.budgets.filter((b) => b.categoryId !== action.categoryId),
        deleted: tomb(state, `budget:${action.categoryId}`),
      };
    case 'transactions/import':
      return { ...state, transactions: [...state.transactions, ...applyRules(action.transactions, state.rules, state.categories)] };
    case 'rule/upsert':
      return { ...state, rules: upsert(state.rules ?? [], action.rule) };
    case 'rule/delete':
      return {
        ...state,
        rules: (state.rules ?? []).filter((r) => r.id !== action.id),
        deleted: [...new Set([...(state.deleted ?? []), action.id])],
      };
    case 'asset/upsert':
      return { ...state, assets: upsert(state.assets ?? [], action.asset) };
    case 'asset/delete': {
      const values = (state.assetValues ?? []).filter((v) => v.assetId === action.id).map((v) => v.id);
      return {
        ...state,
        assets: (state.assets ?? []).filter((a) => a.id !== action.id),
        assetValues: (state.assetValues ?? []).filter((v) => v.assetId !== action.id),
        deleted: [...new Set([...(state.deleted ?? []), action.id, ...values])],
      };
    }
    case 'assetValue/upsert':
      return { ...state, assetValues: upsert(state.assetValues ?? [], action.value) };
    case 'assetValue/delete':
      return {
        ...state,
        assetValues: (state.assetValues ?? []).filter((v) => v.id !== action.id),
        deleted: [...new Set([...(state.deleted ?? []), action.id])],
      };
    case 'debt/upsert':
      return { ...state, debts: upsert(state.debts ?? [], action.debt) };
    case 'debt/delete': {
      const pays = (state.debtPayments ?? []).filter((p) => p.debtId === action.id).map((p) => p.id);
      return {
        ...state,
        debts: (state.debts ?? []).filter((d) => d.id !== action.id),
        debtPayments: (state.debtPayments ?? []).filter((p) => p.debtId !== action.id),
        deleted: [...new Set([...(state.deleted ?? []), action.id, ...pays])],
      };
    }
    case 'inflow/upsert':
      return { ...state, inflows: upsert(state.inflows ?? [], action.inflow) };
    case 'inflow/delete':
      return { ...state, inflows: (state.inflows ?? []).filter((x) => x.id !== action.id), deleted: tomb(state, action.id) };
    case 'inflows/reorder': {
      const pos = new Map(action.order.map((id, i) => [id, i]));
      return { ...state, inflows: (state.inflows ?? []).map((x) => (pos.has(x.id) ? { ...x, order: pos.get(x.id)! } : x)) };
    }
    case 'inflows/copy':
      return { ...state, inflows: [...(state.inflows ?? []), ...copyInflows(state.inflows ?? [], action.from, action.to, action.ids)] };
    case 'debtPayment/upsert':
      return { ...state, debtPayments: upsert(state.debtPayments ?? [], action.payment) };
    case 'debtPayment/delete':
      return {
        ...state,
        debtPayments: (state.debtPayments ?? []).filter((p) => p.id !== action.id),
        deleted: [...new Set([...(state.deleted ?? []), action.id])],
      };
    case 'client/upsert':
      return { ...state, clients: upsert(state.clients ?? [], action.alias) };
    case 'client/delete':
      return {
        ...state,
        clients: (state.clients ?? []).filter((c) => c.id !== action.id),
        deleted: [...new Set([...(state.deleted ?? []), action.id])],
      };
    case 'rules/apply': {
      const transactions = applyRules(state.transactions, state.rules, state.categories);
      return transactions.every((t, i) => t === state.transactions[i]) ? state : { ...state, transactions };
    }
    case 'tax/set':
      return { ...state, tax: action.tax };
    case 'incomeSource/set':
      return { ...state, incomeSource: action.value };
    case 'category/ensure':
      return state.categories.some((c) => c.id === action.category.id)
        ? state
        : { ...state, categories: [...state.categories, action.category] };
    case 'planFact/set': {
      // Одна поправка на категорію й місяць; видалення позначаємо, щоб синхронізація не повернула.
      const same = (state.planFacts ?? []).filter((f) => f.month === action.month && f.categoryId === action.categoryId);
      const rest = (state.planFacts ?? []).filter((f) => !same.includes(f));
      const deleted = same.length ? [...new Set([...(state.deleted ?? []), ...same.map((f) => f.id)])] : state.deleted;
      if (action.amount === null) return { ...state, planFacts: rest, deleted };
      const fact: PlanFact = { id: action.id, month: action.month, categoryId: action.categoryId, amount: action.amount };
      return { ...state, planFacts: [...rest, fact], deleted };
    }
    case 'transactions/fix': {
      const drop = new Set(action.remove);
      const repl = new Map(action.upsert.map((t) => [t.id, t]));
      return {
        ...state,
        transactions: state.transactions.filter((t) => !drop.has(t.id)).map((t) => repl.get(t.id) ?? t),
        deleted: tomb(state, ...action.remove),
      };
    }
    case 'accounts/reorder': {
      const pos = new Map(action.order.map((id, i) => [id, i]));
      const accounts = state.accounts
        .map((a, i) => ({ a, k: pos.get(a.id) ?? action.order.length + i }))
        .sort((x, y) => x.k - y.k)
        .map((x) => x.a);
      return { ...state, accounts };
    }
    case 'planOrder/set':
      return { ...state, planOrder: action.order };
    case 'plan/upsert': {
      let plan = state.plan ?? [];
      for (const item of action.items) plan = upsert(plan, item);
      return { ...state, plan };
    }
    case 'plan/move':
      return { ...state, plan: movePlanItem(state.plan ?? [], action.id, action.categoryId, action.beforeId) };
    case 'plan/delete':
      return { ...state, plan: (state.plan ?? []).filter((p) => p.id !== action.id), deleted: tomb(state, action.id) };
    case 'data/merge':
      return mergeImport(state, action.file);
    case 'mono/apply':
      return applyMono(state, action);
    case 'rates/set':
      return { ...state, rates: action.rates };
    case 'recurring/upsert':
      return { ...state, recurring: upsert(state.recurring ?? [], action.recurring) };
    case 'recurring/delete':
      return {
        ...state,
        recurring: (state.recurring ?? []).filter((r) => r.id !== action.id),
        deleted: tomb(state, action.id),
      };
    case 'recurring/apply': {
      const { transactions, recurring } = applyRecurring(state.recurring ?? [], action.today);
      if (transactions.length === 0) return state;
      return { ...state, recurring, transactions: [...state.transactions, ...transactions] };
    }
    case 'onboarding/finish':
      return {
        ...state,
        onboarded: true,
        accounts: state.accounts.map((a) =>
          action.balances?.[a.id] !== undefined ? { ...a, initialBalance: action.balances[a.id] } : a,
        ),
      };
    case 'goal/upsert':
      return { ...state, goals: upsert(state.goals ?? [], action.goal) };
    case 'goal/delete':
      return { ...state, goals: (state.goals ?? []).filter((g) => g.id !== action.id), deleted: tomb(state, action.id) };
    case 'goal/contribute':
      return {
        ...state,
        goals: (state.goals ?? []).map((g) =>
          g.id === action.id ? { ...g, saved: Math.max(0, g.saved + action.amount) } : g,
        ),
      };
  }
}
