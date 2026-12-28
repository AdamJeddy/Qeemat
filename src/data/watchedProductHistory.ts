import AsyncStorage from '@react-native-async-storage/async-storage';

import type { WatchedLinkProduct } from '../domain/watchedLinks';

/** Price observations recorded from successful watched-list checks. */
export type WatchedProductPricePoint = {
  priceMinor: number;
  currency: string;
  checkedAt: string;
};

export type WatchedProductHistoryMap = Record<string, WatchedProductPricePoint[]>;

export const WATCHED_PRODUCT_HISTORY_PREFIX = 'qeemat.watched.product-history.v1.';
export const MAX_WATCHED_PRODUCT_HISTORY_POINTS = 30;

let mutationQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(task, task);
  mutationQueue = result.then(() => undefined, () => undefined);
  return result;
}

function historyKey(linkId: string): string {
  return `${WATCHED_PRODUCT_HISTORY_PREFIX}${linkId}`;
}

function validPoint(value: unknown): WatchedProductPricePoint | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) { return undefined; }
  const record = value as Record<string, unknown>;
  if (typeof record.priceMinor !== 'number' || !Number.isFinite(record.priceMinor)) { return undefined; }
  if (typeof record.currency !== 'string' || !record.currency) { return undefined; }
  if (typeof record.checkedAt !== 'string' || !record.checkedAt) { return undefined; }
  return { priceMinor: record.priceMinor, currency: record.currency, checkedAt: record.checkedAt };
}

function normalizeHistory(value: unknown): WatchedProductHistoryMap {
  if (typeof value !== 'string' || !value) { return {}; }
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { return {}; }
    const result: WatchedProductHistoryMap = {};
    for (const [productId, rawPoints] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(rawPoints)) { continue; }
      const points = rawPoints
        .map(validPoint)
        .filter((point): point is WatchedProductPricePoint => Boolean(point))
        .sort((left, right) => left.checkedAt.localeCompare(right.checkedAt))
        .slice(-MAX_WATCHED_PRODUCT_HISTORY_POINTS);
      if (points.length && productId) {
        result[productId] = points;
      }
    }
    return result;
  } catch {
    return {};
  }
}

/**
 * Fold one successful list snapshot into per-product observations. Only a
 * first price or an actual price/currency change is recorded, so history stays
 * bounded and mirrors the change-point chart used by standalone products.
 * Entries for products absent from the new snapshot are dropped; a product
 * temporarily missing a price keeps its previous observations.
 */
export function mergeWatchedProductHistory(
  current: WatchedProductHistoryMap,
  products: WatchedLinkProduct[],
  checkedAt: string
): WatchedProductHistoryMap {
  const next: WatchedProductHistoryMap = {};
  for (const product of products) {
    const existing = current[product.id] ?? [];
    if (product.priceMinor === undefined) {
      if (existing.length) {
        next[product.id] = existing;
      }
      continue;
    }
    const last = existing[existing.length - 1];
    if (!last || last.priceMinor !== product.priceMinor || last.currency !== product.currency) {
      next[product.id] = [...existing, {
        priceMinor: product.priceMinor,
        currency: product.currency,
        checkedAt
      }]
        .sort((left, right) => left.checkedAt.localeCompare(right.checkedAt))
        .slice(-MAX_WATCHED_PRODUCT_HISTORY_POINTS);
    } else {
      next[product.id] = existing;
    }
  }
  return next;
}

export async function getWatchedProductHistory(linkId: string): Promise<WatchedProductHistoryMap> {
  try {
    return normalizeHistory(await AsyncStorage.getItem(historyKey(linkId)));
  } catch {
    return {};
  }
}

export async function recordWatchedProductHistory(
  linkId: string,
  products: WatchedLinkProduct[],
  checkedAt: string
): Promise<WatchedProductHistoryMap> {
  return enqueue(async () => {
    const current = await getWatchedProductHistory(linkId);
    const next = mergeWatchedProductHistory(current, products, checkedAt);
    await AsyncStorage.setItem(historyKey(linkId), JSON.stringify(next));
    return next;
  });
}

export async function clearWatchedProductHistory(linkId: string): Promise<void> {
  return enqueue(async () => {
    await AsyncStorage.removeItem(historyKey(linkId));
  });
}

export async function clearAllWatchedProductHistory(): Promise<void> {
  return enqueue(async () => {
    const keys = await AsyncStorage.getAllKeys();
    const historyKeys = keys.filter((key) => key.startsWith(WATCHED_PRODUCT_HISTORY_PREFIX));
    if (historyKeys.length) {
      await AsyncStorage.multiRemove(historyKeys);
    }
  });
}
