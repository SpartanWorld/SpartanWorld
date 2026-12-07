import { useFinance } from '../lib/context';
import {
  accountBalance,
  budgetProgress,
  expensesByCategory,
  formatMoney,
  monthlyTrend,
  monthSummary,
  totalsByCurrency,
} from '../lib/finance';
import { totalInUAH } from '../lib/rates';
import { TrendChart } from '../components/TrendChart';
import type { CurrencyCode } from '../lib/types';
import { BudgetBar } from './BudgetsPage';

export function OverviewPage({ month }: { month: string }) {
  const { data } = useFinance();
  const totals = totalsByCurrency(data.accounts, data.transactions);
  const summaries = monthSummary(data, month);
  const byCategory = expensesByCategory(data, month, 'UAH');
  const maxCategory = byCategory[0]?.total ?? 0;
  const budgets = budgetProgress(data, month);
  const multiCurrency = Object.keys(totals).length > 1;
  const totalUAH = multiCurrency ? totalInUAH(data.accounts, data.transactions, data.rates) : null;
  const trend = monthlyTrend(data, month, 6);
  const hasTrend = trend.some((p) => p.income || p.expense);

  return (
    <div className="stack">
      <section className="card">
        <h2>Баланс</h2>
        <div className="totals">
          {(Object.entries(totals) as [CurrencyCode, number][]).map(([cur, value]) => (
            <div key={cur} className={value < 0 ? 'big negative' : 'big'}>
              {formatMoney(value, cur)}
            </div>
          ))}
          {Object.keys(totals).length === 0 && <p className="muted">Немає рахунків.</p>}
        </div>
        {multiCurrency && (
          <p className="muted small">
            {totalUAH !== null
              ? `Разом у гривні ≈ ${formatMoney(totalUAH)} (курс НБУ${data.rates?.source === 'manual' ? ', введений вручну' : ''} на ${data.rates?.date})`
              : 'Курси валют ще не завантажені: перевірте розділ «Дані».'}
          </p>
        )}
        <ul className="list compact">
          {data.accounts
            .filter((a) => !a.archived)
            .map((a) => {
              const b = accountBalance(a, data.transactions);
              return (
                <li key={a.id}>
                  <span>{a.name}</span>
                  <span className={b < 0 ? 'negative' : ''}>{formatMoney(b, a.currency)}</span>
                </li>
              );
            })}
        </ul>
      </section>

      <section className="card">
        <h2>За місяць</h2>
        {summaries.length === 0 && <p className="muted">Ще немає операцій за цей місяць.</p>}
        {summaries.map((s) => (
          <div key={s.currency} className="summary">
            <div>
              <div className="muted">Доходи</div>
              <div className="positive">{formatMoney(s.income, s.currency)}</div>
            </div>
            <div>
              <div className="muted">Витрати</div>
              <div className="negative">{formatMoney(s.expense, s.currency)}</div>
            </div>
            <div>
              <div className="muted">Різниця</div>
              <div className={s.net < 0 ? 'negative' : 'positive'}>{formatMoney(s.net, s.currency)}</div>
            </div>
          </div>
        ))}
      </section>

      {hasTrend && (
        <section className="card">
          <h2>Динаміка за 6 місяців (UAH)</h2>
          <TrendChart points={trend} />
        </section>
      )}

      {byCategory.length > 0 && (
        <section className="card">
          <h2>Витрати за категоріями (UAH)</h2>
          <ul className="bars">
            {byCategory.map((c) => (
              <li key={c.categoryId ?? 'none'}>
                <div className="bar-label">
                  <span>{c.category?.name ?? 'Без категорії'}</span>
                  <span>{formatMoney(c.total)}</span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${(c.total / maxCategory) * 100}%`,
                      background: c.category?.color ?? '#999',
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {budgets.length > 0 && (
        <section className="card">
          <h2>Бюджети</h2>
          <ul className="bars">
            {budgets.map((b) => (
              <li key={b.budget.categoryId}>
                <BudgetBar progress={b} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
