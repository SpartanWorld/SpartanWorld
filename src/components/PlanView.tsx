import { Check, ChevronDown, ChevronRight, Copy, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { centsToInput, formatMonth, newId, parseAmount } from '../lib/finance';
import { copyPlanFrom, defaultCopySource, planMonths, planTable, type PlanRow } from '../lib/plan';
import type { PlanItem } from '../lib/types';
import { Empty } from './ui';

/** 12 345,6 ₴ → «12 346» (без символу, щоб таблиця була вузькою). */
function num(cents: number) {
  return Math.round(cents / 100).toLocaleString('uk-UA');
}

interface Draft {
  id?: string;
  categoryId: string;
  name: string;
  amount: string;
  done?: boolean;
}

function Tick({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button className={`tick${on ? ' on' : ''}`} role="checkbox" aria-checked={on} aria-label={label} onClick={onClick}>
      {on && <Check aria-hidden size={14} strokeWidth={3} />}
    </button>
  );
}

/** Бюджет місяця у форматі таблиці: рядки плану, факт з операцій і позначка «оплачено». */
export function PlanView({ month }: { month: string }) {
  const { data, dispatch } = useFinance();
  const table = planTable(data, month);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const sources = planMonths(data).filter((m) => m !== month);
  const [source, setSource] = useState<string | undefined>(undefined);
  const from = source && sources.includes(source) ? source : defaultCopySource(data, month);
  const toCopy = from ? copyPlanFrom(data, from, month, newId) : [];
  const monthName = (m: string) => formatMonth(m).replace(' р.', '');
  const expenseCats = data.categories.filter((c) => c.kind === 'expense');

  const toggleOpen = (id: string) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOpen(next);
  };

  function setDone(row: PlanRow, done: boolean) {
    if (row.items.length) {
      dispatch({ type: 'plan/upsert', items: row.items.map((r) => ({ ...r.item, done })) });
    } else {
      // Категорія без рядків плану: створюємо рядок на суму ліміту (або факту), щоб зберегти позначку.
      dispatch({
        type: 'plan/upsert',
        items: [{ id: newId(), month, categoryId: row.categoryId, amount: row.plan || row.fact, done }],
      });
    }
  }

  function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const cents = parseAmount(draft.amount);
    if (!draft.categoryId) return setError('Оберіть категорію.');
    if (cents === null || cents < 0) return setError('Вкажіть суму.');
    const item: PlanItem = { id: draft.id ?? newId(), month, categoryId: draft.categoryId, amount: cents };
    if (draft.name.trim()) item.name = draft.name.trim();
    if (draft.done) item.done = true;
    dispatch({ type: 'plan/upsert', items: [item] });
    setOpen(new Set(open).add(draft.categoryId));
    setDraft(null);
    setError('');
  }

  const form = draft && (
    <form className="plan-form" onSubmit={save}>
      <select value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })} aria-label="Категорія">
        {expenseCats.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <input placeholder="На що (необовʼязково)" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-label="На що" />
      <input inputMode="decimal" placeholder="Сума, ₴" value={draft.amount} autoFocus onChange={(e) => setDraft({ ...draft, amount: e.target.value })} aria-label="Сума" />
      {error && <p className="error">{error}</p>}
      <div className="plan-form-actions">
        {draft.id && (
          <button
            type="button"
            className="btn text danger"
            onClick={() => {
              dispatch({ type: 'plan/delete', id: draft.id! });
              setDraft(null);
            }}
          >
            <Trash2 aria-hidden size={16} /> Видалити
          </button>
        )}
        <span className="grow" />
        <button type="button" className="btn ghost" onClick={() => setDraft(null)}>
          Скасувати
        </button>
        <button type="submit" className="btn">
          Зберегти
        </button>
      </div>
    </form>
  );

  const left = table.plan - table.fact;
  return (
    <section className="card plan">
      <div className="plan-summary">
        <div>
          <span className="muted small">План</span>
          <strong>{num(table.plan)} ₴</strong>
        </div>
        <div>
          <span className="muted small">Факт</span>
          <strong className={table.fact > table.plan && table.plan > 0 ? 'negative' : ''}>{num(table.fact)} ₴</strong>
        </div>
        <div>
          <span className="muted small">{left >= 0 ? 'Лишилось' : 'Понад план'}</span>
          <strong className={left >= 0 ? 'positive' : 'negative'}>{num(Math.abs(left))} ₴</strong>
        </div>
        {table.itemCount > 0 && (
          <div>
            <span className="muted small">Оплачено</span>
            <strong>
              {table.doneCount}/{table.itemCount}
            </strong>
          </div>
        )}
      </div>

      {table.rows.length === 0 ? (
        <Empty>На {formatMonth(month)} плану ще немає.</Empty>
      ) : (
        <div className="plan-table" role="table" aria-label="Бюджет на місяць">
          <div className="plan-head" role="row">
            <span role="columnheader">Категорія</span>
            <span role="columnheader">План</span>
            <span role="columnheader">Факт</span>
            <span role="columnheader" aria-label="Оплачено">
              <Check size={14} aria-hidden />
            </span>
          </div>
          {table.rows.map((row) => {
            const expandable = row.items.length > 1 || (row.items.length === 1 && !!row.items[0].item.name);
            const isOpen = open.has(row.categoryId);
            const over = row.plan > 0 && row.fact > row.plan;
            return (
              <div key={row.categoryId} className={`plan-group${row.done ? ' done' : ''}`}>
                <div className="plan-row cat" role="row">
                  <button
                    className="plan-name"
                    onClick={() =>
                      expandable
                        ? toggleOpen(row.categoryId)
                        : row.items[0]
                          ? setDraft({ id: row.items[0].item.id, categoryId: row.categoryId, name: row.items[0].item.name ?? '', amount: centsToInput(row.items[0].item.amount), done: row.items[0].item.done })
                          : setDraft({ categoryId: row.categoryId, name: '', amount: row.plan ? centsToInput(row.plan) : '' })
                    }
                    aria-expanded={expandable ? isOpen : undefined}
                  >
                    {expandable ? (isOpen ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />) : <span className="chev-space" />}
                    <i className="dot" style={{ background: row.category?.color ?? '#a9b8a0' }} />
                    <span className="plan-cat">{row.category?.name ?? 'Без категорії'}</span>
                    {expandable && <span className="muted small count">{row.items.length}</span>}
                    {row.plan === 0 && <span className="muted small"> поза планом</span>}
                  </button>
                  <span className="plan-num">{row.plan ? num(row.plan) : '—'}</span>
                  <span className={`plan-num${over ? ' negative' : row.fact > 0 ? '' : ' muted'}`}>{row.fact ? num(row.fact) : '—'}</span>
                  <Tick on={row.done} onClick={() => setDone(row, !row.done)} label={`${row.category?.name ?? ''}: оплачено`} />
                </div>
                {row.plan > 0 && row.fact > 0 && (
                  <div className="plan-bar" aria-hidden>
                    <i style={{ width: `${Math.min(100, (row.fact / row.plan) * 100)}%` }} className={over ? 'over' : ''} />
                  </div>
                )}
                {expandable &&
                  isOpen &&
                  row.items.map(({ item, fact }) => (
                    <div key={item.id} className={`plan-row sub${item.done ? ' done' : ''}`} role="row">
                      <button
                        className="plan-name"
                        onClick={() =>
                          setDraft({ id: item.id, categoryId: item.categoryId, name: item.name ?? '', amount: centsToInput(item.amount), done: item.done })
                        }
                      >
                        {item.name ?? 'Без назви'}
                      </button>
                      <span className="plan-num">{num(item.amount)}</span>
                      <span className={`plan-num${fact ? '' : ' muted'}`}>{fact ? num(fact) : '—'}</span>
                      <Tick on={!!item.done} onClick={() => dispatch({ type: 'plan/upsert', items: [{ ...item, done: !item.done }] })} label={`${item.name ?? ''}: оплачено`} />
                    </div>
                  ))}
                {expandable && isOpen && (
                  <button className="plan-add-sub" onClick={() => setDraft({ categoryId: row.categoryId, name: '', amount: '' })}>
                    <Plus size={14} aria-hidden /> Додати в «{row.category?.name}»
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {form}

      {!draft && (
        <div className="plan-actions">
          <button className="btn outline" onClick={() => setDraft({ categoryId: expenseCats[0]?.id ?? '', name: '', amount: '' })}>
            <Plus aria-hidden /> Додати рядок
          </button>
        </div>
      )}
      {!draft && from && (
        <div className="plan-copy">
          <span className="muted small">Скопіювати план з</span>
          <select value={from} onChange={(e) => setSource(e.target.value)} aria-label="Місяць, з якого копіювати план">
            {sources.map((m) => (
              <option key={m} value={m}>
                {monthName(m)}
              </option>
            ))}
          </select>
          <button
            className="btn outline sm"
            disabled={toCopy.length === 0}
            onClick={() => dispatch({ type: 'plan/upsert', items: toCopy })}
          >
            <Copy aria-hidden /> {toCopy.length ? `Скопіювати (${toCopy.length})` : 'Уже скопійовано'}
          </button>
        </div>
      )}
      <p className="muted small plan-hint">
        Факт рахується з операцій за місяць. Для рядка з назвою (напр. «ЄП») — з операцій цієї категорії, в описі яких є ця назва.
      </p>
    </section>
  );
}
