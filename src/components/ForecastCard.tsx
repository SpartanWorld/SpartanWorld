import { useState } from 'react';
import { useFinance } from '../lib/context';
import { formatMoney, todayISO } from '../lib/finance';
import { forecast } from '../lib/forecast';

const RANGES = [30, 60, 90] as const;
const whole = (c: number) => Math.round(c / 100) * 100;
const short = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

export function ForecastCard() {
  const { data } = useFinance();
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);
  const f = forecast(data, todayISO(), 90);
  if (!f || (f.avgIncome === 0 && f.avgExpense === 0)) return null;
  const pts = f.points.slice(0, range + 1);
  const end = pts[pts.length - 1].balance;
  const min = pts.reduce((a, b) => (b.balance < a.balance ? b : a));
  const values = pts.map((p) => p.balance);
  const lo = Math.min(0, ...values);
  const hi = Math.max(...values);
  const W = 320;
  const H = 90;
  const x = (i: number) => (i / (pts.length - 1)) * W;
  const y = (v: number) => H - 6 - ((v - lo) / Math.max(1, hi - lo)) * (H - 12);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.balance).toFixed(1)}`).join(' ');
  const delta = end - f.start;

  return (
    <section className="card forecast">
      <div className="forecast-head">
        <h2>Прогноз</h2>
        <div className="chip-wrap">
          {RANGES.map((r) => (
            <button key={r} className={r === range ? 'chip on' : 'chip'} onClick={() => setRange(r)}>
              {r} днів
            </button>
          ))}
        </div>
      </div>
      <div className="forecast-value">
        <strong className={end < 0 ? 'negative' : ''}>{formatMoney(whole(end))}</strong>
        <span className={delta >= 0 ? 'positive' : 'negative'}>
          {delta >= 0 ? '+' : '−'}
          {formatMoney(whole(Math.abs(delta)))}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="forecast-chart" role="img" aria-label={`Прогноз балансу на ${range} днів`}>
        {lo < 0 && <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="zero" />}
        <path d={path} />
      </svg>
      <div className="forecast-axis muted small">
        <span>сьогодні</span>
        <span>{short(pts[pts.length - 1].date)}</span>
      </div>
      <p className="muted small">
        {min.balance < 0
          ? `Увага: ${short(min.date)} баланс може піти в мінус (${formatMoney(whole(min.balance))}).`
          : `Найменше — ${formatMoney(whole(min.balance))} (${short(min.date)}).`}{' '}
        Розрахунок: дохід у середньому {formatMoney(whole(f.avgIncome))} на місяць, витрати — за планом місяця або в середньому{' '}
        {formatMoney(whole(f.avgExpense))}.
      </p>
    </section>
  );
}
