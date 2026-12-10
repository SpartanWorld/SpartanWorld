import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import { statsView, todayISO } from './finance';
import { fetchNbuRates, ratesAreStale } from './rates';
import { loadData, reducer, saveData, type Action } from './store';
import type { FinanceData } from './types';
import { useSync, type SyncState } from './sync/useSync';
import { useMonoAuto } from './monobank/useMono';

interface FinanceContextValue {
  data: FinanceData;
  /** Ті самі дані для підрахунку доходів/витрат: перекази своїх коштів виключено. */
  stats: FinanceData;
  dispatch: (action: Action) => void;
  sync: SyncState;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: { children: ReactNode }) {
  const [data, dispatch] = useReducer(reducer, undefined, () => loadData());
  useEffect(() => saveData(data), [data]);
  // Створюємо операції для регулярних платежів, дата яких настала.
  useEffect(() => dispatch({ type: 'recurring/apply', today: todayISO() }), [data.recurring]);
  // Тихо оновлюємо курси НБУ раз на день, якщо є валютні рахунки і курс не введено вручну.
  const needsRates =
    data.accounts.some((a) => a.currency !== 'UAH') && ratesAreStale(data.rates, todayISO());
  useEffect(() => {
    if (!needsRates) return;
    let cancelled = false;
    fetchNbuRates()
      .then((rates) => !cancelled && dispatch({ type: 'rates/set', rates }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [needsRates]);
  const sync = useSync(data, dispatch);
  useMonoAuto(data, dispatch);
  const stats = useMemo(() => statsView(data), [data]);
  return <FinanceContext.Provider value={{ data, stats, dispatch, sync }}>{children}</FinanceContext.Provider>;
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
