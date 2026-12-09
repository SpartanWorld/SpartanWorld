import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatMonth, shiftMonth } from '../lib/finance';

const SHORT = ['Січ', 'Лют', 'Бер', 'Кві', 'Тра', 'Чер', 'Лип', 'Сер', 'Вер', 'Жов', 'Лис', 'Гру'];

export function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div className="month-picker" ref={ref}>
      <button className="icon-btn sm month-step" aria-label="Попередній місяць" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft />
      </button>
      <button
        className="month-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setYear(Number(month.slice(0, 4)));
          setOpen(!open);
        }}
      >
        <Calendar aria-hidden size={20} />
        <span>{formatMonth(month).replace(' р.', '')}</span>
        <ChevronDown aria-hidden size={18} />
      </button>
      <button className="icon-btn sm month-step" aria-label="Наступний місяць" onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight />
      </button>
      {open && (
        <div className="month-pop" role="dialog" aria-label="Оберіть місяць">
          <div className="month-pop-head">
            <button className="icon-btn sm" aria-label="Попередній рік" onClick={() => setYear(year - 1)}>
              <ChevronLeft />
            </button>
            <strong>{year}</strong>
            <button className="icon-btn sm" aria-label="Наступний рік" onClick={() => setYear(year + 1)}>
              <ChevronRight />
            </button>
          </div>
          <div className="month-grid">
            {SHORT.map((label, i) => {
              const value = `${year}-${String(i + 1).padStart(2, '0')}`;
              return (
                <button
                  key={value}
                  className={value === month ? 'active' : ''}
                  onClick={() => {
                    onChange(value);
                    setOpen(false);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
