import { createContext, useContext, useEffect, useReducer, type ReactNode } from 'react';
import { loadData, reducer, saveData, type Action } from './store';
import type { FinanceData } from './types';

interface FinanceContextValue {
  data: FinanceData;
  dispatch: (action: Action) => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: { children: ReactNode }) {
  const [data, dispatch] = useReducer(reducer, undefined, () => loadData());
  useEffect(() => saveData(data), [data]);
  return <FinanceContext.Provider value={{ data, dispatch }}>{children}</FinanceContext.Provider>;
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
