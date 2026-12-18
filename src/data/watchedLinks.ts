import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  MAX_IGNORED_WATCHED_PRODUCTS,
  MAX_WATCHED_LINKS,
  MAX_WATCHED_LINK_PRODUCTS,
  WatchedLink,
  WatchedLinkProduct,
  acknowledgeWatchedLink,
  getWatchedListSource,
  ignoreWatchedLinkProduct as ignoreProductInLink,
  isWatchedLinkUnread,
  normalizeWatchedLinkUrl,
  restoreWatchedProductWithRecovery,
  restoreWatchedLinkProduct as restoreProductInLink,
  WatchedProductRemovalRecovery,
  watchedLinkId
} from '../domain/watchedLinks';
import type { SiteKey } from '../domain/types';
import { clearAllWatchedProductHistory, clearWatchedProductHistory, recordWatchedProductHistory } from './watchedProductHistory';

export const WATCHED_LINKS_KEY = 'qeemat.watched.links.v1';

let mutationQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(task, task);
  mutationQueue = result.then(() => undefined, () => undefined);
  return result;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

type ParsedProduct = { product: WatchedLinkProduct; firstSeenAt?: string };

function normalizeProduct(value: unknown): ParsedProduct | undefined {
  const record = asRecord(value);
  if (!record) { return undefined; }
  const { id, title, url, currency, brand, imageUrl, priceMinor } = record;
  if (typeof id !== 'string' || !id.trim() || typeof title !== 'string' || !title.trim() || typeof url !== 'string' || !url.trim()) {
    return undefined;
  }
  return {
    firstSeenAt: nonEmptyString(record.firstSeenAt),
    product: {
      id,
      title,
      url,
      currency: typeof currency === 'string' && currency ? currency : 'AED',
      brand: typeof brand === 'string' && brand ? brand : undefined,
      imageUrl: typeof imageUrl === 'string' && imageUrl ? imageUrl : undefined,
      priceMinor: typeof priceMinor === 'number' && Number.isFinite(priceMinor) ? priceMinor : undefined
    }
  };
}

function normalizeStoredLink(value: unknown): WatchedLink | undefined {
  const record = asRecord(value);
  if (!record || typeof record.url !== 'string') { return undefined; }
  const validation = normalizeWatchedLinkUrl(record.url);
  if (!validation.ok) { return undefined; }

  // Legacy records predate multi-source lists and carry no siteKey. Infer the
  // source from the validated URL; an unknown stored key also falls back to
  // the detected source rather than silently relabelling another store as BFL.
  const storedSiteKey = nonEmptyString(record.siteKey);
  const siteKey: SiteKey = getWatchedListSource(storedSiteKey)?.siteKey ?? validation.siteKey;

  const createdAt = nonEmptyString(record.createdAt) ?? new Date(0).toISOString();
  const lastCheckedAt = nonEmptyString(record.lastCheckedAt);
  const lastSuccessAt = nonEmptyString(record.lastSuccessAt);
  const lastError = nonEmptyString(record.lastError);
  const newDetectedAt = nonEmptyString(record.newDetectedAt);
  const newAcknowledgedAt = nonEmptyString(record.newAcknowledgedAt);
  const scanPages = typeof record.scanPages === 'number' && Number.isFinite(record.scanPages) && record.scanPages >= 1
    ? Math.floor(record.scanPages)
    : undefined;

  const parsedProducts = Array.isArray(record.products)
    ? record.products.map(normalizeProduct).filter((entry): entry is ParsedProduct => Boolean(entry)).slice(0, MAX_WATCHED_LINK_PRODUCTS)
    : [];
  const productIds = new Set(parsedProducts.map(({ product }) => product.id));
  const ignoredProductIds = Array.isArray(record.ignoredProductIds)
    ? [...new Set(record.ignoredProductIds.filter((id): id is string => typeof id === 'string' && id.length > 0))].slice(0, MAX_IGNORED_WATCHED_PRODUCTS)
    : [];
  const ignoredIdSet = new Set(ignoredProductIds);
  const knownProductIds = Array.isArray(record.knownProductIds)
    ? [...new Set(record.knownProductIds.filter((id): id is string => typeof id === 'string' && id.length > 0))].slice(0, 500)
    : [];
  const storedNewProductIds = Array.isArray(record.newProductIds)
    ? [...new Set(record.newProductIds.filter((id): id is string => typeof id === 'string' && productIds.has(id)))]
    : [];
  // A product flagged as new in storage keeps its newDetectedAt-based
  // firstSeenAt even if it is ignored now; only the new flag is suppressed.
  const newIdSet = new Set(storedNewProductIds);
  const newProductIds = storedNewProductIds.filter((id) => !ignoredIdSet.has(id));
  // Products first seen before firstSeenAt existed: a product flagged as new
  // dates from newDetectedAt, otherwise from the last successful snapshot.
  const legacyFirstSeenAt = lastSuccessAt ?? createdAt;
  const products: WatchedLinkProduct[] = parsedProducts.map(({ product, firstSeenAt }) => ({
    ...product,
    firstSeenAt: firstSeenAt
      ?? (newIdSet.has(product.id) ? newDetectedAt : undefined)
      ?? legacyFirstSeenAt
  }));

  return {
    id: watchedLinkId(validation.url, siteKey),
    siteKey,
    url: validation.url,
    label: typeof record.label === 'string' && record.label.trim() ? record.label : validation.label,
    createdAt,
    lastCheckedAt,
    lastSuccessAt,
    lastError,
    knownProductIds,
    ignoredProductIds,
    products,
    newProductIds,
    newDetectedAt,
    newAcknowledgedAt,
    ...(scanPages !== undefined ? { scanPages, scanTruncated: record.scanTruncated === true } : {}),
    ...(typeof record.notifyNewProducts === 'boolean' ? { notifyNewProducts: record.notifyNewProducts } : {})
  };
}

async function writeAll(links: WatchedLink[]): Promise<void> {
  await AsyncStorage.setItem(WATCHED_LINKS_KEY, JSON.stringify(links.slice(0, MAX_WATCHED_LINKS)));
}

async function readAll(): Promise<WatchedLink[]> {
  const raw = await AsyncStorage.getItem(WATCHED_LINKS_KEY);
  if (!raw) { return []; }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) { return []; }
    const links: WatchedLink[] = [];
    const seen = new Set<string>();
    for (const entry of parsed) {
      const link = normalizeStoredLink(entry);
      if (link && !seen.has(link.id)) {
        links.push(link);
        seen.add(link.id);
      }
    }
    return links.slice(0, MAX_WATCHED_LINKS);
  } catch {
    return [];
  }
}

export async function listWatchedLinks(): Promise<WatchedLink[]> {
  return readAll();
}

export async function getWatchedLink(id: string): Promise<WatchedLink | undefined> {
  const links = await readAll();
  return links.find((link) => link.id === id);
}

export async function addWatchedLink(rawUrl: string): Promise<{ ok: true; link: WatchedLink } | { ok: false; message: string; existingId?: string }> {
  const validation = normalizeWatchedLinkUrl(rawUrl);
  if (!validation.ok) {
    return validation;
  }
  return enqueue(async () => {
    const links = await readAll();
    const existing = links.find((link) => link.id === validation.id);
    if (existing) {
      return { ok: false as const, message: 'This link is already being watched.', existingId: existing.id };
    }
    if (links.length >= MAX_WATCHED_LINKS) {
      return { ok: false as const, message: `You can watch up to ${MAX_WATCHED_LINKS} links.` };
    }
    const link: WatchedLink = {
      id: validation.id,
      siteKey: validation.siteKey,
      url: validation.url,
      label: validation.label,
      createdAt: new Date().toISOString(),
      knownProductIds: [],
      ignoredProductIds: [],
      products: [],
      newProductIds: []
    };
    await writeAll([link, ...links]);
    return { ok: true as const, link };
  });
}

export async function saveWatchedLink(link: WatchedLink): Promise<void> {
  return enqueue(async () => {
    const links = await readAll();
    const index = links.findIndex((entry) => entry.id === link.id);
    if (index >= 0) {
      links[index] = link;
      await writeAll(links);
    }
    // Update-only: a check that finishes after the user removed the list must
    // not resurrect it.
  });
}

/**
 * Save a successful check and record its per-product history in the same
 * watched-links mutation queue. If the list was removed (or all data cleared)
 * while the check was in flight, neither the snapshot nor history is written
 * back — a late check can never recreate an orphan history key after removal.
 */
export async function saveWatchedLinkCheck(
  link: WatchedLink,
  recordHistory: (linkId: string, products: WatchedLinkProduct[], checkedAt: string) => Promise<unknown> = recordWatchedProductHistory
): Promise<boolean> {
  return enqueue(async () => {
    const links = await readAll();
    const index = links.findIndex((entry) => entry.id === link.id);
    if (index < 0) { return false; }
    links[index] = link;
    await writeAll(links);
    const checkedAt = link.lastCheckedAt ?? link.lastSuccessAt;
    if (checkedAt) {
      try {
        await recordHistory(link.id, link.products, checkedAt);
      } catch {
        // History is best-effort; a history write failure must never fail the check.
      }
    }
    return true;
  });
}

export async function removeWatchedLink(id: string): Promise<void> {
  return enqueue(async () => {
    const links = await readAll();
    await writeAll(links.filter((link) => link.id !== id));
    await clearWatchedProductHistory(id).catch(() => undefined);
  });
}

export async function markWatchedLinksSeen(): Promise<void> {
  return enqueue(async () => {
    const links = await readAll();
    const acknowledgedAt = new Date().toISOString();
    let changed = false;
    const updated = links.map((link) => {
      if (!isWatchedLinkUnread(link)) { return link; }
      changed = true;
      return acknowledgeWatchedLink(link, acknowledgedAt);
    });
    if (!changed) { return; }
    await writeAll(updated);
  });
}

export async function markWatchedLinkSeen(id: string): Promise<void> {
  return enqueue(async () => {
    const links = await readAll();
    const index = links.findIndex((link) => link.id === id);
    if (index < 0) { return; }
    const link = links[index];
    if (!isWatchedLinkUnread(link)) { return; }
    links[index] = acknowledgeWatchedLink(link);
    await writeAll(links);
  });
}

/** Persist a list's "notify me about new products" preference. */
export async function setWatchedLinkNotifications(id: string, enabled: boolean): Promise<WatchedLink | undefined> {
  return enqueue(async () => {
    const links = await readAll();
    const index = links.findIndex((link) => link.id === id);
    if (index < 0) { return undefined; }
    const updated = { ...links[index], notifyNewProducts: enabled };
    links[index] = updated;
    await writeAll(links);
    return updated;
  });
}

export async function ignoreWatchedLinkProduct(linkId: string, productId: string): Promise<WatchedLink | undefined> {
  return enqueue(async () => {
    const links = await readAll();
    const index = links.findIndex((link) => link.id === linkId);
    if (index < 0) { return undefined; }
    const updated = ignoreProductInLink(links[index], productId);
    links[index] = updated;
    await writeAll(links);
    return updated;
  });
}

export async function restoreWatchedLinkProduct(linkId: string, productId: string): Promise<WatchedLink | undefined> {
  return enqueue(async () => {
    const links = await readAll();
    const index = links.findIndex((link) => link.id === linkId);
    if (index < 0) { return undefined; }
    const updated = restoreProductInLink(links[index], productId);
    links[index] = updated;
    await writeAll(links);
    return updated;
  });
}

export async function restoreWatchedLinkProductWithRecovery(
  linkId: string,
  recovery: WatchedProductRemovalRecovery
): Promise<WatchedLink | undefined> {
  return enqueue(async () => {
    const links = await readAll();
    const index = links.findIndex((link) => link.id === linkId);
    if (index < 0) { return undefined; }
    const updated = restoreWatchedProductWithRecovery(links[index], recovery);
    links[index] = updated;
    await writeAll(links);
    return updated;
  });
}

export async function clearWatchedLinks(): Promise<void> {
  return enqueue(async () => {
    await AsyncStorage.removeItem(WATCHED_LINKS_KEY);
    await clearAllWatchedProductHistory().catch(() => undefined);
  });
}
