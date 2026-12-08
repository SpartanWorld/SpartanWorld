import { ChevronRight, Wallet } from 'lucide-react';
import type { PageProps } from '../App';
import { MonthPicker } from '../components/MonthPicker';
import { Empty, PageHeader, SummaryTiles } from '../components/ui';
import { useFinance } from '../lib/context';
import { accountBalance, budgetProgress, formatMoney, monthSummary, sortTransactions, totalsByCurrency } from '../lib/finance';
import { totalInUAH } from '../lib/rates';
import type { CurrencyCode } from '../lib/types';
import { BudgetCard } from './BudgetsPage';
import { TransactionRow } from './TransactionsPage';

export function OverviewPage({ month, onMonthChange, onNavigate }: PageProps) {
  const { data } = useFinance();
  const totals = totalsByCurrency(data.accounts, data.transactions);
  const multiCurrency = Object.keys(totals).length > 1;
  const totalUAH = totalInUAH(data.accounts, data.transactions, data.rates);
  const uah = monthSummary(data, month).find((s) => s.currency === 'UAH') ?? {
    currency: 'UAH' as const,
    income: 0,
    expense: 0,
    net: 0,
  };
  const budgets = budgetProgress(data, month)
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, 3);
  const recent = sortTransactions(data.transactions)
    .filter((t) => t.date.startsWith(month))
    .slice(0, 5);

  return (
    <div className="stack">
      <PageHeader title="Огляд">
        <MonthPicker month={month} onChange={onMonthChange} />
      </PageHeader>

      <section className="card hero">
        <span className="hero-label">Загальний баланс</span>
        <div className="hero-value">
          {totalUAH !== null ? formatMoney(totalUAH) : formatMoney(totals.UAH ?? 0)}
        </div>
        {multiCurrency && (
          <p className="hero-note">
            {totalUAH !== null
              ? `${(Object.entries(totals) as [CurrencyCode, number][]).map(([c, v]) => formatMoney(v, c)).join(' + ')} за курсом ${data.rates?.source === 'manual' ? 'введеним вручну' : 'НБУ'}`
              : 'Лише гривневі рахунки: курси валют ще не завантажені.'}
          </p>
        )}
        <ul className="hero-accounts">
          {data.accounts
            .filter((a) => !a.archived)
            .map((a) => (
              <li key={a.id}>
                <Wallet aria-hidden size={18} />
                <span className="grow">{a.name}</span>
                <strong>{formatMoney(accountBalance(a, data.transactions), a.currency)}</strong>
              </li>
            ))}
        </ul>
      </section>

      <SummaryTiles summary={uah} />

      <section className="card">
        <button className="card-link" onClick={() => onNavigate('budgets')}>
          <h2>Бюджети</h2>
          <ChevronRight aria-hidden />
        </button>
        {budgets.length ? (
          <div className="budget-list compact">
            {budgets.map((b) => (
              <BudgetCard key={b.budget.categoryId} progress={b} />
            ))}
          </div>
        ) : (
          <Empty>Бюджетів ще немає.</Empty>
        )}
      </section>

      <section className="card">
        <button className="card-link" onClick={() => onNavigate('transactions')}>
          <h2>Останні транзакції</h2>
          <ChevronRight aria-hidden />
        </button>
        {recent.length ? (
          <ul className="rows">
            {recent.map((t) => (
              <TransactionRow key={t.id} t={t} />
            ))}
          </ul>
        ) : (
          <Empty>За цей місяць транзакцій немає.</Empty>
        )}
      </section>
    </div>
  );
}
