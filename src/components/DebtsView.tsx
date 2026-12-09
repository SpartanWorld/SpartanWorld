import { ArrowDownLeft, ArrowUpRight, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { debtStates, debtTotals, type DebtState } from '../lib/debts';
import { centsToInput, CURRENCIES, formatMoney, newId, parseAmount, todayISO } from '../lib/finance';
import type { CurrencyCode, Debt } from '../lib/types';
import { Empty, ProgressBar } from './ui';

const short = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(2, 4)}`;

interface Draft {
  id?: string;
  direction: Debt['direction'];
  person: string;
  currency: CurrencyCode;
  amount: string;
  date: string;
  due: string;
  note: string;
}

export function DebtsView() {
  const { data, dispatch } = useFinance();
  const today = todayISO();
  const states = debtStates(data, today);
  const totals = debtTotals(data, today);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const active = states.filter((s) => !s.done);
  const done = states.filter((s) => s.done);

  function start(direction: Debt['direction']) {
    setError('');
    setDraft({ direction, person: '', currency: 'UAH', amount: '', date: today, due: '', note: '' });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const amount = parseAmount(draft.amount);
    if (!draft.person.trim()) return setError('Вкажіть, хто.');
    if (amount === null || amount <= 0) return setError('Вкажіть суму.');
    const old = data.debts?.find((d) => d.id === draft.id);
    const debt: Debt = { id: draft.id ?? newId(), direction: draft.direction, person: draft.person.trim(), currency: draft.currency, amount, date: draft.date || today };
    if (draft.due) debt.due = draft.due;
    if (draft.note.trim()) debt.note = draft.note.trim();
    if (old?.closed) debt.closed = true;
    dispatch({ type: 'debt/upsert', debt });
    setDraft(null);
  }

  return (
    <div className="stack">
      <div className="debt-summary">
        <div className="card">
          <span className="muted small">Мені винні</span>
          <strong className="positive">{formatMoney(totals.lent)}</strong>
        </div>
        <div className="card">
          <span className="muted small">Я винен</span>
          <strong className="negative">{formatMoney(totals.borrowed)}</strong>
        </div>
      </div>

      {draft ? (
        <form className="card form" onSubmit={submit}>
          <h2>{draft.id ? 'Редагувати' : draft.direction === 'lent' ? 'Я позичив' : 'Я взяв у борг'}</h2>
          <div className="segmented">
            <button type="button" className={draft.direction === 'lent' ? 'seg active income' : 'seg'} onClick={() => setDraft({ ...draft, direction: 'lent' })}>
              Мені винні
            </button>
            <button type="button" className={draft.direction === 'borrowed' ? 'seg active expense' : 'seg'} onClick={() => setDraft({ ...draft, direction: 'borrowed' })}>
              Я винен
            </button>
          </div>
          <div className="grid">
            <label>
              {draft.direction === 'lent' ? 'Кому позичив' : 'У кого взяв'}
              <input autoFocus value={draft.person} onChange={(e) => setDraft({ ...draft, person: e.target.value })} />
            </label>
            <label>
              Сума
              <input inputMode="decimal" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} placeholder="0" />
            </label>
            <label>
              Валюта
              <select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value as CurrencyCode })}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Дата
              <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            </label>
            <label>
              Повернути до
              <input type="date" value={draft.due} onChange={(e) => setDraft({ ...draft, due: e.target.value })} />
            </label>
            <label>
              Нотатка
              <input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="необовʼязково" />
            </label>
          </div>
          {error && <p className="error">{error}</p>}
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => setDraft(null)}>
              Скасувати
            </button>
            <button type="submit" className="btn">
              Зберегти
            </button>
          </div>
        </form>
      ) : (
        <div className="debt-add">
          <button className="btn" onClick={() => start('lent')}>
            <ArrowUpRight aria-hidden size={18} /> Я позичив
          </button>
          <button className="btn outline" onClick={() => start('borrowed')}>
            <ArrowDownLeft aria-hidden size={18} /> Я взяв у борг
          </button>
        </div>
      )}

      {states.length === 0 && !draft && <Empty>Боргів немає. Записуйте, кому позичили й у кого взяли, щоб нічого не забути.</Empty>}

      {active.map((s) => (
        <DebtCard
          key={s.debt.id}
          state={s}
          open={open === s.debt.id}
          onToggle={() => setOpen(open === s.debt.id ? null : s.debt.id)}
          onEdit={() =>
            setDraft({
              id: s.debt.id,
              direction: s.debt.direction,
              person: s.debt.person,
              currency: s.debt.currency,
              amount: centsToInput(s.debt.amount),
              date: s.debt.date,
              due: s.debt.due ?? '',
              note: s.debt.note ?? '',
            })
          }
        />
      ))}

      {done.length > 0 && (
        <button className="link-btn" onClick={() => setShowDone(!showDone)}>
          <ChevronDown size={15} className={showDone ? 'flip' : ''} /> Повернені ({done.length})
        </button>
      )}
      {showDone &&
        done.map((s) => (
          <DebtCard key={s.debt.id} state={s} open={open === s.debt.id} onToggle={() => setOpen(open === s.debt.id ? null : s.debt.id)} onEdit={() => {}} />
        ))}
    </div>
  );
}

function DebtCard({ state, open, onToggle, onEdit }: { state: DebtState; open: boolean; onToggle: () => void; onEdit: () => void }) {
  const { dispatch } = useFinance();
  const { debt, payments, paid, remaining, overdue, done } = state;
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const lent = debt.direction === 'lent';

  function pay(e: FormEvent) {
    e.preventDefault();
    const v = parseAmount(amount);
    if (v === null || v <= 0) return;
    dispatch({ type: 'debtPayment/upsert', payment: { id: newId(), debtId: debt.id, date, amount: Math.min(v, remaining || v) } });
    setAmount('');
  }

  return (
    <article className={`card debt-card ${done ? 'done' : ''} ${overdue ? 'overdue' : ''}`}>
      <button className="asset-top" onClick={onToggle} aria-expanded={open}>
        <span className={`cat-icon md ${lent ? 'debt-lent' : 'debt-borrowed'}`}>{lent ? <ArrowUpRight aria-hidden /> : <ArrowDownLeft aria-hidden />}</span>
        <div className="grow min0">
          <div className="tx-title ellipsis">{debt.person}</div>
          <div className={overdue ? 'negative small' : 'muted small'}>
            {lent ? 'винен мені' : 'я винен'}
            {debt.due ? ` · до ${short(debt.due)}${overdue ? ' — прострочено' : ''}` : ''}
            {done ? ' · повернено' : ''}
          </div>
        </div>
        <div className="asset-sum">
          <strong className={lent ? 'positive' : 'negative'}>{formatMoney(done ? debt.amount : remaining, debt.currency)}</strong>
          {paid > 0 && !done && <span className="muted small">з {formatMoney(debt.amount, debt.currency)}</span>}
        </div>
        <ChevronDown aria-hidden size={18} className={open ? 'flip' : ''} />
      </button>
      {!done && paid > 0 && <ProgressBar ratio={paid / debt.amount} tone="ok" />}
      {open && (
        <div className="asset-body">
          <p className="muted small">
            {short(debt.date)}: {lent ? 'позичив' : 'взяв'} {formatMoney(debt.amount, debt.currency)}
            {debt.note ? ` · ${debt.note}` : ''}
          </p>
          {!done && (
            <form className="asset-update" onSubmit={pay}>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Дата повернення" />
              <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Повернуто, ${debt.currency}`} aria-label="Сума повернення" />
              <button className="btn sm" type="submit">
                <Plus aria-hidden size={16} /> Записати повернення
              </button>
            </form>
          )}
          {payments.length > 0 && (
            <ul className="asset-history">
              {payments.map((p) => (
                <li key={p.id}>
                  <span className="muted">{short(p.date)}</span>
                  <span className="grow">повернення {formatMoney(p.amount, debt.currency)}</span>
                  <button className="icon-btn sm danger" aria-label={`Видалити повернення ${short(p.date)}`} onClick={() => dispatch({ type: 'debtPayment/delete', id: p.id })}>
                    <Trash2 />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="asset-actions">
            {!done && (
              <button className="btn text" onClick={onEdit}>
                Змінити
              </button>
            )}
            <button className="btn text" onClick={() => dispatch({ type: 'debt/upsert', debt: { ...debt, closed: !debt.closed } })}>
              {debt.closed ? 'Відкрити знову' : 'Закрити (повернено)'}
            </button>
            <button
              className="btn text danger"
              onClick={() => confirm(`Видалити борг «${debt.person}»?`) && dispatch({ type: 'debt/delete', id: debt.id })}
            >
              Видалити
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
