import { ChevronDown, ChevronRight, Wallet } from 'lucide-react';
import { useState } from 'react';
import type { PageProps } from '../App';
import { capitalTotal } from '../lib/capital';
import { debtTotals } from '../lib/debts';
import { MonthPicker } from '../components/MonthPicker';
import { Empty, PageHeader, SummaryTiles } from '../components/ui';
import { Flag } from '../components/Flag';
import { useFinance } from '../lib/context';
import { accountBalance, budgetProgress, formatMoney, monthSummary, sortTransactions, todayISO, totalsByCurrency } from '../lib/finance';
import { reservesInUAH, totalInUAH } from '../lib/rates';
import { upcoming } from '../lib/recurring';
import { formatDay } from '../components/RecurringView';
import { CategoryIcon } from '../lib/icons';
import type { CurrencyCode } from '../lib/types';
import { BudgetCard } from './BudgetsPage';
import { TransactionRow } from './TransactionsPage';

export function OverviewPage({ month, onMonthChange, onNavigate }: PageProps) {
  const { data, stats } = useFinance();
  const totals = totalsByCurrency(data.accounts, data.transactions);
  const capital = capitalTotal(data, todayISO());
  const debts = debtTotals(data, todayISO());
  const multiCurrency = Object.keys(totals).length > 1;
  const totalUAH = totalInUAH(data.accounts, data.transactions, data.rates);
  const reserves = reservesInUAH(data.accounts, data.transactions, data.rates);
  const uah = monthSummary(stats, month).find((s) => s.currency === 'UAH') ?? {
    currency: 'UAH' as const,
    income: 0,
    expense: 0,
    net: 0,
  };
  const budgets = budgetProgress(stats, month)
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, 3);
  const next = upcoming(data, 3);
  // Список рахунків згорнутий за замовчуванням, щоб не перевантажувати огляд. Нульові ховаємо.
  const [showAccounts, setShowAccounts] = useState(() => localStorage.getItem('finance-app:show-accounts') === '1');
  const toggleAccounts = () => {
    localStorage.setItem('finance-app:show-accounts', showAccounts ? '0' : '1');
    setShowAccounts(!showAccounts);
  };
  const withBalance = data.accounts
    .filter((a) => !a.archived)
    .map((a) => ({ a, balance: accountBalance(a, data.transactions) }));
  const visible = withBalance.filter((x) => x.balance !== 0).sort((x, y) => Math.abs(y.balance) - Math.abs(x.balance));
  const hiddenZero = withBalance.length - visible.length;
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
        {(capital > 0 || reserves > 0 || debts.lent > 0 || debts.borrowed > 0) && (
          <p className="hero-note">
            {[
              reserves > 0 && `+ запаси ${formatMoney(Math.round(reserves / 100) * 100)}`,
              capital > 0 && `+ капітал ${formatMoney(Math.round(capital / 100) * 100)}`,
              debts.lent > 0 && `+ мені винні ${formatMoney(Math.round(debts.lent / 100) * 100)}`,
              debts.borrowed > 0 && `− я винен ${formatMoney(Math.round(debts.borrowed / 100) * 100)}`,
            ]
              .filter(Boolean)
              .join(' ')}{' '}
            = статки {formatMoney(Math.round(((totalUAH ?? totals.UAH ?? 0) + reserves + capital + debts.lent - debts.borrowed) / 100) * 100)}
          </p>
        )}
        <button className="hero-toggle" onClick={toggleAccounts} aria-expanded={showAccounts}>
          {showAccounts ? 'Сховати рахунки' : `Рахунки: ${visible.length}`}
          <ChevronDown aria-hidden size={16} className={showAccounts ? 'flip' : ''} />
        </button>
        {showAccounts && (
          <ul className="hero-accounts">
            {visible.map(({ a, balance }) => (
              <li key={a.id}>
                <Wallet aria-hidden size={18} />
                <span className="grow">{a.name}</span>
                <strong>{formatMoney(balance, a.currency)}</strong>
              </li>
            ))}
            {hiddenZero > 0 && <li className="muted small">Ще {hiddenZero} з нульовим балансом</li>}
          </ul>
        )}
      </section>

      <SummaryTiles
        summary={uah}
        onIncome={() => onNavigate('report', 'income')}
        onExpense={() => onNavigate('report', 'expense')}
        onNet={() => onNavigate('report')}
      />

      {data.rates && (
        <section className="card rates-card">
          <h2>Курси {data.rates.source === 'nbu' ? 'НБУ' : '(вручну)'}</h2>
          <div className="rates-row">
            {(
              [
                ['USD', 'Долар', '$'],
                ['EUR', 'Євро', '€'],
                ['RON', 'Лей', 'lei'],
              ] as const
            ).map(([code, name, sign]) =>
              data.rates?.[code] ? (
                <div key={code} className="rate">
                  <Flag code={code} />
                  <div>
                    <span className="muted small">
                      {name} · {sign}
                    </span>
                    <strong>{data.rates[code]!.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₴</strong>
                  </div>
                </div>
              ) : null,
            )}
          </div>
          <p className="muted small">Станом на {data.rates.date.split('-').reverse().join('.')}</p>
        </section>
      )}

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

      {next.length > 0 && (
        <section className="card">
          <button className="card-link" onClick={() => onNavigate('transactions')}>
            <h2>Найближчі платежі</h2>
            <ChevronRight aria-hidden />
          </button>
          <ul className="rows">
            {next.map(({ r, date }) => {
              const account = data.accounts.find((a) => a.id === r.accountId);
              return (
                <li key={r.id}>
                  <CategoryIcon category={data.categories.find((c) => c.id === r.categoryId)} />
                  <div className="grow min0">
                    <div className="tx-title ellipsis">{r.note}</div>
                    <div className="muted small">{formatDay(date)}</div>
                  </div>
                  <strong className={`amount ${r.type}`}>
                    {r.type === 'income' ? '+' : ''}
                    {formatMoney(r.type === 'expense' ? -r.amount : r.amount, account?.currency)}
                  </strong>
                </li>
              );
            })}
          </ul>
        </section>
      )}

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
