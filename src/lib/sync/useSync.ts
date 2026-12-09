import { useCallback, useEffect, useRef, useState } from 'react';
import type { Action } from '../store';
import type { FinanceData } from '../types';
import { syncConfigured } from './config';
import { syncOnce, type RemoteStore, type SyncMeta } from './engine';
import { mergeData } from './merge';
import { newId } from '../finance';
import { isAllowedEmail } from './access';

const META_KEY = 'finance-app:sync';

interface StoredMeta extends SyncMeta {
  uid?: string;
}

function readMeta(): StoredMeta {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) ?? '') as StoredMeta;
  } catch {
    return { dirty: false };
  }
}
function writeMeta(m: StoredMeta) {
  localStorage.setItem(META_KEY, JSON.stringify(m));
}

/** Після повної заміни даних (скидання, відновлення з копії) хмара має отримати саме їх, без злиття. */
export function markForceSync() {
  writeMeta({ ...readMeta(), force: true, dirty: true });
}

export type SyncStatus = 'off' | 'signing-in' | 'syncing' | 'ok' | 'offline' | 'error';

export interface SyncState {
  configured: boolean;
  /** Firebase вже повідомив, чи є вхід (до цього не показуємо ні застосунок, ні екран входу). */
  ready: boolean;
  user: { email: string | null; name: string | null } | null;
  status: SyncStatus;
  lastSyncedAt?: number;
  error?: string;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => void;
}

type FirebaseModule = typeof import('./firebase');
let fbPromise: Promise<FirebaseModule> | null = null;
const loadFirebase = () => (fbPromise ??= import('./firebase'));

function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code.includes('popup-closed') || code.includes('cancelled-popup')) return 'Вхід скасовано.';
  if (code.includes('unauthorized-domain')) return 'Цей сайт не додано до дозволених доменів у Firebase.';
  if (code.includes('permission-denied')) return 'Немає доступу до хмари: перевірте правила Firestore.';
  if (code.includes('unavailable') || !navigator.onLine) return 'Немає інтернету. Синхронізую, щойно зʼявиться.';
  return (e as Error)?.message || 'Невідома помилка';
}

/**
 * Автоматична синхронізація з хмарою: після кожної зміни (з паузою 2 с), при поверненні у вкладку,
 * при появі інтернету і раз на хвилину. Локальні дані завжди лишаються робочою копією (офлайн).
 */
export function useSync(data: FinanceData, dispatch: (a: Action) => void): SyncState {
  const configured = syncConfigured();
  const [user, setUser] = useState<SyncState['user']>(null);
  const [status, setStatus] = useState<SyncStatus>('off');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | undefined>(() => readMeta().lastSyncedAt);
  const [error, setError] = useState<string>();
  const [ready, setReady] = useState(!configured);

  const dataRef = useRef(data);
  dataRef.current = data;
  const remoteRef = useRef<RemoteStore | null>(null);
  const running = useRef(false);
  const again = useRef(false);
  const fromSync = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const run = useCallback(async () => {
    const remote = remoteRef.current;
    if (!remote) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    setStatus('syncing');
    try {
      do {
        again.current = false;
        let snapshot = dataRef.current;
        await syncOnce({
          remote,
          getLocal: () => (snapshot = dataRef.current),
          applyLocal: (incoming) => {
            // Якщо користувач щось змінив, поки ми синхронізувались, — зливаємо, щоб не втратити.
            const current = dataRef.current;
            const next = current === snapshot ? incoming : mergeData(current, incoming);
            if (current !== snapshot) again.current = true;
            fromSync.current = true;
            dataRef.current = next;
            dispatch({ type: 'replace', data: next, fromSync: true });
          },
          meta: {
            get: () => readMeta(),
            set: (m) => writeMeta({ ...readMeta(), ...m, force: false, dirty: m.dirty || again.current }),
          },
          makeRev: newId,
        });
      } while (again.current);
      setLastSyncedAt(readMeta().lastSyncedAt);
      setError(undefined);
      setStatus('ok');
    } catch (e) {
      setError(errorText(e));
      setStatus(navigator.onLine ? 'error' : 'offline');
    } finally {
      running.current = false;
    }
  }, [dispatch]);

  // Позначаємо локальні зміни і плануємо відправку.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (fromSync.current) {
      fromSync.current = false;
      return;
    }
    writeMeta({ ...readMeta(), dirty: true });
    if (!remoteRef.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(), 2000);
  }, [data, run]);

  // Підключаємось до Firebase, якщо користувач уже входив на цьому пристрої.
  const attached = useRef<(() => void) | null>(null);
  const attach = useCallback(async () => {
    const fb = await loadFirebase();
    if (attached.current) return attached.current;
    const unsub = fb.watchUser(async (u) => {
      if (u && !(await isAllowedEmail(u.email, u.verified))) {
        // Чужий акаунт: одразу виходимо. Дані в хмарі він і так не прочитає (правила Firestore).
        await fb.signOutUser();
        setError(`Акаунт ${u.email ?? ''} не має доступу до цього застосунку.`);
        remoteRef.current = null;
        setUser(null);
        setStatus('off');
        setReady(true);
        return;
      }
      setReady(true);
      if (u) {
        const meta = readMeta();
        // Інший акаунт на цьому пристрої — починаємо «з нуля» відносно хмари.
        // Перший вхід або інший акаунт: ревізію хмари ще не бачили; рушій сам вирішить, зливати чи завантажити.
        if (meta.uid !== u.uid) writeMeta({ dirty: false, uid: u.uid });
        else writeMeta({ ...meta, uid: u.uid });
        remoteRef.current = fb.remoteFor(u.uid);
        setUser({ email: u.email, name: u.name });
        void run();
      } else {
        remoteRef.current = null;
        setUser(null);
        setStatus((st) => (st === 'signing-in' ? st : 'off'));
      }
    });
    attached.current = () => {
      unsub();
      attached.current = null;
    };
    return attached.current;
  }, [run]);

  useEffect(() => {
    if (!configured) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;
    attach().then((u) => (cancelled ? u() : (unsub = u)));
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [configured, attach]);

  // Повторна синхронізація: фокус, інтернет, раз на хвилину.
  useEffect(() => {
    const tick = () => remoteRef.current && document.visibilityState === 'visible' && void run();
    window.addEventListener('focus', tick);
    window.addEventListener('online', tick);
    document.addEventListener('visibilitychange', tick);
    const id = setInterval(tick, 60_000);
    return () => {
      window.removeEventListener('focus', tick);
      window.removeEventListener('online', tick);
      document.removeEventListener('visibilitychange', tick);
      clearInterval(id);
    };
  }, [run]);

  const signIn = useCallback(async () => {
    setError(undefined);
    setStatus('signing-in');
    try {
      const fb = await loadFirebase();
      await attach();
      await fb.signIn();
    } catch (e) {
      setError(errorText(e));
      setStatus('off');
    }
  }, [attach]);

  const signOut = useCallback(async () => {
    const fb = await loadFirebase();
    await fb.signOutUser();
    // Локальні дані лишаються; при наступному вході вони зіллються з хмарою.
    writeMeta({ dirty: false });
    remoteRef.current = null;
    setUser(null);
    setStatus('off');
  }, []);

  return { configured, ready, user, status, lastSyncedAt, error, signIn, signOut, syncNow: () => void run() };
}
