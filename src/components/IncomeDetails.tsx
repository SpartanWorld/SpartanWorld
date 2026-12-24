import type { ReactNode } from 'react';
import type { IncomeBreakdown } from '../lib/budgetIncome';
import { useFinance } from '../lib/context';
import { inPeriod } from '../lib/finance';
import { planTransit, received, receivedOwn, receivedTransit } from '../lib/inflowSplit';
import { inflowsOf, ownPlanUAH } from '../lib/inflows';
import { toUAH } from '../lib/rates';

export type IncomeTile = 'income' | 'tax' | 'net' | 'free';

const num = (cents: number) => `${Math.round(cents / 100).toLocaleString('uk-UA')} ₴`;
const ddmm = (iso?: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : '—');

function Line({ label, value, sum, date, note }: { label: string; value: string; sum?: boolean; date?: string; note?: ReactNode }) {
  return (
    <li className={sum ? 'sum' : undefined}>
      {date && <span className="muted small">{date}</span>}
      <span className="grow min0">
        {label}
        {note && <span className="muted small parts">{note}</span>}
      </span>
      <strong>{value}</strong>
    </li>
  );
}

/** Розшифровка плитки бюджету: з чого складається сума. */
export function IncomeDetails({
  tile,
  month,
  money,
  planned,
  onView,
}: {
  tile: IncomeTile;
  month: string;
  money: IncomeBreakdown;
  /** План витрат без податків. */
  planned: number;
  onView: (v: 'inflows' | 'taxes') => void;
}) {
  const { data, stats } = useFinance();

  if (tile === 'tax')
    return (
      <div className="income-details">
        <h3>Податки за місяць</h3>
        <ul>
          <Line label="Єдиний податок" value={num(money.ep)} />
          <Line label="Військовий збір" value={num(money.vz)} />
          <Line label="ЄСВ" value={num(money.esv)} />
          <Line label="Разом" value={num(money.tax)} sum />
        </ul>
        <p className="muted small">
          Дохід ФОП за місяць: {num(money.taxBase)}
          {money.transit > 0 && ', разом із рекламними бюджетами клієнтів'}.
        </p>
        <button className="btn text" onClick={() => onView('taxes')}>
          Відкрити «Податки» ›
        </button>
      </div>
    );

  if (tile === 'net' || tile === 'free')
    return (
      <div className="income-details">
        <h3>{tile === 'net' ? 'Як пораховано «Чистими»' : 'Скільки лишається після плану'}</h3>
        <ul>
          {money.transit > 0 && (
            <>
              <Line label="Отримано від клієнтів" value={num(money.income + money.transit)} />
              <Line label="Рекламні бюджети клієнтів" value={`− ${num(money.transit)}`} />
            </>
          )}
          <Line label="Надійшло" value={num(money.income)} sum={money.transit > 0} />
          <Line label="Податки" value={`− ${num(money.tax)}`} />
          <Line label="Чистими" value={num(money.net)} sum />
          {tile === 'free' && (
            <>
              <Line label="План витрат (без податків)" value={`− ${num(planned)}`} />
              <Line label={money.net - planned >= 0 ? 'Вільно' : 'Бракує'} value={num(Math.abs(money.net - planned))} sum />
            </>
          )}
        </ul>
      </div>
    );

  if (money.source === 'transactions') {
    const accounts = new Map(data.accounts.map((a) => [a.id, a]));
    const txs = stats.transactions.filter((t) => t.type === 'income' && inPeriod(t.date, month)).sort((a, b) => b.date.localeCompare(a.date));
    return (
      <div className="income-details">
        <h3>Що надійшло на рахунки</h3>
        <ul>
          {txs.map((t) => {
            const account = accounts.get(t.accountId);
            return <Line key={t.id} date={ddmm(t.date)} label={t.note || 'Без опису'} note={account?.name} value={num(toUAH(t.amount, account?.currency ?? 'UAH', data.rates) ?? 0)} />;
          })}
          <Line label="Разом" value={num(money.income)} sum />
        </ul>
        <button className="btn text" onClick={() => onView('inflows')}>
          Відкрити «Надходження» ›
        </button>
      </div>
    );
  }

  const items = inflowsOf(data, month);
  const got = items.filter((x) => received(x) > 0);
  const waiting = items.filter((x) => !x.paid);
  return (
    <div className="income-details">
      <h3>Що надійшло</h3>
      <ul>
        {got.map((x) => (
          <Line
            key={x.id}
            date={ddmm(x.date)}
            label={x.client}
            note={receivedTransit(x) > 0 && `усього ${num(received(x))}, з них реклама ${num(receivedTransit(x))}`}
            value={num(receivedOwn(x))}
          />
        ))}
        <Line label={money.transit > 0 ? 'Разом без рекламних бюджетів' : 'Разом'} value={num(money.income)} sum />
      </ul>
      {waiting.length > 0 && (
        <>
          <h3>Ще очікується</h3>
          <ul>
            {waiting.map((x) => (
              <Line key={x.id} date={ddmm(x.date)} label={x.client} note={planTransit(x) > 0 && 'без рекламного бюджету'} value={num(ownPlanUAH(x, data) ?? 0)} />
            ))}
          </ul>
        </>
      )}
      <button className="btn text" onClick={() => onView('inflows')}>
        Відкрити «Надходження» ›
      </button>
    </div>
  );
}
