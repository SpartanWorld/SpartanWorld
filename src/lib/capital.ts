import { monthEnd, shiftMonth } from './finance';
import { toUAH } from './rates';
import type { Asset, AssetValue, Cents, FinanceData } from './types';

export interface AssetState {
  asset: Asset;
  history: AssetValue[];
  value: Cents;
  invested: Cents;
  profit: Cents;
  /** Дохідність від вкладеного, частка. */
  ret: number | null;
  valueUAH: Cents | null;
  investedUAH: Cents | null;
  last?: string;
}

export function assetHistory(data: FinanceData, assetId: string): AssetValue[] {
  return (data.assetValues ?? []).filter((v) => v.assetId === assetId).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** Стан активу на дату (останній знімок не пізніше дати). */
function stateAt(history: AssetValue[], date: string): { value: Cents; invested: Cents } | null {
  let cur: AssetValue | undefined;
  let invested: Cents | undefined;
  for (const v of history) {
    if (v.date > date) break;
    cur = v;
    if (v.invested !== undefined) invested = v.invested;
  }
  return cur ? { value: cur.value, invested: invested ?? cur.value } : null;
}

export function assetStates(data: FinanceData, today: string): AssetState[] {
  return (data.assets ?? []).map((asset) => {
    const history = assetHistory(data, asset.id);
    const s = stateAt(history, today) ?? { value: 0, invested: 0 };
    const profit = s.value - s.invested;
    return {
      asset,
      history,
      value: s.value,
      invested: s.invested,
      profit,
      ret: s.invested > 0 ? profit / s.invested : null,
      valueUAH: toUAH(s.value, asset.currency, data.rates),
      investedUAH: toUAH(s.invested, asset.currency, data.rates),
      last: history[history.length - 1]?.date,
    };
  });
}

/** Загальний капітал (у гривні за поточним курсом) на кінець кожного з останніх `months` місяців. */
export function capitalHistory(data: FinanceData, endMonth: string, months = 12): Array<{ month: string; value: Cents; invested: Cents }> {
  const assets = (data.assets ?? []).filter((a) => !a.archived);
  const histories = new Map(assets.map((a) => [a.id, assetHistory(data, a.id)]));
  const result: Array<{ month: string; value: Cents; invested: Cents }> = [];
  for (let i = months - 1; i >= 0; i--) {
    const month = shiftMonth(endMonth, -i);
    const end = monthEnd(month);
    let value = 0;
    let invested = 0;
    for (const a of assets) {
      const s = stateAt(histories.get(a.id)!, end);
      if (!s) continue;
      value += toUAH(s.value, a.currency, data.rates) ?? 0;
      invested += toUAH(s.invested, a.currency, data.rates) ?? 0;
    }
    result.push({ month, value, invested });
  }
  return result;
}

/** Загальна сума капіталу в гривні (активні активи). */
export function capitalTotal(data: FinanceData, today: string): Cents {
  return assetStates(data, today)
    .filter((s) => !s.asset.archived)
    .reduce((sum, s) => sum + (s.valueUAH ?? 0), 0);
}
