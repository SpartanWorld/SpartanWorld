/** Суми зберігаються в копійках (цілі числа), щоб уникнути похибок з плаваючою комою. */
export type Cents = number;

export type CurrencyCode = 'UAH' | 'USD' | 'EUR';

export interface Account {
  id: string;
  name: string;
  currency: CurrencyCode;
  initialBalance: Cents;
  archived?: boolean;
}

export type CategoryKind = 'income' | 'expense';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  /** Назва іконки з набору в src/lib/icons.tsx */
  icon?: string;
}

export type TransactionType = 'income' | 'expense' | 'transfer';

export interface Transaction {
  id: string;
  type: TransactionType;
  accountId: string;
  /** Лише для переказів: рахунок-отримувач. */
  toAccountId?: string;
  /** Лише для переказів між рахунками з різною валютою: сума зарахування. */
  toAmount?: Cents;
  amount: Cents;
  /** Для доходів/витрат. */
  categoryId?: string;
  /** Дата у форматі YYYY-MM-DD. */
  date: string;
  note?: string;
  /** Ключ для пропуску дублікатів при повторному імпорті виписки. */
  importKey?: string;
}

/** Щомісячний ліміт витрат за категорією. */
export interface Budget {
  categoryId: string;
  limit: Cents;
}

/** Курси НБУ: скільки гривень коштує 1 одиниця валюти. */
export interface ExchangeRates {
  USD: number;
  EUR: number;
  /** Дата курсу YYYY-MM-DD. */
  date: string;
  source: 'nbu' | 'manual';
}

export interface FinanceData {
  version: 1;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  rates?: ExchangeRates;
}
