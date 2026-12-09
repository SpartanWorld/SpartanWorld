import type { FinanceData } from '../types';
import { hasUserContent, mergeData } from './merge';

/** Хмарне сховище: один документ на користувача з ревізією. */
export interface RemoteStore {
  load(): Promise<{ data: FinanceData; rev: string } | null>;
  save(data: FinanceData, rev: string): Promise<void>;
}

/** Що памʼятаємо локально про синхронізацію. */
export interface SyncMeta {
  /** Ревізія хмари, яку ми бачили востаннє. */
  rev?: string;
  /** Є локальні зміни, яких ще немає в хмарі. */
  dirty: boolean;
  lastSyncedAt?: number;
  /** Наступна синхронізація перезапише хмару локальними даними (після «Скинути все» чи відновлення з копії). */
  force?: boolean;
}

export interface SyncDeps {
  remote: RemoteStore;
  getLocal: () => FinanceData;
  /** Замінити локальні дані тим, що прийшло/злилося з хмари (без позначки «змінено»). */
  applyLocal: (data: FinanceData) => void;
  meta: { get(): SyncMeta; set(m: SyncMeta): void };
  makeRev: () => string;
  now?: () => number;
}

export type SyncResult = 'pushed' | 'pulled' | 'merged' | 'unchanged';

/**
 * Один крок синхронізації: завантажити хмару, за потреби злити, зберегти.
 * - хмара порожня -> відправляємо локальні дані;
 * - хмара не змінилась від останньої синхронізації -> відправляємо локальні зміни, якщо є;
 * - хмара змінилась, локальних змін немає -> беремо хмарну версію;
 * - змінились обидві -> зливаємо (локальні зміни мають перевагу) і відправляємо результат.
 */
export async function syncOnce(deps: SyncDeps): Promise<SyncResult> {
  const now = deps.now ?? Date.now;
  const meta = deps.meta.get();
  const remote = await deps.remote.load();
  const local = deps.getLocal();

  const push = async (data: FinanceData) => {
    const rev = deps.makeRev();
    await deps.remote.save(data, rev);
    deps.meta.set({ rev, dirty: false, lastSyncedAt: now() });
  };

  if (!remote || meta.force) {
    await push(local);
    return 'pushed';
  }

  if (remote.rev === meta.rev) {
    if (meta.dirty) {
      await push(local);
      return 'pushed';
    }
    deps.meta.set({ ...meta, lastSyncedAt: now() });
    return 'unchanged';
  }

  // Хмара змінилась на іншому пристрої. Перший вхід на пристрої з власними даними теж вважаємо «локальними змінами».
  const localChanged = meta.dirty || (meta.rev === undefined && hasUserContent(local));
  if (!localChanged) {
    deps.applyLocal(remote.data);
    deps.meta.set({ rev: remote.rev, dirty: false, lastSyncedAt: now() });
    return 'pulled';
  }

  const merged = mergeData(local, remote.data);
  deps.applyLocal(merged);
  await push(merged);
  return 'merged';
}
