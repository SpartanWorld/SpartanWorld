import { Check, ChevronDown, ChevronRight, Copy, GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useFinance } from '../lib/context';
import { centsToInput, formatMonth, newId, parseAmount } from '../lib/finance';
import { incomeBreakdown } from '../lib/budgetIncome';
import { copyPlanFrom, defaultCopySource, planMonths, planTable, type PlanRow } from '../lib/plan';
import type { PlanItem } from '../lib/types';
import { CategoryIcon } from '../lib/icons';
import { Empty } from './ui';
import { CategorySelect } from './AddableSelect';
import { InlineText } from './InlineText';
import { IncomeDetails, type IncomeTile } from './IncomeDetails';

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

/** Число в таблиці; подвійний клік (або Enter) — редагування. Порожнє значення — скинути. */
export function Cell({
  value,
  editable,
  manual,
  className = '',
  label,
  onSave,
  onLocked,
}: {
  value: number;
  editable: boolean;
  manual?: boolean;
  className?: string;
  label: string;
  onSave: (cents: number | null) => void;
  onLocked?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const start = () => {
    if (!editable) return onLocked?.();
    setText(value ? centsToInput(value) : '');
    setEditing(true);
  };
  if (editing) {
    const commit = () => {
      setEditing(false);
      const t = text.trim();
      if (t === '') return onSave(null);
      const v = parseAmount(t);
      if (v !== null && v !== value) onSave(v);
    };
    return (
      <input
        className="plan-cell-input"
        inputMode="decimal"
        autoFocus
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') setEditing(false);
        }}
      />
    );
  }
  return (
    <span
      className={`plan-num cell ${className}${manual ? ' manual' : ''}`}
      role="button"
      tabIndex={0}
      title={editable ? 'Двічі натисніть, щоб змінити' : 'Розгорніть, щоб змінити пункти'}
      aria-label={`${label}: ${value ? num(value) : 'немає'}`}
      onDoubleClick={start}
      onKeyDown={(e) => e.key === 'Enter' && start()}
    >
      {value ? num(value) : '—'}
    </span>
  );
}

export function Tick({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button className={`tick${on ? ' on' : ''}`} role="checkbox" aria-checked={on} aria-label={label} onClick={onClick}>
      {on && <Check aria-hidden size={14} strokeWidth={3} />}
    </button>
  );
}

/** Бюджет місяця у форматі таблиці: рядки плану, факт з операцій і позначка «оплачено». */
export function PlanView({ month, onView }: { month: string; onView: (v: 'inflows' | 'taxes') => void }) {
  const { data, stats, dispatch } = useFinance();
  const table = planTable(stats, month);
  const money = incomeBreakdown(stats, month, data);
  const planNoTax = table.rows.filter((r) => !/податк/i.test(r.category?.name ?? '')).reduce((sum, r) => sum + r.plan, 0);
  const free = money.net - planNoTax;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [tile, setTile] = useState<IncomeTile | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const sources = planMonths(data).filter((m) => m !== month);
  const [source, setSource] = useState<string | undefined>(undefined);
  const from = source && sources.includes(source) ? source : defaultCopySource(data, month);
  const toCopy = from ? copyPlanFrom(data, from, month, newId) : [];
  const monthName = (m: string) => formatMonth(m).replace(' р.', '');
  const expenseCats = data.categories.filter((c) => c.kind === 'expense');

  const items = (data.plan ?? []).filter((p) => p.month === month);
  const catName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? '?';
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const baseOrder = table.rows.map((r) => r.categoryId);
  const rows = drag ? drag.order.map((id) => table.rows.find((r) => r.categoryId === id)!).filter(Boolean) : table.rows;

  function startDrag(e: ReactPointerEvent<HTMLElement>, id: string) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, order: baseOrder });
  }

  function moveDrag(e: ReactPointerEvent<HTMLElement>) {
    if (!drag) return;
    const y = e.clientY;
    const others = drag.order.filter((id) => id !== drag.id);
    let index = others.length;
    for (let k = 0; k < others.length; k++) {
      const el = rowRefs.current.get(others[k]);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (y < r.top + r.height / 2) {
        index = k;
        break;
      }
    }
    const next = [...others.slice(0, index), drag.id, ...others.slice(index)];
    if (next.join() !== drag.order.join()) setDrag({ ...drag, order: next });
  }

  function endDrag() {
    if (!drag) return;
    if (drag.order.join() !== baseOrder.join()) {
      // Зберігаємо повний порядок: нові категорії з попереднього порядку лишаються в кінці.
      const rest = (data.planOrder ?? []).filter((id) => !drag.order.includes(id));
      dispatch({ type: 'planOrder/set', order: [...drag.order, ...rest] });
    }
    setDrag(null);
  }

  // Перетягування пунктів плану: у межах категорії та між категоріями.
  const itemRefs = useRef(new Map<string, HTMLDivElement>());
  const [move, setMove] = useState<{ id: string; categoryId: string; beforeId: string | null } | null>(null);

  function moveItem(e: ReactPointerEvent<HTMLElement>) {
    if (!move) return;
    const y = e.clientY;
    if (y < 110) window.scrollBy(0, -12);
    else if (y > window.innerHeight - 110) window.scrollBy(0, 12);
    const target = table.rows.find((r) => {
      const box = rowRefs.current.get(r.categoryId)?.getBoundingClientRect();
      return box && y >= box.top && y < box.bottom;
    });
    if (!target) return;
    const before = target.items.find(({ item }) => {
      const box = item.id !== move.id && itemRefs.current.get(item.id)?.getBoundingClientRect();
      return box && y < box.top + box.height / 2;
    });
    // На згорнуту категорію чи її заголовок без видимих пунктів — у кінець.
    const beforeId = before?.item.id ?? null;
    if (target.categoryId !== move.categoryId || beforeId !== move.beforeId) setMove({ ...move, categoryId: target.categoryId, beforeId });
  }

  function endMove() {
    if (!move) return;
    const from = items.find((i) => i.id === move.id);
    const siblings = items.filter((i) => i.categoryId === move.categoryId);
    const next = siblings[siblings.findIndex((i) => i.id === move.id) + 1]?.id ?? null;
    if (from && (from.categoryId !== move.categoryId || next !== move.beforeId)) {
      dispatch({ type: 'plan/move', id: move.id, categoryId: move.categoryId, beforeId: move.beforeId });
      if (from.categoryId !== move.categoryId) setOpen(new Set(open).add(move.categoryId));
    }
    setMove(null);
  }

  function assign(txId: string, itemId: string) {
    const t = data.transactions.find((x) => x.id === txId);
    if (!t) return;
    const next = { ...t };
    if (itemId) next.planItemId = itemId;
    else delete next.planItemId;
    dispatch({ type: 'transaction/upsert', transaction: next });
  }

  function renameTx(txId: string, note: string) {
    const t = data.transactions.find((x) => x.id === txId);
    if (!t) return;
    const next = { ...t };
    if (note) next.note = note;
    else delete next.note;
    dispatch({ type: 'transaction/upsert', transaction: next });
  }

  function savePlan(row: PlanRow, v: number | null) {
    if (row.items.length === 1) {
      if (v === null) dispatch({ type: 'plan/delete', id: row.items[0].item.id });
      else dispatch({ type: 'plan/upsert', items: [{ ...row.items[0].item, amount: v }] });
    } else if (row.items.length === 0 && v !== null) {
      dispatch({ type: 'plan/upsert', items: [{ id: newId(), month, categoryId: row.categoryId, amount: v }] });
    }
  }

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
      <CategorySelect kind="expense" empty={null} value={draft.categoryId} onChange={(id) => setDraft({ ...draft, categoryId: id })} ariaLabel="Категорія" />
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
      <div className="plan-summary income-strip" title={money.source === 'inflows' ? 'З вкладки «Надходження»' : 'З доходів на рахунках'}>
        {(
          [
            ['income', 'Надійшло', money.income, 'positive'],
            ['tax', 'Податки', money.tax, ''],
            ['net', 'Чистими', money.net, ''],
            ['free', free >= 0 ? 'Вільно після плану' : 'Бракує на план', Math.abs(free), free >= 0 ? 'positive' : 'negative'],
          ] as Array<[IncomeTile, string, number, string]>
        ).map(([id, label, value, tone]) => (
          <button key={id} className={`tile-btn${tile === id ? ' on' : ''}`} aria-expanded={tile === id} onClick={() => setTile(tile === id ? null : id)}>
            <span className="muted small">{label} ›</span>
            <strong className={tone}>{num(value)} ₴</strong>
            {id === 'income' && money.expected > 0 && <span className="muted tiny">+ {num(money.expected)} очікується</span>}
          </button>
        ))}
      </div>
      {tile && <IncomeDetails tile={tile} month={month} money={money} planned={planNoTax} onView={onView} />}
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
          {rows.map((row) => {
            const isOpen = open.has(row.categoryId);
            const over = row.plan > 0 && row.fact > row.plan;
            const single = row.items.length === 0 || (row.items.length === 1 && !row.items[0].item.name);
            return (
              <div
                key={row.categoryId}
                ref={(el) => {
                  if (el) rowRefs.current.set(row.categoryId, el);
                  else rowRefs.current.delete(row.categoryId);
                }}
                className={`plan-group${row.done ? ' done' : ''}${drag?.id === row.categoryId ? ' dragging' : ''}${
                  move?.categoryId === row.categoryId ? (move.beforeId ? ' drop-into' : ' drop-into drop-end') : ''
                }`}
              >
                <div className="plan-row cat" role="row">
                  <div className="plan-name">
                    <span
                      className="drag-handle"
                      aria-label={`Перетягнути «${row.category?.name ?? ''}»`}
                      title="Затисніть і перетягніть"
                      onPointerDown={(e) => startDrag(e, row.categoryId)}
                      onPointerMove={moveDrag}
                      onPointerUp={endDrag}
                      onPointerCancel={() => setDrag(null)}
                    >
                      <GripVertical size={14} aria-hidden />
                    </span>
                    <button className="plan-open" onClick={() => toggleOpen(row.categoryId)} aria-expanded={isOpen}>
                      {isOpen ? <ChevronDown size={15} aria-hidden /> : <ChevronRight size={15} aria-hidden />}
                      <CategoryIcon category={row.category} size="xs" />
                      <span className="plan-cat">{row.category?.name ?? 'Без категорії'}</span>
                      {row.items.length > 1 || (row.items.length === 1 && row.items[0].item.name) ? (
                        <span className="muted small count">{row.items.length}</span>
                      ) : null}
                      {row.plan === 0 && <span className="muted small unplanned"> поза планом</span>}
                    </button>
                  </div>
                  <Cell
                    value={row.plan}
                    editable={single}
                    label={`План: ${row.category?.name ?? ''}`}
                    onSave={(v) => savePlan(row, v)}
                    onLocked={() => toggleOpen(row.categoryId)}
                  />
                  <Cell
                    value={row.fact}
                    editable
                    manual={row.manual}
                    className={over ? 'negative' : row.fact > 0 ? '' : 'muted'}
                    label={`Факт: ${row.category?.name ?? ''}`}
                    onSave={(v) => dispatch({ type: 'planFact/set', month, categoryId: row.categoryId, amount: v, id: newId() })}
                  />
                  <Tick on={row.done} onClick={() => setDone(row, !row.done)} label={`${row.category?.name ?? ''}: оплачено`} />
                </div>
                {row.plan > 0 && row.fact > 0 && (
                  <div className="plan-bar" aria-hidden>
                    <i style={{ width: `${Math.min(100, (row.fact / row.plan) * 100)}%` }} className={over ? 'over' : ''} />
                  </div>
                )}
                {isOpen &&
                  row.items
                    .filter(({ item }) => !single || item.name)
                    .map(({ item, fact, manual }) => (
                      <div
                        key={item.id}
                        ref={(el) => {
                          if (el) itemRefs.current.set(item.id, el);
                          else itemRefs.current.delete(item.id);
                        }}
                        className={`plan-row sub${item.done ? ' done' : ''}${move?.id === item.id ? ' moving' : ''}${move?.beforeId === item.id ? ' drop-before' : ''}`}
                        role="row"
                      >
                        <span className="plan-name">
                          <span
                            className="drag-handle"
                            aria-label={`Перетягнути «${item.name ?? ''}»`}
                            title="Перетягніть, щоб змінити порядок або перенести в іншу категорію"
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.currentTarget.setPointerCapture(e.pointerId);
                              const at = row.items.findIndex((r) => r.item.id === item.id);
                              setMove({ id: item.id, categoryId: row.categoryId, beforeId: row.items[at + 1]?.item.id ?? null });
                            }}
                            onPointerMove={moveItem}
                            onPointerUp={endMove}
                            onPointerCancel={() => setMove(null)}
                          >
                            <GripVertical size={14} aria-hidden />
                          </span>
                          <InlineText
                            value={item.name ?? ''}
                            label={`Назва пункту ${item.name ?? ''}`}
                            onSave={(name) => {
                              const next = { ...item };
                              if (name) next.name = name;
                              else delete next.name;
                              dispatch({ type: 'plan/upsert', items: [next] });
                            }}
                          />
                          <button
                            className="icon-btn xs"
                            aria-label="Змінити пункт"
                            title="Змінити пункт або перенести в іншу категорію"
                            onClick={() =>
                              setDraft({ id: item.id, categoryId: item.categoryId, name: item.name ?? '', amount: centsToInput(item.amount), done: item.done })
                            }
                          >
                            <Pencil aria-hidden size={13} />
                          </button>
                        </span>
                        <Cell
                          value={item.amount}
                          editable
                          label={`План: ${item.name ?? ''}`}
                          onSave={(v) => v !== null && dispatch({ type: 'plan/upsert', items: [{ ...item, amount: v }] })}
                        />
                        <Cell
                          value={fact ?? 0}
                          editable
                          manual={manual}
                          className={fact ? '' : 'muted'}
                          label={`Факт: ${item.name ?? ''}`}
                          onSave={(v) => {
                            const next = { ...item };
                            if (v === null) delete next.fact;
                            else next.fact = v;
                            dispatch({ type: 'plan/upsert', items: [next] });
                          }}
                        />
                        <Tick on={!!item.done} onClick={() => dispatch({ type: 'plan/upsert', items: [{ ...item, done: !item.done }] })} label={`${item.name ?? ''}: оплачено`} />
                      </div>
                    ))}
                {isOpen && (
                  <div className="plan-open-body">
                    <button className="plan-add-sub" onClick={() => setDraft({ categoryId: row.categoryId, name: '', amount: '' })}>
                      <Plus size={14} aria-hidden /> Додати пункт у «{row.category?.name ?? 'категорію'}»
                    </button>
                    {row.manual && (
                      <p className="muted small">
                        Факт поправлено вручну (з операцій — {num(row.autoFact)}).{' '}
                        <button className="link-btn small" onClick={() => dispatch({ type: 'planFact/set', month, categoryId: row.categoryId, amount: null, id: '' })}>
                          Повернути автоматичний
                        </button>
                      </p>
                    )}
                    {row.transactions.length > 0 && (
                      <ul className="plan-txs">
                        {row.transactions.slice(0, 30).map((t) => (
                          <li key={t.id}>
                            <span className="muted">{t.date.slice(8, 10)}.{t.date.slice(5, 7)}</span>
                            {t.id.includes('#') ? (
                              <span className="plan-tx-note">{t.note || 'Без опису'}</span>
                            ) : (
                              <InlineText
                                className="plan-tx-note"
                                value={t.note ?? ''}
                                placeholder="Без опису"
                                label={`Опис операції ${t.note ?? ''}`}
                                onSave={(note) => renameTx(t.id, note)}
                              />
                            )}
                            <strong>{num(t.amount)}</strong>
                            {!t.id.includes('#') && (
                              <select
                                className="plan-assign"
                                value={t.planItemId && items.some((i) => i.id === t.planItemId) ? t.planItemId : ''}
                                aria-label={`Віднести «${t.note ?? ''}» до пункту плану`}
                                title="Перенести в інший пункт плану"
                                onChange={(e) => assign(t.id, e.target.value)}
                              >
                                <option value="">{row.category?.name ?? 'Без категорії'}</option>
                                {items.map((i) => (
                                  <option key={i.id} value={i.id}>
                                    → {catName(i.categoryId)}
                                    {i.name ? ` · ${i.name}` : ''}
                                  </option>
                                ))}
                              </select>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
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
        Двічі натисніть на план чи факт, щоб змінити (порожнє — повернути автоматичний факт). Перетягніть ⠿, щоб змінити порядок категорій і пунктів або перенести пункт в іншу категорію. Розгорніть категорію, щоб віднести покупку до іншого пункту плану.
      </p>
    </section>
  );
}
