import { ChevronDown, ChevronRight, ListPlus, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { useFinance } from '../lib/context';
import { formatMoney, formatMonth, newId, todayISO } from '../lib/finance';
import {
  DEFAULT_TAX,
  fopAccountIds,
  fopIncomeByMonth,
  groupLimit,
  paramsFor,
  planTaxes,
  taxPaid,
  yearTax,
  type TaxKind,
} from '../lib/tax';
import type { Category, PlanItem, TaxSettings } from '../lib/types';
import { ProgressBar } from './ui';

const num = (cents: number) => Math.round(cents / 100).toLocaleString('uk-UA');
const date = (iso: string) => {
  const [, m, d] = iso.split('-');
  return `${d}.${m}`;
};
const KIND_LABEL: Record<TaxKind, string> = { ep: 'ЄП', vz: 'Військовий збір', esv: 'ЄСВ', other: 'Інше / комісія' };
const PLAN_NAMES = { ep: 'ЄП', esv: 'ЄСВ', vz: 'Військовий збір' } as const;
const TAX_CATEGORY: Category = { id: 'cat-taxes', name: 'Податки', kind: 'expense', color: '#b5523b', icon: 'bank' };

export function TaxView({ month }: { month: string }) {
  const { data, dispatch } = useFinance();
  const settings: TaxSettings = data.tax ?? DEFAULT_TAX;
  const year = Number(month.slice(0, 4));
  const [showSettings, setShowSettings] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const [notice, setNotice] = useState('');

  const quarters = yearTax(data, settings, year);
  const income = fopIncomeByMonth(data, settings);
  const yearIncome = quarters.reduce((s, q) => s + q.income, 0);
  const limit = groupLimit(settings.group, year);
  const today = todayISO();
  // Нараховано за завершені місяці (поточний ще триває і зазвичай сплачується пізніше).
  const accruedSoFar = quarters
    .flatMap((q) => q.months)
    .filter((m) => m.month < today.slice(0, 7))
    .reduce((s, m) => s + m.ep + m.vz + m.esv, 0);
  const paidYear = taxPaid(data, `${year}-01-01`, `${year}-12-31`);
  const monthPaid = taxPaid(data, `${month}-01`, `${month}-31`);
  const thisMonth = quarters.flatMap((q) => q.months).find((m) => m.month === month)!;
  const next = quarters.find((q) => q.payBy >= today);
  const params = paramsFor(year);
  const fopIds = fopAccountIds(data, settings);
  const monthName = formatMonth(month).replace(' р.', '');

  function update(patch: Partial<TaxSettings>) {
    dispatch({ type: 'tax/set', tax: { ...settings, ...patch } });
  }

  function addToPlan() {
    const t = planTaxes(data, settings, month);
    const cat = data.categories.find((c) => c.kind === 'expense' && /податк/i.test(c.name)) ?? TAX_CATEGORY;
    if (cat === TAX_CATEGORY) dispatch({ type: 'category/ensure', category: TAX_CATEGORY });
    const existing = (data.plan ?? []).filter((p) => p.month === month && p.categoryId === cat.id);
    const items: PlanItem[] = (Object.keys(PLAN_NAMES) as Array<keyof typeof PLAN_NAMES>).map((k) => {
      const name = PLAN_NAMES[k];
      const found = existing.find((p) => (p.name ?? '').trim().toLowerCase() === name.toLowerCase());
      return { ...(found ?? { id: newId(), month, categoryId: cat.id, name }), amount: t[k] };
    });
    dispatch({ type: 'plan/upsert', items });
    setNotice(`Додано в план на ${monthName.toLowerCase()}: ЄП ${num(t.ep)}, ЄСВ ${num(t.esv)}, ВЗ ${num(t.vz)} ₴.`);
  }

  const rows: Array<[TaxKind, number, number]> = [
    ['ep', thisMonth.ep, monthPaid.ep],
    ['esv', thisMonth.esv, monthPaid.esv],
    ['vz', thisMonth.vz, monthPaid.vz],
    ['other', 0, monthPaid.other],
  ];

  return (
    <div className="stack">
      <section className="card tax-card">
        <div className="tax-head">
          <h2>ФОП {settings.group} група{settings.group === 3 ? `, ${settings.rate3 * 100} %` : ''}</h2>
          <button className="icon-btn sm" aria-label="Налаштування податків" onClick={() => setShowSettings(!showSettings)}>
            <Settings2 />
          </button>
        </div>
        {showSettings && (
          <div className="tax-settings">
            <label>
              Група
              <select value={settings.group} onChange={(e) => update({ group: Number(e.target.value) as 1 | 2 | 3 })}>
                <option value={1}>1 група</option>
                <option value={2}>2 група</option>
                <option value={3}>3 група</option>
              </select>
            </label>
            {settings.group === 3 && (
              <label>
                Ставка ЄП
                <select value={settings.rate3} onChange={(e) => update({ rate3: Number(e.target.value) as 0.05 | 0.03 })}>
                  <option value={0.05}>5 % (без ПДВ)</option>
                  <option value={0.03}>3 % (з ПДВ)</option>
                </select>
              </label>
            )}
            <fieldset>
              <legend>Доходи ФОП — з рахунків</legend>
              {data.accounts
                .filter((a) => !a.archived && a.currency === 'UAH')
                .map((a) => (
                  <label key={a.id} className="check">
                    <input
                      type="checkbox"
                      checked={fopIds.has(a.id)}
                      onChange={(e) => {
                        const next = new Set(fopIds);
                        if (e.target.checked) next.add(a.id);
                        else next.delete(a.id);
                        update({ accountIds: [...next] });
                      }}
                    />
                    {a.name}
                  </label>
                ))}
            </fieldset>
          </div>
        )}
        <div className="tax-limit">
          <div className="tax-limit-top">
            <span>Дохід за {year}</span>
            <strong>
              {num(yearIncome)} <span className="muted">/ {num(limit)} ₴</span>
            </strong>
          </div>
          <ProgressBar ratio={limit ? yearIncome / limit : 0} tone={yearIncome > limit ? 'over' : 'ok'} />
          <span className="muted small">
            {yearIncome > limit
              ? `Ліміт групи перевищено на ${formatMoney(yearIncome - limit)}`
              : `До ліміту групи лишилось ${formatMoney(limit - yearIncome)} (${Math.round((yearIncome / limit) * 100)} %)`}
          </span>
        </div>
        <div className="plan-summary">
          <div>
            <span className="muted small">Нараховано</span>
            <strong>{num(accruedSoFar)} ₴</strong>
          </div>
          <div>
            <span className="muted small">Сплачено</span>
            <strong>{num(paidYear.total)} ₴</strong>
          </div>
          <div>
            <span className="muted small">{paidYear.total >= accruedSoFar ? 'Переплата' : 'Борг'}</span>
            <strong className={paidYear.total >= accruedSoFar ? 'positive' : 'negative'}>{num(Math.abs(paidYear.total - accruedSoFar))} ₴</strong>
          </div>
        </div>
        {next && (
          <p className="tax-next">
            Найближчий строк: ЄП і ВЗ за {next.quarter} квартал — до <strong>{date(next.payBy)}</strong> ({num(next.ep + next.vz)} ₴),
            ЄСВ — до <strong>{date(next.esvBy)}</strong> ({num(next.esv)} ₴), декларація — до <strong>{date(next.declareBy)}</strong>.
          </p>
        )}
      </section>

      <section className="card">
        <h2>{monthName}: план і факт</h2>
        <p className="muted small">Дохід ФОП за місяць: {formatMoney(income.get(month) ?? 0)}</p>
        <div className="plan-table tax-table">
          <div className="plan-head">
            <span>Податок</span>
            <span>План</span>
            <span>Сплачено</span>
            <span />
          </div>
          {rows
            .filter(([k, plan, paid]) => k !== 'other' || paid > 0 || plan > 0)
            .map(([k, plan, paid]) => (
              <div key={k} className="plan-row">
                <span className="plan-name">{KIND_LABEL[k]}</span>
                <span className="plan-num">{plan ? num(plan) : '—'}</span>
                <span className={`plan-num ${paid > plan && k !== 'other' ? 'negative' : ''}`}>{paid ? num(paid) : '—'}</span>
                <span />
              </div>
            ))}
          <div className="plan-row tax-total">
            <span className="plan-name">Разом</span>
            <span className="plan-num">{num(thisMonth.ep + thisMonth.vz + thisMonth.esv)}</span>
            <span className="plan-num">{num(monthPaid.total)}</span>
            <span />
          </div>
        </div>
        {monthPaid.items.length > 0 && (
          <button className="link-btn small" onClick={() => setShowPaid(!showPaid)}>
            {showPaid ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Сплати за місяць ({monthPaid.items.length})
          </button>
        )}
        {showPaid && (
          <ul className="tax-paid">
            {monthPaid.items.map((t) => (
              <li key={t.id}>
                <span className="muted">{date(t.date)}</span>
                <span className="tax-paid-note">{t.note || 'Без опису'}</span>
                <strong>{num(t.amount)}</strong>
              </li>
            ))}
          </ul>
        )}
        <button className="btn outline" onClick={addToPlan}>
          <ListPlus aria-hidden /> Внести податки в план на {monthName.toLowerCase()}
        </button>
        {notice && <p className="muted small">{notice}</p>}
      </section>

      <section className="card">
        <h2>Квартали {year}</h2>
        <div className="tax-q">
          <div className="tax-q-head">
            <span>Кв.</span>
            <span>Дохід</span>
            <span>ЄП</span>
            <span>ВЗ</span>
            <span>ЄСВ</span>
            <span>Строк</span>
          </div>
          {quarters.map((q) => (
            <div key={q.quarter} className={`tax-q-row ${next?.quarter === q.quarter ? 'next' : ''}`}>
              <span>{q.quarter}</span>
              <span>{num(q.income)}</span>
              <span>{num(q.ep)}</span>
              <span>{num(q.vz)}</span>
              <span>{num(q.esv)}</span>
              <span>{date(q.payBy)}</span>
            </div>
          ))}
        </div>
        <p className="muted small plan-hint">
          Мінімальна зарплата {year}: {formatMoney(params.minWage)}, ЄСВ {formatMoney(Math.round(params.minWage * 0.22))} на місяць
          {params.draft ? ' (за проєктом бюджету, може змінитися)' : ''}. Сплати рахуються з категорії «Податки» та операцій з ЄП, ЄСВ,
          військовим збором або Дією в описі.
        </p>
      </section>
    </div>
  );
}
