import { formatMonth, shiftMonth } from '../lib/finance';

export function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  return (
    <div className="month-picker">
      <button aria-label="Попередній місяць" onClick={() => onChange(shiftMonth(month, -1))}>
        ‹
      </button>
      <span>{formatMonth(month)}</span>
      <button aria-label="Наступний місяць" onClick={() => onChange(shiftMonth(month, 1))}>
        ›
      </button>
    </div>
  );
}
