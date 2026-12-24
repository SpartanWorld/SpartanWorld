import { ChevronDown, ChevronRight, ListPlus, Settings2 } from 'lucide-react';
import { Fragment, useState } from 'react';
import { useFinance } from '../lib/context';
import { formatMoney, formatMonth, newId, todayISO } from '../lib/finance';
import {
  DEFAULT_TAX,
  fopAccountIds,
  fopIncomeByMonth,
  groupLimit,
  paramsFor,
  planTaxes,
  taxKind,
  taxPaid,
  yearTax,
  type MonthTax,
  type TaxKind,
} from '../lib/tax';
import type { Category, PlanItem, TaxSettings, Transaction } from '../lib/types';
import { TaxDetails, type TaxDetail } from './TaxDetails';
import { ProgressBar } from './ui';

const num = (cents: number) => Math.round(cents / 100).toLocaleString('uk-UA');
const date = (iso: string) => {
  const [, m, d] = iso.split('-');
  return `${d}.${m}`;
};
const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const dateY = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};
const KIND_LABEL: Record<TaxKind, string> = { ep: 'ЄП', vz: 'Військовий збір', esv: 'ЄСВ', other: 'Інше / комісія' };
const PLAN_NAMES = { ep: 'ЄП', esv: 'ЄСВ', vz: 'Військовий збір' } as const;
const TAX_CATEGORY: Category = { id: 'cat-taxes', name: 'Податки', kind: 'expense', color: '#b5523b', icon: 'bank' };

type Scope = 'year' | 'quarter' | 'month';

export function TaxView({
  month,
  onMonth,
  onOpen,
}: {
  month: string;
  onMonth: (m: string) => void;
  /** Перейти до надходжень або операцій місяця. */
  onOpen: (m: string, to: 'inflows' | 'transactions') => void;
}) {
  const [detail, setDetail] = useState<{ scope: Scope; what: TaxDetail } | null>(null);
  const isOpen = (scope: Scope, what: TaxDetail) => detail?.scope === scope && detail.what === what;
  const toggle = (scope: Scope, what: TaxDetail) => setDetail(isOpen(scope, what) ? null : { scope, what });
  const { data, dispatch } = useFinance();
  const settings: TaxSettings = data.tax ?? DEFAULT_TAX;
  const year = Number(month.slice(0, 4));
  const [showSettings, setShowSettings] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const [notice, setNotice] = useState('');
  const [mode, setModeState] = useState<'quarter' | 'month'>(() =>
    localStorage.getItem('finance-app:tax-view') === 'month' ? 'month' : 'quarter',
  );
  const setMode = (m: 'quarter' | 'month') => {
    localStorage.setItem('finance-app:tax-view', m);
    setModeState(m);
  };
  const monthQuarter = Math.ceil(Number(month.slice(5, 7)) / 3);
  const [qPick, setQPick] = useState<number | null>(null);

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

  const qSel = quarters[(qPick ?? monthQuarter) - 1];
  const qFrom = `${year}-${String((qSel.quarter - 1) * 3 + 1).padStart(2, '0')}-01`;
  const qTo = `${year}-${String(qSel.quarter * 3).padStart(2, '0')}-31`;
  const qPaid = taxPaid(data, qFrom, qTo);
  // ЄП і ВЗ за квартал платять після кварталу: враховуємо сплати до строку сплати.
  const qPaidLate = taxPaid(data, qFrom, qSel.payBy);
  const qRows: Array<[TaxKind, number, number]> = [
    ['ep', qSel.ep, qPaidLate.ep],
    ['esv', qSel.esv, qPaid.esv],
    ['vz', qSel.vz, qPaidLate.vz],
    ['other', 0, qPaid.other],
  ];
  const qDue = qSel.ep + qSel.vz + qSel.esv;
  const qPaidSum = qPaidLate.ep + qPaidLate.vz + qPaid.esv;
  const nextYearQ4 = qSel.quarter === 4 ? `, подається вже в ${year + 1} році` : '';

  // Розшифровка відкритої плитки чи рядка.
  const scopes: Record<Scope, { months: MonthTax[]; paid: Transaction[] }> = {
    year: { months: quarters.flatMap((q) => q.months).filter((m) => m.month < today.slice(0, 7)), paid: paidYear.items },
    quarter: {
      months: qSel.months,
      // Як і в сумах: ЄП і ВЗ — до строку сплати після кварталу, решта — у межах кварталу.
      paid: [
        ...qPaidLate.items.filter((t) => ['ep', 'vz'].includes(taxKind(t.note))),
        ...qPaid.items.filter((t) => !['ep', 'vz'].includes(taxKind(t.note))),
      ],
    },
    month: { months: [thisMonth], paid: monthPaid.items },
  };
  const panel = (scope: Scope, what: TaxDetail) =>
    isOpen(scope, what) && <TaxDetails key={what} what={what} {...scopes[scope]} settings={settings} countOther={scope === 'year'} onOpen={onOpen} />;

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
            <button className={`tile-btn${isOpen('year', 'due') ? ' on' : ''}`} aria-expanded={isOpen('year', 'due')} onClick={() => toggle('year', 'due')}>
              <span className="muted small">Нараховано ›</span>
              <strong>{num(accruedSoFar)} ₴</strong>
            </button>
            <button className={`tile-btn${isOpen('year', 'paid') ? ' on' : ''}`} aria-expanded={isOpen('year', 'paid')} onClick={() => toggle('year', 'paid')}>
              <span className="muted small">Сплачено ›</span>
              <strong>{num(paidYear.total)} ₴</strong>
            </button>
            <button className={`tile-btn${isOpen('year', 'left') ? ' on' : ''}`} aria-expanded={isOpen('year', 'left')} onClick={() => toggle('year', 'left')}>
              <span className="muted small">{paidYear.total >= accruedSoFar ? 'Переплата' : 'Борг'} ›</span>
              <strong className={paidYear.total >= accruedSoFar ? 'positive' : 'negative'}>{num(Math.abs(paidYear.total - accruedSoFar))} ₴</strong>
            </button>
        </div>
        {(['due', 'paid', 'left'] as const).map((w) => panel('year', w))}
        {next && (
          <p className="tax-next">
            Найближчий строк: ЄП і ВЗ за {next.quarter} квартал — до <strong>{date(next.payBy)}</strong> ({num(next.ep + next.vz)} ₴),
            ЄСВ — до <strong>{date(next.esvBy)}</strong> ({num(next.esv)} ₴), декларація — до <strong>{date(next.declareBy)}</strong>.
          </p>
        )}
      </section>

      <div className="chip-wrap tax-mode" role="tablist" aria-label="Період">
        <button role="tab" aria-selected={mode === 'quarter'} className={`chip${mode === 'quarter' ? ' on' : ''}`} onClick={() => setMode('quarter')}>
          Квартал
        </button>
        <button role="tab" aria-selected={mode === 'month'} className={`chip${mode === 'month' ? ' on' : ''}`} onClick={() => setMode('month')}>
          Місяць
        </button>
      </div>

      {mode === 'quarter' && (
        <section className="card">
          <div className="tax-head">
            <h2>
              {ROMAN[qSel.quarter]} квартал {year}
            </h2>
            <span className="chip-wrap">
              {quarters.map((q) => (
                <button key={q.quarter} className={`chip sm${q.quarter === qSel.quarter ? ' on' : ''}`} onClick={() => setQPick(q.quarter)}>
                  {ROMAN[q.quarter]}
                </button>
              ))}
            </span>
          </div>
          <div className="plan-summary">
            <button className={`tile-btn${isOpen('quarter', 'income') ? ' on' : ''}`} aria-expanded={isOpen('quarter', 'income')} onClick={() => toggle('quarter', 'income')}>
              <span className="muted small">Дохід ФОП ›</span>
              <strong>{num(qSel.income)} ₴</strong>
            </button>
            <button className={`tile-btn${isOpen('quarter', 'due') ? ' on' : ''}`} aria-expanded={isOpen('quarter', 'due')} onClick={() => toggle('quarter', 'due')}>
              <span className="muted small">Податки ›</span>
              <strong>{num(qDue)} ₴</strong>
            </button>
            <button className={`tile-btn${isOpen('quarter', 'left') ? ' on' : ''}`} aria-expanded={isOpen('quarter', 'left')} onClick={() => toggle('quarter', 'left')}>
              <span className="muted small">{qPaidSum >= qDue ? 'Сплачено' : 'Лишилось сплатити'} ›</span>
              <strong className={qPaidSum >= qDue ? 'positive' : 'negative'}>{num(qPaidSum >= qDue ? qPaidSum : qDue - qPaidSum)} ₴</strong>
            </button>
          </div>
          {(['income', 'due', 'left'] as const).map((w) => panel('quarter', w))}
          <div className="plan-table tax-table">
            <div className="plan-head">
              <span>Податок</span>
              <span>Нарах.</span>
              <span>Сплачено</span>
              <span />
            </div>
            {qRows
              .filter(([k, plan, paid]) => k !== 'other' || paid > 0 || plan > 0)
              .map(([k, plan, paid]) => (
                <Fragment key={k}>
                  <button className="plan-row clickable" aria-expanded={isOpen('quarter', k)} onClick={() => toggle('quarter', k)}>
                    <span className="plan-name tax-link">{KIND_LABEL[k]}</span>
                    <span className="plan-num">{plan ? num(plan) : '—'}</span>
                    <span className={`plan-num ${paid >= plan && plan > 0 ? 'positive' : ''}`}>{paid ? num(paid) : '—'}</span>
                    <span />
                  </button>
                  {panel('quarter', k)}
                </Fragment>
              ))}
          </div>
          <ul className="tax-deadlines">
            <li>
              Декларація за {ROMAN[qSel.quarter]} кв. — до <strong>{dateY(qSel.declareBy)}</strong>
              {nextYearQ4}
            </li>
            <li>
              ЄП і військовий збір — до <strong>{dateY(qSel.payBy)}</strong>
            </li>
            <li>
              ЄСВ — до <strong>{dateY(qSel.esvBy)}</strong>
            </li>
          </ul>
          <div className="tax-q tax-q-months">
            <div className="tax-q-head">
              <span>Місяць</span>
              <span>Дохід</span>
              <span>ЄП</span>
              <span>ВЗ</span>
              <span>ЄСВ</span>
            </div>
            {qSel.months.map((m) => (
              <button key={m.month} className="tax-q-row clickable" title="Відкрити місяць" onClick={() => (onMonth(m.month), setQPick(null), setDetail(null), setMode('month'))}>
                <span className="tax-link">{formatMonth(m.month).replace(/ \d{4}.*$/, '')}</span>
                <span>{num(m.income)}</span>
                <span>{num(m.ep)}</span>
                <span>{num(m.vz)}</span>
                <span>{num(m.esv)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {mode === 'month' && (
      <section className="card">
        <h2>{monthName}: план і факт</h2>
        <button className="link-btn small" aria-expanded={isOpen('month', 'income')} onClick={() => toggle('month', 'income')}>
          Дохід ФОП за місяць: {formatMoney(income.get(month) ?? 0)} ›
        </button>
        {panel('month', 'income')}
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
              <Fragment key={k}>
                <button className="plan-row clickable" aria-expanded={isOpen('month', k)} onClick={() => toggle('month', k)}>
                  <span className="plan-name tax-link">{KIND_LABEL[k]}</span>
                  <span className="plan-num">{plan ? num(plan) : '—'}</span>
                  <span className={`plan-num ${paid > plan && k !== 'other' ? 'negative' : ''}`}>{paid ? num(paid) : '—'}</span>
                  <span />
                </button>
                {panel('month', k)}
              </Fragment>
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
      )}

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
            <div
              key={q.quarter}
              role="button"
              tabIndex={0}
              onClick={() => (setMode('quarter'), setQPick(q.quarter))}
              className={`tax-q-row clickable ${next?.quarter === q.quarter ? 'next' : ''}${mode === 'quarter' && q.quarter === qSel.quarter ? ' sel' : ''}`}
            >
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
