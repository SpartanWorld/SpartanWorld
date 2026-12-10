import { useEffect, useRef, useSyncExternalStore } from 'react';
import { reducer, type Action } from '../store';
import type { Account, FinanceData } from '../types';
import { fetchClientInfo, fetchStatement, MonoError, type MonoClientInfo, type MonoStatementItem } from './api';
import { flagInternal } from '../transfers';
import { fixDoubledInitial, pairMonoTransfers, itemsToTransactions, jarsToGoals, tableDuplicates, localIdFor, newLocalAccount, ownBalance } from './importer';

/** Налаштування Monobank лише цього пристрою. Токен не потрапляє ні в хмару, ні в резервну копію. */
const KEY = 'finance-app:mono';
const MINUTE = 61_000;
const DAY = 86_400;
const AUTO_EVERY = 30 * 60_000;

export interface MonoSettings {
  token?: string;
  /** Рахунки Monobank, які користувач вирішив не імпортувати. */
  skipped?: string[];
  /** З якого моменту (unix, с) завантажувати виписку далі. */
  cursors?: Record<string, number>;
  /** За скільки місяців завантажити історію першого разу. */
  months?: number;
  lastRun?: number;
  lastRequestAt?: number;
  lastAdded?: number;
}

export function readMono(): MonoSettings {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as MonoSettings;
  } catch {
    return {};
  }
}

function writeMono(patch: Partial<MonoSettings>) {
  localStorage.setItem(KEY, JSON.stringify({ ...readMono(), ...patch }));
  emit();
}

export interface MonoRunState {
  running: boolean;
  /** Що відбувається зараз, для показу користувачу. */
  message: string;
  /** Коли можна буде зробити наступний запит (якщо чекаємо ліміт API). */
  waitUntil?: number;
  error: string;
}

let run: MonoRunState = { running: false, message: '', error: '' };
const listeners = new Set<() => void>();
let snapshot = { run, settings: readMono() };
function emit() {
  snapshot = { run, settings: readMono() };
  listeners.forEach((l) => l());
}
function setRun(patch: Partial<MonoRunState>) {
  run = { ...run, ...patch };
  emit();
}

let getData: () => FinanceData = () => {
  throw new Error('Monobank: provider is not mounted');
};
let dispatch: (a: Action) => void = () => {};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Monobank дозволяє 1 запит виписки на хвилину: чекаємо, якщо треба. */
async function waitSlot(label: string) {
  const wait = (readMono().lastRequestAt ?? 0) + MINUTE - Date.now();
  if (wait > 0) {
    setRun({ message: label, waitUntil: Date.now() + wait });
    await sleep(wait);
  }
  setRun({ message: label, waitUntil: undefined });
  writeMono({ lastRequestAt: Date.now() });
}

/** Запит з повтором після 429. Ліміт виписки рахуємо самі (throttled), для інших запитів лише чекаємо після відмови. */
async function withRetry<T>(label: string, fn: () => Promise<T>, throttled = true): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    if (throttled) await waitSlot(label);
    else setRun({ message: label });
    try {
      return await fn();
    } catch (e) {
      if (e instanceof MonoError && e.status === 429 && attempt < 3) {
        if (!throttled) {
          setRun({ waitUntil: Date.now() + MINUTE });
          await sleep(MINUTE);
          setRun({ waitUntil: undefined });
        }
        continue;
      }
      throw e;
    }
  }
}

/** Перевіряє токен і повертає рахунки Monobank. Токен зберігається лише якщо підійшов. */
export async function connectMono(token: string, months: number): Promise<MonoClientInfo> {
  setRun({ error: '' });
  const info = await fetchClientInfo(token.trim());
  writeMono({ token: token.trim(), months, cursors: {}, skipped: [] });
  return info;
}

export type LinkChoice = 'new' | 'skip' | string;

/** Привʼязує рахунки Monobank до рахунків застосунку і запускає імпорт. */
export function linkMono(info: MonoClientInfo, choices: Record<string, LinkChoice>) {
  const data = getData();
  const accounts: Account[] = [];
  const skipped: string[] = [];
  for (const acc of info.accounts) {
    const choice = choices[acc.id] ?? 'skip';
    // Знімаємо стару привʼязку, якщо рахунок перепривʼязали.
    const prev = data.accounts.find((a) => a.monoId === acc.id);
    if (choice === 'skip') {
      skipped.push(acc.id);
      if (prev) accounts.push({ ...prev, monoId: undefined });
      continue;
    }
    if (prev && prev.id !== (choice === 'new' ? localIdFor(acc.id) : choice)) accounts.push({ ...prev, monoId: undefined });
    if (choice === 'new') {
      const existing = data.accounts.find((a) => a.id === localIdFor(acc.id));
      const created = newLocalAccount(acc);
      if (created) accounts.push(existing ? { ...existing, monoId: acc.id, archived: false } : created);
    } else {
      const target = data.accounts.find((a) => a.id === choice);
      if (target) accounts.push({ ...target, monoId: acc.id });
    }
  }
  dispatch({ type: 'mono/apply', accounts, transactions: [] });
  writeMono({ skipped });
  void runMono(info);
}

export function disconnectMono() {
  localStorage.removeItem(KEY);
  setRun({ running: false, message: '', error: '', waitUntil: undefined });
}

/** Завантажує нові операції з усіх привʼязаних рахунків. */
export async function runMono(known?: MonoClientInfo) {
  const { token, months = 1 } = readMono();
  if (!token || run.running) return;
  setRun({ running: true, error: '', message: 'Підключаюсь до Monobank…' });
  let added = 0;
  try {
    const info = known ?? (await withRetry('Отримую рахунки Monobank…', () => fetchClientInfo(token), false));
    const linked = getData().accounts.filter((a) => a.monoId && !a.archived && info.accounts.some((m) => m.id === a.monoId));
    const balances = Object.fromEntries(
      linked.map((a) => [a.id, ownBalance(info.accounts.find((m) => m.id === a.monoId)!)]),
    );
    // Банки (накопичення) — як цілі заощаджень, суми оновлюються щоразу.
    const startData = getData();
    const goals = jarsToGoals(info.jars ?? [], startData.goals ?? [], startData.rates?.USD, startData.rates?.EUR);
    dispatch({ type: 'mono/apply', transactions: [], balances, goals });
    const now = Math.floor(Date.now() / 1000);
    for (const account of linked) {
      const monoId = account.monoId!;
      let from = readMono().cursors?.[monoId] ?? now - months * 31 * DAY;
      while (from < now) {
        const to = Math.min(from + 31 * DAY, now);
        const items: MonoStatementItem[] = [];
        // Не більше 500 операцій за запит: якщо їх стільки, дочитуємо старші.
        let upper = to;
        for (;;) {
          const page = await withRetry(`Завантажую «${account.name}»…`, () => fetchStatement(token, monoId, from, upper));
          items.push(...page);
          if (page.length < 500) break;
          upper = Math.min(...page.map((i) => i.time)) - 1;
          if (upper <= from) break;
        }
        const data = getData();
        const current = data.accounts.find((a) => a.id === account.id) ?? account;
        const txs = itemsToTransactions(items, current, data.categories);
        const before = getData().transactions.length;
        dispatch({ type: 'mono/apply', transactions: txs, balances });
        added += Math.max(0, getData().transactions.length - before);
        // Годину перекриваємо: операції в обробці можуть зʼявитися заднім числом.
        writeMono({ cursors: { ...readMono().cursors, [monoId]: Math.max(from, to - 3600) } });
        if (to >= now) break;
        from = to;
      }
    }
    dispatch({ type: 'mono/apply', transactions: [], balances });
    writeMono({ lastRun: Date.now(), lastAdded: added });
    setRun({ running: false, message: '', waitUntil: undefined });
  } catch (e) {
    setRun({
      running: false,
      message: '',
      waitUntil: undefined,
      error: e instanceof Error ? e.message : 'Не вдалося завантажити виписку Monobank.',
    });
  }
}

export function useMonoState() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}

/** Підключає імпорт до стану застосунку і раз на пів години тихо підтягує нові операції. */
export function useMonoAuto(data: FinanceData, dispatchAction: (a: Action) => void) {
  const ref = useRef(data);
  ref.current = data;
  getData = () => ref.current;
  dispatch = (a) => {
    // Оновлюємо ref одразу, щоб наступні кроки імпорту бачили нові дані ще до перерендеру.
    ref.current = reducer(ref.current, a);
    dispatchAction(a);
  };
  useEffect(() => {
    // Переводимо старі записи (зняття готівки як переказ) у новий формат.
    if (ref.current.accounts.some((a) => a.monoId)) dispatch({ type: 'mono/apply', transactions: [] });
    const tick = () => {
      const s = readMono();
      if (s.token && !run.running && navigator.onLine && Date.now() - (s.lastRun ?? 0) > AUTO_EVERY) void runMono();
    };
    tick();
    const id = setInterval(tick, 5 * 60_000);
    const onVisible = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  // Дані можуть прийти з хмари вже після запуску: виправляємо подвоєння щоразу, коли воно знаходиться.
  useEffect(() => {
    if (!data.accounts.some((a) => a.monoId)) return;
    if (
      fixDoubledInitial(data.accounts, data.transactions) ||
      tableDuplicates(data.transactions, data.accounts).length ||
      pairMonoTransfers(data.transactions, data.accounts, data.rates).removed.length ||
      flagInternal(data.transactions)
    ) {
      dispatch({ type: 'mono/apply', transactions: [] });
    }
  }, [data.accounts, data.transactions, data.rates]);
}
