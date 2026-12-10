import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatMoney, formatSigned, type MonthSummary } from '../lib/finance';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <h1>{title}</h1>
      {children}
    </div>
  );
}

export function PrimaryAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="primary-action" onClick={onClick}>
      <Plus aria-hidden size={22} /> {label}
    </button>
  );
}

/** Три плитки: Доходи / Витрати / Залишок. */
export function SummaryTiles({ summary, onIncome, incomeOpen }: { summary: MonthSummary; onIncome?: () => void; incomeOpen?: boolean }) {
  const income = (
    <>
      <span>Доходи{onIncome ? ' ›' : ''}</span>
      <strong>{formatSigned(summary.income, summary.currency)}</strong>
    </>
  );
  return (
    <div className="tiles">
      {onIncome ? (
        <button className={`tile income tile-btn${incomeOpen ? ' on' : ''}`} onClick={onIncome} aria-expanded={incomeOpen} title="Показати, з чого складаються доходи">
          {income}
        </button>
      ) : (
        <div className="tile income">{income}</div>
      )}
      <div className="tile expense">
        <span>Витрати</span>
        <strong>{formatSigned(-summary.expense, summary.currency)}</strong>
      </div>
      <div className={summary.net < 0 ? 'tile expense' : 'tile net'}>
        <span>Залишок</span>
        <strong>{formatMoney(summary.net, summary.currency)}</strong>
      </div>
    </div>
  );
}

export function ProgressBar({ ratio, tone }: { ratio: number; tone: 'ok' | 'over' }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(ratio * 100)} aria-valuemin={0}>
      <div className={`progress-fill ${tone}`} style={{ width: `${Math.min(1, ratio) * 100}%` }} />
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Tabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<[T, string]>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="toggle" role="tablist">
      {options.map(([v, label]) => (
        <button key={v} role="tab" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}
