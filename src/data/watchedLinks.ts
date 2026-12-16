import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  MAX_WATCHED_LINKS,
  MAX_WATCHED_LINK_PRODUCTS,
  WatchedLink,
  WatchedLinkProduct,
  normalizeWatchedLinkUrl
} from '../domain/watchedLinks';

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

function normalizeProduct(value: unknown): WatchedLinkProduct | undefined {
  const record = asRecord(value);
  if (!record) { return undefined; }
  const { id, title, url, currency, brand, imageUrl, priceMinor } = record;
  if (typeof id !== 'string' || !id.trim() || typeof title !== 'string' || !title.trim() || typeof url !== 'string' || !url.trim()) {
    return undefined;
  }
  return {
    id,
    title,
    url,
    currency: typeof currency === 'string' && currency ? currency : 'AED',
    brand: typeof brand === 'string' && brand ? brand : undefined,
    imageUrl: typeof imageUrl === 'string' && imageUrl ? imageUrl : undefined,
    priceMinor: typeof priceMinor === 'number' && Number.isFinite(priceMinor) ? priceMinor : undefined
  };
}

function normalizeStoredLink(value: unknown): WatchedLink | undefined {
  const record = asRecord(value);
  if (!record || typeof record.url !== 'string') { return undefined; }
  const validation = normalizeWatchedLinkUrl(record.url);
  if (!validation.ok) { return undefined; }

  const products = Array.isArray(record.products)
    ? record.products.map(normalizeProduct).filter((product): product is WatchedLinkProduct => Boolean(product)).slice(0, MAX_WATCHED_LINK_PRODUCTS)
    : [];
  const productIds = new Set(products.map((product) => product.id));
  const knownProductIds = Array.isArray(record.knownProductIds)
    ? [...new Set(record.knownProductIds.filter((id): id is string => typeof id === 'string' && id.length > 0))].slice(0, 500)
    : [];
  const newProductIds = Array.isArray(record.newProductIds)
    ? [...new Set(record.newProductIds.filter((id): id is string => typeof id === 'string' && productIds.has(id)))]
    : [];

  return {
    id: validation.id,
    url: validation.url,
    label: typeof record.label === 'string' && record.label.trim() ? record.label : validation.label,
    createdAt: typeof record.createdAt === 'string' && record.createdAt ? record.createdAt : new Date(0).toISOString(),
    lastCheckedAt: typeof record.lastCheckedAt === 'string' ? record.lastCheckedAt : undefined,
    lastSuccessAt: typeof record.lastSuccessAt === 'string' ? record.lastSuccessAt : undefined,
    lastError: typeof record.lastError === 'string' ? record.lastError : undefined,
    knownProductIds,
    products,
    newProductIds,
    newDetectedAt: typeof record.newDetectedAt === 'string' ? record.newDetectedAt : undefined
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
      if (link && !seen.has(link.url)) {
        links.push(link);
        seen.add(link.url);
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

export async function addWatchedLink(rawUrl: string): Promise<{ ok: true; link: WatchedLink } | { ok: false; message: string }> {
  const validation = normalizeWatchedLinkUrl(rawUrl);
  if (!validation.ok) {
    return validation;
  }
  return enqueue(async () => {
    const links = await readAll();
    if (links.some((link) => link.url === validation.url)) {
      return { ok: false as const, message: 'This link is already being watched.' };
    }
    if (links.length >= MAX_WATCHED_LINKS) {
      return { ok: false as const, message: `You can watch up to ${MAX_WATCHED_LINKS} links.` };
    }
    const link: WatchedLink = {
      id: validation.id,
      url: validation.url,
      label: validation.label,
      createdAt: new Date().toISOString(),
      knownProductIds: [],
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
    } else {
      await writeAll([link, ...links]);
    }
  });
}

export async function removeWatchedLink(id: string): Promise<void> {
  return enqueue(async () => {
    const links = await readAll();
    await writeAll(links.filter((link) => link.id !== id));
  });
}

export async function markWatchedLinksSeen(): Promise<void> {
  return enqueue(async () => {
    const links = await readAll();
    if (!links.some((link) => link.newProductIds.length || link.newDetectedAt)) {
      return;
    }
    await writeAll(links.map((link) => ({ ...link, newProductIds: [], newDetectedAt: undefined })));
  });
}

export async function clearWatchedLinks(): Promise<void> {
  return enqueue(async () => {
    await AsyncStorage.removeItem(WATCHED_LINKS_KEY);
  });
}
