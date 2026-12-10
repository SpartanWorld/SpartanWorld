import { useState } from 'react';
import { formatMoney, formatMonth, type TrendPoint } from '../lib/finance';
import type { CurrencyCode } from '../lib/types';

const W = 600;
const H = 200;
const PAD_TOP = 34;
const PAD_BOTTOM = 22;

function shortMonth(month: string) {
  return formatMonth(month).split(' ')[0].slice(0, 3);
}

function monthTitle(month: string) {
  const t = formatMonth(month).replace(/\s*р\.$/, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Повне число без копійок: 87 736 ₴ → «87 736». */
function compact(cents: number) {
  return Math.round(cents / 100).toLocaleString('uk-UA');
}

/** Стовпчики доходів і витрат по місяцях. Наведення або дотик показує суми місяця. */
export function TrendChart({ points, currency = 'UAH' }: { points: TrendPoint[]; currency?: CurrencyCode }) {
  const lastWithData = points.reduce((acc, p, i) => (p.income || p.expense ? i : acc), points.length - 1);
  const [selected, setSelected] = useState<number | null>(null);
  const active = selected ?? lastWithData;
  const max = Math.max(1, ...points.flatMap((p) => [p.income, p.expense]));
  const slot = W / points.length;
  const bar = Math.min(28, slot / 3);
  const plotH = H - PAD_BOTTOM;
  const scale = plotH - PAD_TOP;
  const showLabels = points.length <= 9;
  const cur = points[active];

  return (
    <div className="chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Доходи та витрати по місяцях"
        onMouseLeave={() => setSelected(null)}
      >
        <line x1={0} x2={W} y1={plotH} y2={plotH} className="axis" />
        {points.map((p, i) => {
          const cx = slot * i + slot / 2;
          const hi = (p.income / max) * scale;
          const he = (p.expense / max) * scale;
          return (
            <g
              key={p.month}
              className={`trend-group${i === active ? ' active' : ''}`}
              onMouseEnter={() => setSelected(i)}
              onClick={() => setSelected(i)}
            >
              <rect x={slot * i} y={0} width={slot} height={H} className="hit" />
              <rect x={cx - bar - 1} y={plotH - hi} width={bar} height={hi} rx={3} className="bar-income" />
              <rect x={cx + 1} y={plotH - he} width={bar} height={he} rx={3} className="bar-expense" />
              {showLabels && (p.income > 0 || p.expense > 0) && (
                // Повні суми одна над одною над вищим стовпчиком, щоб не накладались.
                <text x={cx} y={plotH - Math.max(hi, he) - 6} textAnchor="middle" className="bar-label">
                  {p.income > 0 && (
                    <tspan x={cx} dy={p.expense > 0 ? '-1.15em' : 0} className="lbl-income">
                      {compact(p.income)}
                    </tspan>
                  )}
                  {p.expense > 0 && (
                    <tspan x={cx} dy={p.income > 0 ? '1.15em' : 0} className="lbl-expense">
                      {compact(p.expense)}
                    </tspan>
                  )}
                </text>
              )}
              <text x={cx} y={H - 6} textAnchor="middle" className="tick">
                {shortMonth(p.month)}
              </text>
            </g>
          );
        })}
      </svg>
      {cur && (
        <div className="trend-detail" aria-live="polite">
          <span className="trend-month">{monthTitle(cur.month)}</span>
          <span>
            <i className="swatch bar-income" /> {formatMoney(cur.income, currency)}
          </span>
          <span>
            <i className="swatch bar-expense" /> {formatMoney(cur.expense, currency)}
          </span>
          <span className={cur.income - cur.expense >= 0 ? 'positive' : 'negative'}>
            Залишок {formatMoney(cur.income - cur.expense, currency)}
          </span>
        </div>
      )}
      <div className="legend small">
        <span>
          <i className="swatch bar-income" /> Доходи
        </span>
        <span>
          <i className="swatch bar-expense" /> Витрати
        </span>
        <span className="muted">Наведіть або торкніться місяця</span>
      </div>
    </div>
  );
}
