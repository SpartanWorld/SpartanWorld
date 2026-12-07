import { formatMoney, formatMonth, type TrendPoint } from '../lib/finance';

const W = 600;
const H = 180;
const PAD_BOTTOM = 22;

function shortMonth(month: string) {
  return formatMonth(month).split(' ')[0].slice(0, 3);
}

/** Стовпчики доходів і витрат по місяцях (SVG, без бібліотек). */
export function TrendChart({ points }: { points: TrendPoint[] }) {
  const max = Math.max(1, ...points.flatMap((p) => [p.income, p.expense]));
  const slot = W / points.length;
  const bar = Math.min(28, slot / 3);
  const plotH = H - PAD_BOTTOM;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Доходи та витрати по місяцях">
        <line x1={0} x2={W} y1={plotH} y2={plotH} className="axis" />
        {points.map((p, i) => {
          const cx = slot * i + slot / 2;
          const hi = (p.income / max) * (plotH - 4);
          const he = (p.expense / max) * (plotH - 4);
          return (
            <g key={p.month}>
              <rect x={cx - bar - 1} y={plotH - hi} width={bar} height={hi} rx={3} className="bar-income">
                <title>
                  {formatMonth(p.month)}: доходи {formatMoney(p.income)}
                </title>
              </rect>
              <rect x={cx + 1} y={plotH - he} width={bar} height={he} rx={3} className="bar-expense">
                <title>
                  {formatMonth(p.month)}: витрати {formatMoney(p.expense)}
                </title>
              </rect>
              <text x={cx} y={H - 6} textAnchor="middle" className="tick">
                {shortMonth(p.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="legend small">
        <span>
          <i className="swatch bar-income" /> Доходи
        </span>
        <span>
          <i className="swatch bar-expense" /> Витрати
        </span>
      </div>
    </div>
  );
}
