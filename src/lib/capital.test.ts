import { describe, expect, it } from 'vitest';
import { assetStates, capitalHistory, capitalTotal } from './capital';
import { createInitialData, reducer } from './store';

describe('капітал', () => {
  it('стан, дохідність, історія і конвертація', () => {
    let d = createInitialData();
    d.rates = { USD: 40, EUR: 45, date: '2026-12-01', source: 'manual' };
    d = reducer(d, { type: 'asset/upsert', asset: { id: 'dep', name: 'Депозит', kind: 'deposit', currency: 'UAH', rate: 15 } });
    d = reducer(d, { type: 'asset/upsert', asset: { id: 'btc', name: 'BTC', kind: 'crypto', currency: 'USD' } });
    d = reducer(d, { type: 'assetValue/upsert', value: { id: 'v1', assetId: 'dep', date: '2026-10-01', value: 100_000_00, invested: 100_000_00 } });
    d = reducer(d, { type: 'assetValue/upsert', value: { id: 'v2', assetId: 'dep', date: '2026-11-30', value: 102_500_00 } });
    d = reducer(d, { type: 'assetValue/upsert', value: { id: 'v3', assetId: 'btc', date: '2026-11-15', value: 1000_00, invested: 800_00 } });
    const [dep, btc] = assetStates(d, '2026-12-09');
    expect(dep).toMatchObject({ value: 102_500_00, invested: 100_000_00, profit: 2_500_00 });
    expect(btc.ret).toBeCloseTo(0.25);
    expect(capitalTotal(d, '2026-12-09')).toBe(102_500_00 + 40_000_00);
    const h = capitalHistory(d, '2026-12', 3);
    expect(h.map((x) => x.value)).toEqual([100_000_00, 142_500_00, 142_500_00]);
    d = reducer(d, { type: 'asset/delete', id: 'btc' });
    expect(d.assetValues?.map((v) => v.id)).toEqual(['v1', 'v2']);
    expect(d.deleted).toEqual(expect.arrayContaining(['btc', 'v3']));
  });
});
