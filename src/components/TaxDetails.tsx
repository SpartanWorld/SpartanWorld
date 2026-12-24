import { Fragment } from 'react';
import { useFinance } from '../lib/context';
import { formatMonth } from '../lib/finance';
import { fopIncomeItems, taxKind, type MonthTax, type TaxKind, type TaxSettings } from '../lib/tax';
import type { Transaction } from '../lib/types';

/** Що розгорнуто: дохід, усі нарахування, сплати, залишок або окремий податок. */
export type TaxDetail = 'income' | 'due' | 'paid' | 'left' | TaxKind;

const num = (cents: number) => `${Math.round(cents / 100).toLocaleString('uk-UA')} ₴`;
const ddmm = (iso?: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : '—');
const monthName = (m: string) => formatMonth(m).replace(/ \d{4}.*$/, '');

/** Розшифровка суми на вкладці «Податки»; кожен рядок веде до надходжень або операцій свого місяця. */
export function TaxDetails({
  what,
  months,
  paid,
  settings,
  countOther,
  onOpen,
}: {
  what: TaxDetail;
  months: MonthTax[];
  /** Сплати за цей період. */
  paid: Transaction[];
  settings: TaxSettings;
  /** Чи входять комісії та інші сплати в підсумок (як у річних плитках). */
  countOther: boolean;
  onOpen: (month: string, to: 'inflows' | 'transactions') => void;
}) {
  const { data } = useFinance();
  const items = fopIncomeItems(data, settings);
  const openIncome = (month: string) => onOpen(month, items.some((x) => x.month === month && x.source === 'transaction') ? 'transactions' : 'inflows');

  if (what === 'income')
    return (
      <div className="income-details">
        {months.map((m) => {
          const list = items.filter((x) => x.month === m.month);
          return (
            <Fragment key={m.month}>
              <h3>
                <span>{monthName(m.month)}</span>
                <span>{num(m.income)}</span>
              </h3>
              {list.length === 0 ? (
                <p className="muted small">Доходу ФОП немає.</p>
              ) : (
                <ul>
                  {list.map((x) => (
                    <li key={x.id}>
                      <button onClick={() => onOpen(m.month, x.source === 'inflow' ? 'inflows' : 'transactions')}>
                        <span className="muted small">{ddmm(x.date)}</span>
                        <span className="grow min0">{x.label}</span>
                        <strong>{num(x.amount)} ›</strong>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Fragment>
          );
        })}
      </div>
    );

  const kind = what === 'ep' || what === 'vz' || what === 'esv' || what === 'other' ? what : null;
  const accrued = (m: MonthTax) => (kind === 'other' ? 0 : kind ? m[kind] : m.ep + m.vz + m.esv);
  const accruedSum = months.reduce((s, m) => s + accrued(m), 0);
  const payments = paid
    .filter((t) => (kind ? taxKind(t.note) === kind : countOther || taxKind(t.note) !== 'other'))
    .sort((a, b) => a.date.localeCompare(b.date));
  const paidSum = payments.reduce((s, t) => s + t.amount, 0);
  const note = (m: MonthTax) => {
    if (kind === 'esv') return '22 % мінімальної зарплати';
    if (!kind) return `ЄП ${num(m.ep)} · ВЗ ${num(m.vz)} · ЄСВ ${num(m.esv)}`;
    if (settings.group !== 3) return 'фіксована сума';
    return `${kind === 'ep' ? settings.rate3 * 100 : 1} % від ${num(m.income)}`;
  };

  return (
    <div className="income-details">
      {what !== 'paid' && kind !== 'other' && (
        <>
          <h3>
            <span>Нараховано</span>
            <span>{num(accruedSum)}</span>
          </h3>
          <ul>
            {months.map((m) => (
              <li key={m.month}>
                <button onClick={() => openIncome(m.month)} title="Відкрити надходження місяця">
                  <span className="grow min0">
                    {monthName(m.month)}
                    <span className="muted small parts">{note(m)}</span>
                  </span>
                  <strong>{num(accrued(m))} ›</strong>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {what !== 'due' && (
        <>
          <h3>
            <span>Сплачено</span>
            <span>{num(paidSum)}</span>
          </h3>
          {payments.length === 0 ? (
            <p className="muted small">Сплат ще немає. Вони зʼявляться з операцій категорії «Податки» або з ЄП, ЄСВ, військовим збором в описі.</p>
          ) : (
            <ul>
              {payments.map((t) => (
                <li key={t.id}>
                  <button onClick={() => onOpen(t.date.slice(0, 7), 'transactions')} title="Відкрити операції місяця">
                    <span className="muted small">{ddmm(t.date)}</span>
                    <span className="grow min0">{t.note || 'Без опису'}</span>
                    <strong>{num(t.amount)} ›</strong>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {what !== 'due' && what !== 'paid' && kind !== 'other' && (
        <h3>
          <span>{accruedSum > paidSum ? 'Лишилось сплатити' : 'Переплата'}</span>
          <span>{num(Math.abs(accruedSum - paidSum))}</span>
        </h3>
      )}
    </div>
  );
}
