/** Клієнт особистого API Monobank (https://api.monobank.ua/docs/). Запити йдуть прямо з браузера. */

const BASE = 'https://api.monobank.ua';

export interface MonoAccount {
  id: string;
  /** Баланс у копійках валюти рахунку (разом з кредитним лімітом). */
  balance: number;
  creditLimit: number;
  /** ISO 4217: 980 UAH, 840 USD, 978 EUR. */
  currencyCode: number;
  type: string;
  maskedPan: string[];
  iban?: string;
}

/** Банка (накопичення). Суми в копійках валюти банки. */
export interface MonoJar {
  id: string;
  title: string;
  description?: string;
  currencyCode: number;
  balance: number;
  goal?: number | null;
}

export interface MonoClientInfo {
  name: string;
  accounts: MonoAccount[];
  jars?: MonoJar[];
}

export interface MonoStatementItem {
  id: string;
  /** Unix-час у секундах. */
  time: number;
  description: string;
  mcc: number;
  originalMcc?: number;
  /** Сума у валюті рахунку, копійки, зі знаком. */
  amount: number;
  hold?: boolean;
  comment?: string;
  /** Платник / отримувач (для переказів і надходжень на ФОП). */
  counterName?: string;
}

export class MonoError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, token: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, { headers: { 'X-Token': token } });
  } catch {
    throw new MonoError('Немає звʼязку з Monobank. Перевірте інтернет.', 0);
  }
  if (res.ok) return (await res.json()) as T;
  if (res.status === 429) throw new MonoError('Monobank просить зачекати хвилину.', 429);
  if (res.status === 401 || res.status === 403)
    throw new MonoError('Monobank не прийняв токен. Перевірте його або створіть новий на api.monobank.ua.', res.status);
  let text = '';
  try {
    text = ((await res.json()) as { errorDescription?: string }).errorDescription ?? '';
  } catch {
    // ignore
  }
  throw new MonoError(text ? `Monobank: ${text}` : `Monobank повернув помилку ${res.status}.`, res.status);
}

export const fetchClientInfo = (token: string) => request<MonoClientInfo>('/personal/client-info', token);

/** Виписка за період (не довше 31 доби + 1 година), до 500 операцій, від нових до старих. */
export const fetchStatement = (token: string, account: string, from: number, to: number) =>
  request<MonoStatementItem[]>(`/personal/statement/${account}/${from}/${to}`, token);
