import type { Account, FinanceData, Transaction } from './types';

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
const isMono = (t: Transaction) => !!t.importKey?.startsWith('mono:');

export type SuspectKind = 'copy' | 'transfer';

export interface Suspect {
  kind: SuspectKind;
  /** copy: [залишити, прибрати]; transfer: [витрата, дохід]. */
  a: Transaction;
  b: Transaction;
}

/**
 * Підозрілі пари, через які суми можуть задвоюватись:
 * - copy: та сама операція двічі (однаковий тип, сума і дата ±1 день), коли хоча б одна з них не з банку
 *   (ручна / з таблиці) або обидві з одного рахунку з різних джерел;
 * - transfer: витрата з одного свого рахунку і дохід на інший свій на ту саму суму в той самий/сусідній день,
 *   не позначені як переказ.
 */
export function findSuspects(data: Pick<FinanceData, 'accounts' | 'transactions'>, from = '0000-00-00'): Suspect[] {
  const acc = new Map<string, Account>(data.accounts.map((a) => [a.id, a]));
  const list = data.transactions.filter((t) => t.type !== 'transfer' && t.date >= from && acc.has(t.accountId));
  const byAmount = new Map<string, Transaction[]>();
  for (const t of list) {
    const cur = acc.get(t.accountId)!.currency;
    const k = `${cur}|${t.amount}`;
    const arr = byAmount.get(k);
    if (arr) arr.push(t);
    else byAmount.set(k, [t]);
  }
  const used = new Set<string>();
  const out: Suspect[] = [];
  for (const group of byAmount.values()) {
    if (group.length < 2) continue;
    group.sort((x, y) => x.date.localeCompare(y.date));
    for (let i = 0; i < group.length; i++) {
      const x = group[i];
      if (used.has(x.id)) continue;
      for (let j = i + 1; j < group.length; j++) {
        const y = group[j];
        if (used.has(y.id)) continue;
        if (days(x.date, y.date) > 1) break;
        if (x.type === y.type) {
          // Дві банківські операції з однаковою сумою — це зазвичай різні покупки, їх не чіпаємо.
          if (isMono(x) && isMono(y)) continue;
          const keep = isMono(x) ? x : isMono(y) ? y : x;
          const drop = keep === x ? y : x;
          out.push({ kind: 'copy', a: keep, b: drop });
          used.add(x.id).add(y.id);
          break;
        }
        if (x.accountId !== y.accountId) {
          const exp = x.type === 'expense' ? x : y;
          const inc = exp === x ? y : x;
          out.push({ kind: 'transfer', a: exp, b: inc });
          used.add(x.id).add(y.id);
          break;
        }
      }
    }
  }
  return out;
}

/** Виправлення: копію видаляємо, пару «витрата + дохід» робимо переказом. */
export function fixSuspect(s: Suspect): { upsert: Transaction[]; remove: string[] } {
  if (s.kind === 'copy') return { upsert: [], remove: [s.b.id] };
  const tr: Transaction = {
    ...s.a,
    type: 'transfer',
    toAccountId: s.b.accountId,
  };
  delete tr.categoryId;
  delete tr.planItemId;
  delete tr.splits;
  if (s.a.importKey && s.b.importKey) tr.importKey = `${s.a.importKey}+${s.b.importKey.replace(/^mono:/, '')}`;
  return { upsert: [tr], remove: [s.b.id] };
}
