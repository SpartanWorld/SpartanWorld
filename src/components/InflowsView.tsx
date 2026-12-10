import { Copy, FileCheck2, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useFinance } from '../lib/context';
import { centsToInput, formatMonth, newId, parseAmount, shiftMonth, todayISO } from '../lib/finance';
import { clientNames, clientTotals, inflowTotals, inflowsOf, planUAH, sourceLabel, sourceOptions } from '../lib/inflows';
import { AddableSelect, CategorySelect } from './AddableSelect';
import type { CurrencyCode, Inflow } from '../lib/types';
import { Cell, Tick } from './PlanView';
import { Empty } from './ui';

const num = (cents: number) => Math.round(cents / 100).toLocaleString('uk-UA');
const SYM: Record<CurrencyCode, string> = { UAH: '₴', USD: '$', EUR: '€' };
const ddmm = (iso?: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : '—');
const monthName = (m: string) => formatMonth(m).replace(' р.', '');

interface Draft {
  id?: string;
  client: string;
  date: string;
  amount: string;
  currency: CurrencyCode;
  fact: string;
  source: string;
  categoryId: string;
  invoiced: boolean;
  paid: boolean;
  note: string;
}

function toDraft(x: Inflow): Draft {
  return {
    id: x.id,
    client: x.client,
    date: x.date ?? '',
    amount: centsToInput(x.amount),
    currency: x.currency,
    fact: x.fact != null ? centsToInput(x.fact) : '',
    source: sourceLabel(x.source),
    categoryId: x.categoryId ?? '',
    invoiced: !!x.invoiced,
    paid: !!x.paid,
    note: x.note ?? '',
  };
}

export function InflowsView({ month }: { month: string }) {
  const { data, dispatch } = useFinance();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const items = inflowsOf(data, month);
  const totals = inflowTotals(items, data);
  const today = todayISO();
  const names = clientNames(data);
  const sources = sourceOptions(data);
  const prev = shiftMonth(month, -1);
  const have = new Set(items.map((x) => x.client.trim().toLowerCase()));
  const prevToCopy = inflowsOf(data, prev).filter((x) => !have.has(x.client.trim().toLowerCase()));
  const year = Number(month.slice(0, 4));
  const yearClients = clientTotals(data, year);

  const save = (x: Inflow) => dispatch({ type: 'inflow/upsert', inflow: x });

  function togglePaid(x: Inflow) {
    if (x.paid) return save({ ...x, paid: false });
    save({ ...x, paid: true, invoiced: true, fact: x.fact ?? planUAH(x, data) ?? undefined });
  }

  function newDraft() {
    setError('');
    setDraft({
      client: '',
      date: today.startsWith(month) ? today : `${month}-01`,
      amount: '',
      currency: 'UAH',
      fact: '',
      source: 'ФОП',
      categoryId: '',
      invoiced: false,
      paid: false,
      note: '',
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const client = draft.client.trim();
    const amount = parseAmount(draft.amount);
    const fact = draft.fact.trim() ? parseAmount(draft.fact) : null;
    if (!client) return setError('Вкажіть клієнта.');
    if (amount === null || amount < 0) return setError('Вкажіть суму плану.');
    if (draft.fact.trim() && fact === null) return setError('Перевірте факт.');
    const date = draft.date || undefined;
    save({
      id: draft.id ?? newId(),
      month: date ? date.slice(0, 7) : month,
      client,
      date,
      amount,
      currency: draft.currency,
      fact: fact ?? undefined,
      paid: draft.paid || undefined,
      invoiced: draft.invoiced || draft.paid || undefined,
      source: draft.source || undefined,
      categoryId: draft.categoryId || undefined,
      note: draft.note.trim() || undefined,
    });
    setDraft(null);
  }

  const form = draft && (
    <form className="card form inflow-form" onSubmit={submit}>
      <h2>{draft.id ? 'Надходження' : 'Нове надходження'}</h2>
      <div className="grid">
        <label>
          Клієнт
          <input list="inflow-clients" autoFocus={!draft.id} value={draft.client} onChange={(e) => setDraft({ ...draft, client: e.target.value })} placeholder="Назва клієнта" />
          <datalist id="inflow-clients">
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <label>
          Дата плану (рахунок / оплата)
          <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
        </label>
        <label>
          Сума до оплати (₴, $ або €)
          <span className="inline-pair">
            <input inputMode="decimal" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} placeholder="0" />
            <select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value as CurrencyCode })} aria-label="Валюта плану">
              <option value="UAH">₴</option>
              <option value="USD">$</option>
              <option value="EUR">€</option>
            </select>
          </span>
        </label>
        {draft.currency !== 'UAH' && data.rates && parseAmount(draft.amount) ? (
          <p className="muted small wide inflow-conv">
            За сьогоднішнім курсом НБУ ≈ {num(Math.round((parseAmount(draft.amount)! * (draft.currency === 'USD' ? data.rates.USD : data.rates.EUR))))} ₴. У день оплати впишіть у «Факт», скільки зайшло в гривні.
          </p>
        ) : null}
        <label>
          Факт, ₴
          <input inputMode="decimal" value={draft.fact} onChange={(e) => setDraft({ ...draft, fact: e.target.value })} placeholder="Скільки зайшло" />
        </label>
        <label>
          Куди
          <AddableSelect
            value={draft.source}
            onChange={(v) => setDraft({ ...draft, source: v })}
            onAdd={(name) => name}
            placeholder="Напр. Готівка, Wise"
          >
            {[...new Set([...sources, ...(draft.source ? [draft.source] : [])])].map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
            <option value="">—</option>
          </AddableSelect>
        </label>
        <label>
          Категорія
          <CategorySelect kind="income" empty="—" value={draft.categoryId} onChange={(id) => setDraft({ ...draft, categoryId: id })} />
        </label>
        <label className="wide">
          Нотатка
          <input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="Напр. номер рахунку" />
        </label>
      </div>
      <div className="inflow-flags">
        <label className="check">
          <input type="checkbox" checked={draft.invoiced || draft.paid} onChange={(e) => setDraft({ ...draft, invoiced: e.target.checked })} />
          Рахунок виставлено
        </label>
        <label className="check">
          <input type="checkbox" checked={draft.paid} onChange={(e) => setDraft({ ...draft, paid: e.target.checked })} />
          Оплачено
        </label>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        {draft.id && (
          <button
            type="button"
            className="btn ghost danger"
            onClick={() => {
              if (confirm(`Видалити надходження «${draft.client}»?`)) {
                dispatch({ type: 'inflow/delete', id: draft.id! });
                setDraft(null);
              }
            }}
          >
            <Trash2 aria-hidden /> Видалити
          </button>
        )}
        <button type="button" className="btn ghost" onClick={() => setDraft(null)}>
          Скасувати
        </button>
        <button type="submit" className="btn">
          Зберегти
        </button>
      </div>
    </form>
  );

  return (
    <>
      <section className="card plan">
        <div className="plan-summary">
          <div>
            <span className="muted small">План</span>
            <strong>{num(totals.plan)} ₴</strong>
          </div>
          <div>
            <span className="muted small">Факт</span>
            <strong className="positive">{num(totals.fact)} ₴</strong>
          </div>
          <div>
            <span className="muted small">Очікується</span>
            <strong>{num(totals.pending)} ₴</strong>
          </div>
          {totals.count > 0 && (
            <div>
              <span className="muted small">Оплатили</span>
              <strong>
                {totals.paid}/{totals.count}
              </strong>
            </div>
          )}
        </div>

        {items.length === 0 ? (
          <Empty>Надходжень на {monthName(month)} ще немає. Додайте клієнта, суму і дату, коли виставити рахунок.</Empty>
        ) : (
          <div className="plan-table inflow-table" role="table" aria-label="Надходження за місяць">
            <div className="plan-head" role="row">
              <span>Клієнт</span>
              <span>План</span>
              <span>Факт</span>
              <span>✓</span>
            </div>
            {items.map((x) => {
              const late = !x.paid && !!x.date && x.date <= today;
              return (
                <div key={x.id} className={`plan-group${x.paid ? ' done' : ''}`}>
                  <div className="plan-row cat" role="row">
                    <button className="plan-open inflow-open" onClick={() => (setError(''), setDraft(toDraft(x)))}>
                      <span className="inflow-client">{x.client}</span>
                      <span className={`inflow-meta${late ? ' late' : ''}`}>
                        {ddmm(x.date)}
                        {x.source && <i>{sourceLabel(x.source)}</i>}
                        {x.invoiced && !x.paid && (
                          <i className="ok">
                            <FileCheck2 aria-hidden size={12} /> рахунок
                          </i>
                        )}
                      </span>
                    </button>
                    <span className="plan-num inflow-plan">
                      {x.currency === 'UAH' ? (
                        num(x.amount)
                      ) : (
                        <>
                          {`${SYM[x.currency]}${(x.amount / 100).toLocaleString('uk-UA', { maximumFractionDigits: 2 })}`}
                          {planUAH(x, data) !== null && <small className="muted">≈ {num(planUAH(x, data)!)} ₴</small>}
                        </>
                      )}
                    </span>
                    <Cell
                      value={x.fact ?? 0}
                      editable
                      label={`Факт ${x.client}`}
                      className={x.fact ? 'positive' : ''}
                      onSave={(v) => save({ ...x, fact: v ?? undefined, paid: v ? x.paid : x.paid })}
                    />
                    <Tick on={!!x.paid} onClick={() => togglePaid(x)} label={`Оплачено: ${x.client}`} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {form}

        {!draft && (
          <div className="plan-actions">
            <button className="btn outline" onClick={newDraft}>
              <Plus aria-hidden /> Додати надходження
            </button>
          </div>
        )}
        {!draft && prevToCopy.length > 0 && (
          <div className="plan-copy">
            <span className="muted small">{monthName(prev)}:</span>
            <button
              className="btn outline sm"
              onClick={() => dispatch({ type: 'inflows/copy', from: prev, to: month, ids: prevToCopy.map((x) => x.id) })}
            >
              <Copy aria-hidden /> Скопіювати клієнтів ({prevToCopy.length})
            </button>
          </div>
        )}
        <p className="muted small plan-hint">
          Заповнюється вручну. У дату плану дзвіночок нагадає виставити рахунок. ✓ — оплачено (факт підставиться з плану, його можна змінити подвійним натисканням).
        </p>
      </section>

      {yearClients.length > 0 && (
        <section className="card">
          <h2>Клієнти за {year}</h2>
          <ul className="inflow-clients">
            {yearClients.map((c) => (
              <li key={c.client}>
                <span>{c.client}</span>
                <span className="muted small">план {num(c.plan)}</span>
                <strong>{num(c.fact)} ₴</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

