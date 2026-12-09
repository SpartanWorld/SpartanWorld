import { Bitcoin, ChevronDown, Landmark, LineChart, PiggyBank, Plus, ScrollText, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { assetStates, capitalHistory, type AssetState } from '../lib/capital';
import { useFinance } from '../lib/context';
import { CURRENCIES, formatMoney, monthOf, newId, parseAmount, todayISO } from '../lib/finance';
import type { Asset, AssetKind, CurrencyCode } from '../lib/types';
import { Empty, PrimaryAction } from './ui';

const KINDS: Array<[AssetKind, string]> = [
  ['deposit', 'Депозит'],
  ['bonds', 'ОВДП'],
  ['crypto', 'Крипта'],
  ['stocks', 'Акції / фонди'],
  ['other', 'Інше'],
];
const KIND_ICON = { deposit: PiggyBank, bonds: ScrollText, crypto: Bitcoin, stocks: LineChart, other: Landmark };
const kindLabel = (k: AssetKind) => KINDS.find(([v]) => v === k)?.[1] ?? k;
const whole = (c: number) => Math.round(c / 100) * 100;
const short = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(2, 4)}`;
const pct = (r: number) => `${r >= 0 ? '+' : '−'}${Math.abs(r * 100).toFixed(1)} %`;

interface AssetDraft {
  id?: string;
  name: string;
  kind: AssetKind;
  currency: CurrencyCode;
  rate: string;
  maturity: string;
  value: string;
  invested: string;
}

export function CapitalView() {
  const { data, dispatch } = useFinance();
  const today = todayISO();
  const states = assetStates(data, today);
  const active = states.filter((s) => !s.asset.archived);
  const total = active.reduce((s, x) => s + (x.valueUAH ?? 0), 0);
  const invested = active.reduce((s, x) => s + (x.investedUAH ?? 0), 0);
  const history = capitalHistory(data, monthOf(today), 12);
  const [draft, setDraft] = useState<AssetDraft | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  function startNew() {
    setError('');
    setDraft({ name: '', kind: 'deposit', currency: 'UAH', rate: '', maturity: '', value: '', invested: '' });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    if (!draft.name.trim()) return setError('Вкажіть назву.');
    const asset: Asset = { id: draft.id ?? newId(), name: draft.name.trim(), kind: draft.kind, currency: draft.currency };
    const rate = draft.rate.trim() ? Number(draft.rate.replace(',', '.')) : undefined;
    if (rate !== undefined && Number.isFinite(rate)) asset.rate = rate;
    if (draft.maturity) asset.maturity = draft.maturity;
    const old = data.assets?.find((a) => a.id === asset.id);
    if (old?.archived) asset.archived = true;
    if (!draft.id) {
      const value = parseAmount(draft.value);
      if (value === null) return setError('Вкажіть поточну вартість.');
      const inv = draft.invested.trim() ? parseAmount(draft.invested) : value;
      if (inv === null) return setError('Перевірте суму вкладень.');
      dispatch({ type: 'asset/upsert', asset });
      dispatch({ type: 'assetValue/upsert', value: { id: newId(), assetId: asset.id, date: today, value, invested: inv } });
    } else {
      dispatch({ type: 'asset/upsert', asset });
    }
    setDraft(null);
  }

  const max = Math.max(1, ...history.map((h) => h.value));
  const hasHistory = history.some((h) => h.value > 0);

  return (
    <div className="stack">
      <section className="card hero capital-hero">
        <span className="hero-label">Капітал</span>
        <div className="hero-value">{formatMoney(whole(total))}</div>
        {invested > 0 && (
          <p className="hero-note">
            Вкладено {formatMoney(whole(invested))} · дохід {formatMoney(whole(total - invested))} ({pct((total - invested) / invested)})
          </p>
        )}
        {hasHistory && (
          <div className="capital-bars" role="img" aria-label="Капітал по місяцях">
            {history.map((h) => (
              <div key={h.month} className="capital-bar" title={`${h.month}: ${formatMoney(whole(h.value))}`}>
                <span style={{ height: `${Math.max(2, (h.value / max) * 100)}%` }} />
                <small>{Number(h.month.slice(5))}</small>
              </div>
            ))}
          </div>
        )}
      </section>

      {draft ? (
        <form className="card form" onSubmit={submit}>
          <h2>{draft.id ? 'Редагувати актив' : 'Новий актив'}</h2>
          <div className="grid">
            <label>
              Назва
              <input autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="напр. Депозит Моно" />
            </label>
            <label>
              Вид
              <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as AssetKind, currency: e.target.value === 'crypto' ? 'USD' : draft.currency })}>
                {KINDS.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Валюта
              <select value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value as CurrencyCode })}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            {(draft.kind === 'deposit' || draft.kind === 'bonds') && (
              <>
                <label>
                  Ставка, % річних
                  <input inputMode="decimal" value={draft.rate} onChange={(e) => setDraft({ ...draft, rate: e.target.value })} placeholder="напр. 15" />
                </label>
                <label>
                  Дата погашення
                  <input type="date" value={draft.maturity} onChange={(e) => setDraft({ ...draft, maturity: e.target.value })} />
                </label>
              </>
            )}
            {!draft.id && (
              <>
                <label>
                  Вартість зараз, {draft.currency}
                  <input inputMode="decimal" value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} placeholder="0" />
                </label>
                <label>
                  Вкладено всього, {draft.currency}
                  <input inputMode="decimal" value={draft.invested} onChange={(e) => setDraft({ ...draft, invested: e.target.value })} placeholder="як вартість" />
                </label>
              </>
            )}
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
        <PrimaryAction label="Додати актив" onClick={startNew} />
      )}

      {states.length === 0 && !draft && <Empty>Додайте депозит, ОВДП чи крипту — і оновлюйте вартість, щоб бачити історію капіталу.</Empty>}

      {states.map((s) => (
        <AssetCard
          key={s.asset.id}
          state={s}
          open={open === s.asset.id}
          onToggle={() => setOpen(open === s.asset.id ? null : s.asset.id)}
          onEdit={() => {
            setError('');
            setDraft({
              id: s.asset.id,
              name: s.asset.name,
              kind: s.asset.kind,
              currency: s.asset.currency,
              rate: s.asset.rate?.toString() ?? '',
              maturity: s.asset.maturity ?? '',
              value: '',
              invested: '',
            });
          }}
          onArchive={() => dispatch({ type: 'asset/upsert', asset: { ...s.asset, archived: !s.asset.archived } })}
          onDelete={() => confirm(`Видалити «${s.asset.name}» з усією історією?`) && dispatch({ type: 'asset/delete', id: s.asset.id })}
        />
      ))}
    </div>
  );
}

function AssetCard({
  state,
  open,
  onToggle,
  onEdit,
  onArchive,
  onDelete,
}: {
  state: AssetState;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { dispatch } = useFinance();
  const { asset, value, invested, profit, ret, history } = state;
  const Icon = KIND_ICON[asset.kind];
  const [date, setDate] = useState(todayISO());
  const [newValue, setNewValue] = useState('');
  const [add, setAdd] = useState('');
  const [error, setError] = useState('');
  const daysLeft = asset.maturity ? Math.ceil((Date.parse(asset.maturity) - Date.parse(todayISO())) / 86_400_000) : null;

  function update(e: FormEvent) {
    e.preventDefault();
    const v = parseAmount(newValue);
    if (v === null) return setError('Вкажіть вартість.');
    const extra = add.trim() ? parseAmount(add) : 0;
    if (extra === null) return setError('Перевірте суму поповнення.');
    dispatch({ type: 'assetValue/upsert', value: { id: newId(), assetId: asset.id, date, value: v, invested: invested + extra } });
    setNewValue('');
    setAdd('');
    setError('');
  }

  return (
    <article className={`card asset-card ${asset.archived ? 'archived' : ''}`}>
      <button className="asset-top" onClick={onToggle} aria-expanded={open}>
        <span className="cat-icon md neutral">
          <Icon aria-hidden />
        </span>
        <div className="grow min0">
          <div className="tx-title ellipsis">{asset.name}</div>
          <div className="muted small">
            {kindLabel(asset.kind)}
            {asset.rate ? ` · ${asset.rate} %` : ''}
            {daysLeft !== null ? (daysLeft > 0 ? ` · до ${short(asset.maturity!)} (${daysLeft} дн.)` : ' · погашено') : ''}
          </div>
        </div>
        <div className="asset-sum">
          <strong>{formatMoney(value, asset.currency)}</strong>
          {ret !== null && profit !== 0 && <span className={profit >= 0 ? 'positive small' : 'negative small'}>{pct(ret)}</span>}
        </div>
        <ChevronDown aria-hidden size={18} className={open ? 'flip' : ''} />
      </button>
      {open && (
        <div className="asset-body">
          <p className="muted small">
            Вкладено {formatMoney(invested, asset.currency)} · {profit >= 0 ? 'дохід' : 'збиток'} {formatMoney(Math.abs(profit), asset.currency)}
          </p>
          <form className="asset-update" onSubmit={update}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Дата" />
            <input inputMode="decimal" value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder={`Вартість, ${asset.currency}`} aria-label="Нова вартість" />
            <input inputMode="decimal" value={add} onChange={(e) => setAdd(e.target.value)} placeholder="Довклав, якщо є" aria-label="Довклав" />
            <button className="btn sm" type="submit">
              <Plus aria-hidden size={16} /> Оновити
            </button>
          </form>
          {error && <p className="error">{error}</p>}
          <ul className="asset-history">
            {[...history].reverse().map((h) => (
              <li key={h.id}>
                <span className="muted">{short(h.date)}</span>
                <span className="grow">{formatMoney(h.value, asset.currency)}</span>
                {h.invested !== undefined && <span className="muted small">вкл. {Math.round(h.invested / 100).toLocaleString('uk-UA')}</span>}
                <button className="icon-btn sm danger" aria-label={`Видалити запис ${short(h.date)}`} onClick={() => dispatch({ type: 'assetValue/delete', id: h.id })}>
                  <Trash2 />
                </button>
              </li>
            ))}
          </ul>
          <div className="asset-actions">
            <button className="btn text" onClick={onEdit}>
              Змінити
            </button>
            <button className="btn text" onClick={onArchive}>
              {asset.archived ? 'Повернути' : 'Закрито / в архів'}
            </button>
            <button className="btn text danger" onClick={onDelete}>
              Видалити
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
