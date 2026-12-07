import type { Category, Transaction } from './types';

/** Простий CSV-парсер: лапки, екранування "", роздільник , або ; (визначається за заголовком). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

/** Груба відповідність MCC-кодів стандартним категоріям (за назвою категорії). */
const MCC_GROUPS: Array<[string, number[]]> = [
  ['Продукти', [5411, 5412, 5422, 5441, 5451, 5462, 5499, 5311, 5331]],
  ['Кафе та ресторани', [5811, 5812, 5813, 5814]],
  ['Транспорт', [4111, 4112, 4121, 4131, 4784, 4789, 5541, 5542, 5172, 7523, 4511, 3000]],
  ['Житло та комуналка', [4900, 6513]],
  ["Здоров'я", [5912, 5122, 8011, 8021, 8031, 8042, 8043, 8062, 8071, 8099]],
  ['Розваги', [7832, 7841, 7922, 7929, 7991, 7994, 7996, 7997, 7999, 5815, 5816]],
  ['Одяг', [5611, 5621, 5631, 5641, 5651, 5655, 5661, 5691, 5699]],
  ["Зв'язок та підписки", [4812, 4814, 4816, 4899, 5817, 5818]],
];

export function categoryNameForMcc(mcc: number): string | undefined {
  return MCC_GROUPS.find(([, codes]) => codes.includes(mcc))?.[0];
}

export interface ColumnMap {
  date: number;
  amount: number;
  description: number;
  mcc: number;
}

/** Шукає потрібні колонки за ключовими словами в заголовку (формат виписки Monobank або подібний). */
export function detectColumns(header: string[]): ColumnMap | null {
  const h = header.map((x) => x.trim().toLowerCase());
  const idx = (...patterns: RegExp[]) => h.findIndex((c) => patterns.some((p) => p.test(c)));
  const date = idx(/^дата/, /date/);
  // У Monobank: "Сума в валюті картки (UAH)" — саме вона змінює баланс рахунку.
  let amount = idx(/сума в валюті картки/, /сума.*картки/);
  if (amount === -1) amount = idx(/^сума/, /amount/);
  const description = idx(/деталі/, /опис/, /призначення/, /description/, /details/);
  const mcc = idx(/^mcc$/);
  if (date === -1 || amount === -1) return null;
  return { date, amount, description, mcc };
}

/** "07.12.2026 14:33:10" | "2026-12-07" | "07.12.26" -> "2026-12-07" */
export function parseDate(value: string): string | null {
  const v = value.trim();
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

/** Знакова сума в копійках: "-1 234,50" -> -123450 */
export function parseSignedAmount(value: string): number | null {
  const v = value.replace(/[\s ]/g, '').replace(',', '.');
  if (!/^[-+]?\d+(\.\d+)?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}

export interface ImportResult {
  transactions: Transaction[];
  duplicates: number;
  invalid: number;
}

export function buildImport(
  rows: string[][],
  accountId: string,
  categories: Category[],
  existing: Transaction[],
  makeId: () => string,
): ImportResult | null {
  if (rows.length === 0) return null;
  const cols = detectColumns(rows[0]);
  if (!cols) return null;

  const seen = new Set(existing.map((t) => t.importKey).filter(Boolean));
  const byName = new Map(categories.map((c) => [`${c.kind}:${c.name}`, c.id]));
  const result: ImportResult = { transactions: [], duplicates: 0, invalid: 0 };

  for (const row of rows.slice(1)) {
    const date = parseDate(row[cols.date] ?? '');
    const amount = parseSignedAmount(row[cols.amount] ?? '');
    if (!date || amount === null || amount === 0) {
      result.invalid++;
      continue;
    }
    const description = cols.description >= 0 ? (row[cols.description] ?? '').trim() : '';
    const importKey = `${accountId}|${(row[cols.date] ?? '').trim()}|${amount}|${description}`;
    if (seen.has(importKey)) {
      result.duplicates++;
      continue;
    }
    seen.add(importKey);

    const isIncome = amount > 0;
    const mcc = cols.mcc >= 0 ? Number(row[cols.mcc]) : NaN;
    const categoryName = isIncome ? undefined : categoryNameForMcc(mcc);
    const categoryId = categoryName ? byName.get(`expense:${categoryName}`) : undefined;

    const tx: Transaction = {
      id: makeId(),
      type: isIncome ? 'income' : 'expense',
      accountId,
      amount: Math.abs(amount),
      date,
      importKey,
    };
    if (categoryId) tx.categoryId = categoryId;
    if (description) tx.note = description;
    result.transactions.push(tx);
  }
  return result;
}
