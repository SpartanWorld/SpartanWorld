import type { Cents, Inflow } from './types';

/**
 * Надходження може складатися з моїх послуг і транзиту — рекламного бюджету клієнта, який піде далі.
 * Транзит не є доходом і не враховується в бюджеті, але входить у базу податку ФОП.
 */

/** Транзит у плані (у валюті плану), не більше за всю суму. */
export const planTransit = (x: Inflow): Cents => Math.min(x.transit ?? 0, x.amount);

/** Скільки реально отримано, ₴: факт рахується лише після позначки «Оплачено». */
export const received = (x: Inflow): Cents => (x.paid ? (x.fact ?? 0) : 0);

/** Транзит в отриманій сумі, ₴. Для валютного плану — пропорційно до факту в гривні. */
export function receivedTransit(x: Inflow): Cents {
  const fact = received(x);
  const transit = planTransit(x);
  if (!fact || !transit) return 0;
  if (x.currency === 'UAH') return Math.min(transit, fact);
  return Math.round((fact * transit) / x.amount);
}

/** Моя частина отриманого, ₴. */
export const receivedOwn = (x: Inflow): Cents => received(x) - receivedTransit(x);
