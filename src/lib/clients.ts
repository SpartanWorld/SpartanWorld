import { inPeriod, type Period } from './finance';
import { toUAH } from './rates';
import type { Cents, ClientAlias, FinanceData, Transaction } from './types';

/** Надходження, що не є оплатою від клієнта. */
const NOT_CLIENT = /(скасування|кешбек|cashback|повернення|відсотк|зняття банки|з банки|поповнення|переказ між|сво[юєї] )/i;

/** Назва з опису: без «Від:», коментаря після « · » і лапок. */
export function rawClient(t: Pick<Transaction, 'note' | 'client'>): string {
  if (t.client?.trim()) return t.client.trim();
  return (t.note ?? '')
    .split(' · ')[0]
    .replace(/^(від|from|надходження від|оплата від|переказ від)\s*:?\s*/i, '')
    .replace(/[«»"]/g, '')
    .trim();
}

export function clientOf(t: Pick<Transaction, 'note' | 'client'>, aliases: ClientAlias[] = []): string {
  const raw = rawClient(t);
  const low = `${raw} ${t.note ?? ''}`.toLowerCase();
  const alias = aliases
    .filter((a) => a.match.trim() && low.includes(a.match.trim().toLowerCase()))
    .sort((a, b) => b.match.length - a.match.length)[0];
  return alias?.client ?? (raw || 'Без опису');
}

export interface ClientTotal {
  client: string;
  total: Cents;
  count: number;
  last: string;
  /** Різні назви з опису, що потрапили до цього клієнта. */
  names: string[];
}

/** Доходи за клієнтами за період (у гривні), від найбільшого. */
export function incomeByClient(data: FinanceData, period: Period, onlyAccounts?: Set<string>): ClientTotal[] {
  const currency = new Map(data.accounts.map((a) => [a.id, a.currency]));
  const map = new Map<string, ClientTotal>();
  for (const t of data.transactions) {
    if (t.type !== 'income' || !inPeriod(t.date, period)) continue;
    if (onlyAccounts && !onlyAccounts.has(t.accountId)) continue;
    if (!t.client && NOT_CLIENT.test(t.note ?? '')) continue;
    const v = toUAH(t.amount, currency.get(t.accountId) ?? 'UAH', data.rates);
    if (v === null) continue;
    const client = clientOf(t, data.clients);
    const c = map.get(client) ?? { client, total: 0, count: 0, last: t.date, names: [] };
    c.total += v;
    c.count++;
    if (t.date > c.last) c.last = t.date;
    const raw = rawClient(t);
    if (raw && !c.names.includes(raw)) c.names.push(raw);
    map.set(client, c);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}
