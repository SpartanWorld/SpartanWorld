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

/** Три плитки: Доходи / Витрати / Залишок. Плитка з обробником стає кнопкою «детальніше». */
export function SummaryTiles({
  summary,
  onIncome,
  onExpense,
  onNet,
  incomeOpen,
}: {
  summary: MonthSummary;
  onIncome?: () => void;
  onExpense?: () => void;
  onNet?: () => void;
  incomeOpen?: boolean;
}) {
  const tile = (cls: string, label: string, value: string, on?: () => void, title?: string, open?: boolean) =>
    on ? (
      <button className={`${cls} tile-btn${open ? ' on' : ''}`} onClick={on} aria-expanded={open} title={title}>
        <span>{label} ›</span>
        <strong>{value}</strong>
      </button>
    ) : (
      <div className={cls}>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    );
  return (
    <div className="tiles">
      {tile('tile income', 'Доходи', formatSigned(summary.income, summary.currency), onIncome, 'Показати, з чого складаються доходи', incomeOpen)}
      {tile('tile expense', 'Витрати', formatSigned(-summary.expense, summary.currency), onExpense, 'Показати витрати по категоріях')}
      {tile(summary.net < 0 ? 'tile expense' : 'tile net', 'Залишок', formatMoney(summary.net, summary.currency), onNet, 'Відкрити звіт')}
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
