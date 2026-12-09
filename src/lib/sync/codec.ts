import type { FinanceData } from '../types';

/** Стискаємо JSON (gzip), щоб тисячі операцій вмістились в один документ (ліміт Firestore — 1 МБ). */
export async function encode(data: FinanceData): Promise<Uint8Array> {
  const json = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream === 'undefined') return json;
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function decode(bytes: Uint8Array): Promise<FinanceData> {
  const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
  let raw = bytes;
  if (gz) {
    const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'));
    raw = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return JSON.parse(new TextDecoder().decode(raw)) as FinanceData;
}
