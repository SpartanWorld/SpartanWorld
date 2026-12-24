/** Суми зберігаються в копійках (цілі числа), щоб уникнути похибок з плаваючою комою. */
export type Cents = number;

export type CurrencyCode = 'UAH' | 'USD' | 'EUR';

export interface Account {
  id: string;
  name: string;
  currency: CurrencyCode;
  initialBalance: Cents;
  archived?: boolean;
  /** Id рахунку Monobank, з якого імпортуються операції. */
  monoId?: string;
  /** Залишок у банку з останнього оновлення Monobank. Якщо є — це і є баланс рахунку. */
  bankBalance?: Cents;
  /** Коли отримано bankBalance (мс). */
  bankBalanceAt?: number;
  /** Не враховувати в загальному балансі (напр. готівкові запаси). */
  excludeFromTotal?: boolean;
  /** Назва групи: рахунки однієї групи в різних валютах показуються однією карткою (напр. «Готівка»). */
  group?: string;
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
  /** Якщо створено з регулярного платежу. */
  recurringId?: string;
  /** Клієнт (для доходів); якщо не задано — визначається з опису. */
  client?: string;
  /** Теги, напр. «відпустка», «ремонт». */
  tags?: string[];
  /** Віднесено до рядка плану (напр. квиток — у «Відкладення → Бухарест»), а не до своєї категорії. */
  planItemId?: string;
  /** Переказ своїх коштів (з банки, з іншої своєї картки): не рахується ні доходом, ні витратою. */
  internal?: boolean;
  /** Покупка, яку повністю повернули: id операції-повернення. */
  refundOf?: string;
  /** Розбивка на кілька категорій; суми в сумі дорівнюють amount. */
  splits?: TransactionSplit[];
}

export interface TransactionSplit {
  categoryId?: string;
  amount: Cents;
  note?: string;
  /** Частина, що не є ні доходом, ні витратою (напр. рекламний бюджет клієнта, який іде далі). */
  internal?: boolean;
}

/** Щомісячний ліміт витрат за категорією. */
export interface Budget {
  categoryId: string;
  /** Ліміт на місяць (для спільного бюджету — загальна сума всіх учасників). */
  limit: Cents;
  /** Спільний бюджет: скільки з ліміту вкладаю я (решту — інші, напр. партнер). */
  myShare?: Cents;
}

/** Курси НБУ: скільки гривень коштує 1 одиниця валюти. */
export interface ExchangeRates {
  USD: number;
  EUR: number;
  /** Румунський лей — лише для показу курсу. */
  RON?: number;
  /** Дата курсу YYYY-MM-DD. */
  date: string;
  source: 'nbu' | 'manual';
}

/** Щомісячний регулярний платіж або дохід (підписка, оренда, зарплата). */
export interface Recurring {
  id: string;
  type: 'income' | 'expense';
  accountId: string;
  categoryId?: string;
  amount: Cents;
  note: string;
  /** День місяця 1..31; якщо в місяці менше днів — останній день. */
  day: number;
  /** Перший місяць дії, YYYY-MM. */
  startMonth: string;
  /** Останній місяць, за який операцію вже створено, YYYY-MM. */
  lastApplied?: string;
  paused?: boolean;
}

/** Ціль заощаджень. */
export interface Goal {
  id: string;
  name: string;
  target: Cents;
  saved: Cents;
  /** Бажана дата досягнення, YYYY-MM (необовʼязково). */
  deadline?: string;
  icon?: string;
  color: string;
  /** Id банки Monobank: сума оновлюється з банку автоматично. */
  monoJarId?: string;
}

/** Рядок плану на місяць (як у таблиці бюджету): категорія, на що саме, сума і чи вже оплачено. */
export interface PlanItem {
  id: string;
  /** YYYY-MM */
  month: string;
  categoryId: string;
  /** На що саме: «ЄП», «Ноутбук»… Порожнє — уся категорія. */
  name?: string;
  amount: Cents;
  done?: boolean;
  /** Факт, поправлений вручну (замість автоматичного). */
  fact?: Cents;
}

/** Факт категорії за місяць, поправлений вручну. id = `pf:<місяць>:<категорія>`. */
export interface PlanFact {
  id: string;
  month: string;
  categoryId: string;
  amount: Cents;
}

/** Правило автокатегорії: якщо опис операції містить `match`, ставимо категорію. */
export interface CategoryRule {
  id: string;
  match: string;
  categoryId: string;
  /** Тип операцій, до яких застосовується (за замовчуванням — тип категорії). */
  kind?: CategoryKind;
}

/** Обʼєднання назв клієнта: якщо опис/платник містить `match`, клієнт — `client`. */
export interface ClientAlias {
  id: string;
  match: string;
  client: string;
}

/** Очікуване надходження від клієнта (вкладка «Надходження»), заповнюється вручну. */
export interface Inflow {
  id: string;
  /** Місяць плану YYYY-MM. */
  month: string;
  client: string;
  /** Дата плану: коли виставити рахунок / коли мають зайти гроші. */
  date?: string;
  /** План, у копійках валюти `currency`. */
  amount: Cents;
  currency: CurrencyCode;
  /** Частина `amount`, що не є моїм доходом: рекламний бюджет клієнта (та сама валюта). */
  transit?: Cents;
  /** Порядок у списку після ручного перетягування; без нього — за датою. */
  order?: number;
  /** Фактично отримано, копійки UAH. */
  fact?: Cents;
  paid?: boolean;
  invoiced?: boolean;
  /** Куди зайшли гроші: «ФОП», «Картка», «Готівка» або свій варіант (старі записи: fop/card). */
  source?: string;
  categoryId?: string;
  note?: string;
}

export type AssetKind = 'deposit' | 'bonds' | 'crypto' | 'stocks' | 'other';

/** Актив капіталу: депозит, ОВДП, крипта тощо. */
export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  currency: CurrencyCode;
  /** Річна ставка, % (депозити, ОВДП). */
  rate?: number;
  /** Дата погашення / завершення депозиту. */
  maturity?: string;
  archived?: boolean;
}

/** Знімок вартості активу на дату. `invested` — скільки всього вкладено на цю дату. */
export interface AssetValue {
  id: string;
  assetId: string;
  date: string;
  value: Cents;
  invested?: Cents;
}

/** Борг: `lent` — я позичив (мені винні), `borrowed` — я позичив у когось (я винен). */
export interface Debt {
  id: string;
  direction: 'lent' | 'borrowed';
  person: string;
  currency: CurrencyCode;
  amount: Cents;
  date: string;
  due?: string;
  note?: string;
  closed?: boolean;
}

/** Повернення (часткове) боргу. */
export interface DebtPayment {
  id: string;
  debtId: string;
  date: string;
  amount: Cents;
  note?: string;
}

/** Налаштування ФОП-спрощенця. */
export interface TaxSettings {
  group: 1 | 2 | 3;
  /** Ставка єдиного податку для 3 групи: 5 % (без ПДВ) або 3 % (з ПДВ). */
  rate3: 0.05 | 0.03;
  /** Рахунки, доходи на які — доходи ФОП. Якщо не задано — рахунки з «ФОП» у назві. */
  accountIds?: string[];
}

export interface FinanceData {
  version: 1;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  rates?: ExchangeRates;
  recurring?: Recurring[];
  goals?: Goal[];
  plan?: PlanItem[];
  /** Ручні поправки факту категорій у плані. */
  planFacts?: PlanFact[];
  /** Порядок категорій у плані (id категорій). */
  planOrder?: string[];
  /** Налаштування податків ФОП. */
  tax?: TaxSettings;
  /**
   * Звідки брати доходи в аналітиці: 'auto' — з «Надходжень» (оплати клієнтів), якщо за місяць є факт,
   * інакше з банківських операцій; 'bank' — завжди з банку.
   */
  incomeSource?: 'auto' | 'bank';
  /** Правила автокатегорій. */
  rules?: CategoryRule[];
  /** Обʼєднання назв клієнтів. */
  clients?: ClientAlias[];
  /** Капітал. */
  assets?: Asset[];
  assetValues?: AssetValue[];
  /** Борги і позики. */
  debts?: Debt[];
  debtPayments?: DebtPayment[];
  /** Надходження від клієнтів (план/факт). */
  inflows?: Inflow[];
  /** Користувач пройшов привітальний екран. */
  onboarded?: boolean;
  /** Id видалених записів, щоб синхронізація не повертала їх з іншого пристрою. */
  deleted?: string[];
}
