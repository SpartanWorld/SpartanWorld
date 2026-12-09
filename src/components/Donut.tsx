import { formatMoney, type StructureSlice } from '../lib/finance';

const R = 70;
const STROKE = 40;
const C = 2 * Math.PI * R;

function pct(share: number) {
  return `${(share * 100).toFixed(1).replace('.', ',')} %`;
}

/** Кільцева діаграма структури витрат з підписами відсотків і легендою. */
export function Donut({ slices, total, onSelect }: { slices: StructureSlice[]; total: number; onSelect?: (key: string) => void }) {
  // Без копійок і з обмеженою шириною, щоб сума вміщалась у кільце.
  const centre = formatMoney(Math.round(total / 100) * 100);
  let offset = 0;
  const arcs = slices.map((s) => {
    const start = offset;
    offset += s.share;
    return { ...s, start };
  });
  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 200 200" className="donut" role="img" aria-label="Структура витрат">
        <g transform="rotate(-90 100 100)">
          {arcs.map((a) => (
            <circle
              key={a.key}
              cx={100}
              cy={100}
              r={R}
              fill="none"
              stroke={a.color}
              strokeWidth={STROKE}
              strokeDasharray={`${a.share * C} ${C}`}
              strokeDashoffset={-a.start * C}
            >
              <title>
                {a.name}: {formatMoney(a.total)}
              </title>
            </circle>
          ))}
        </g>
        {arcs
          .filter((a) => a.share >= 0.07)
          .map((a) => {
            const angle = (a.start + a.share / 2) * 2 * Math.PI - Math.PI / 2;
            const x = 100 + Math.cos(angle) * R;
            const y = 100 + Math.sin(angle) * R;
            return (
              <text key={a.key} x={x} y={y} className="donut-label" textAnchor="middle" dominantBaseline="central"
                style={{ fill: isLight(a.color) ? '#1b2a20' : '#fff' }}>
                {pct(a.share)}
              </text>
            );
          })}
        <text x={100} y={90} textAnchor="middle" className="donut-center-label">
          Витрати
        </text>
        <text
          x={100}
          y={112}
          textAnchor="middle"
          className="donut-center-value"
          style={{ fontSize: Math.min(17, 72 / (centre.length * 0.6)) }}
        >
          {centre}
        </text>
      </svg>
      <div className="legend-table">
        <h3>Структура витрат</h3>
        <ul>
          {slices.map((s) => (
            <li key={s.key}>
              <button className="legend-btn" disabled={!onSelect} onClick={() => onSelect?.(s.key)}>
                <i className="legend-dot" style={{ background: s.color }} />
                <span className="legend-name">{s.name}</span>
                <span className="legend-value">{formatMoney(s.total)}</span>
                <span className="legend-pct">{pct(s.share)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function isLight(hex: string) {
  const m = hex.replace('#', '').match(/.{2}/g);
  if (!m) return false;
  const [r, g, b] = m.map((x) => parseInt(x, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 165;
}
