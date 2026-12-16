import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  MAX_WATCHED_ACTIVITY_EVENTS,
  type WatchedListActivityEvent
} from '../domain/watchedActivity';

export const WATCHED_LIST_ACTIVITY_KEY = 'qeemat.watched.activity.v1';

type StoredWatchedActivity = {
  nextId: number;
  events: WatchedListActivityEvent[];
};

let mutationQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(task, task);
  mutationQueue = result.then(() => undefined, () => undefined);
  return result;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function normalizeEvent(value: unknown): WatchedListActivityEvent | undefined {
  const record = asRecord(value);
  if (!record) { return undefined; }
  const { id, watchedLinkId, listLabel, siteKey, newProductCount, firstNewProductTitle, checkedAt } = record;
  if (typeof id !== 'number' || !Number.isFinite(id) || id <= 0) { return undefined; }
  if (typeof watchedLinkId !== 'string' || !watchedLinkId || typeof listLabel !== 'string' || !listLabel) { return undefined; }
  if (typeof siteKey !== 'string' || !siteKey || typeof firstNewProductTitle !== 'string' || !firstNewProductTitle) { return undefined; }
  if (typeof newProductCount !== 'number' || !Number.isFinite(newProductCount) || newProductCount <= 0) { return undefined; }
  if (typeof checkedAt !== 'string' || !checkedAt) { return undefined; }
  return {
    id,
    watchedLinkId,
    listLabel,
    siteKey: siteKey as WatchedListActivityEvent['siteKey'],
    newProductCount,
    firstNewProductTitle,
    firstNewProductImageUrl: typeof record.firstNewProductImageUrl === 'string' ? record.firstNewProductImageUrl : undefined,
    firstNewProductPriceMinor: typeof record.firstNewProductPriceMinor === 'number' && Number.isFinite(record.firstNewProductPriceMinor)
      ? record.firstNewProductPriceMinor
      : undefined,
    firstNewProductCurrency: typeof record.firstNewProductCurrency === 'string' ? record.firstNewProductCurrency : undefined,
    source: typeof record.source === 'string' ? record.source as WatchedListActivityEvent['source'] : 'unknown',
    checkedAt
  };
}

async function readStored(): Promise<StoredWatchedActivity> {
  const raw = await AsyncStorage.getItem(WATCHED_LIST_ACTIVITY_KEY);
  if (!raw) { return { nextId: 1, events: [] }; }
  try {
    const parsed = asRecord(JSON.parse(raw));
    const events = Array.isArray(parsed?.events)
      ? parsed.events.map(normalizeEvent).filter((event): event is WatchedListActivityEvent => Boolean(event))
      : [];
    const maxId = events.reduce((max, event) => Math.max(max, event.id), 0);
    const storedNext = typeof parsed?.nextId === 'number' && Number.isFinite(parsed.nextId) ? Math.floor(parsed.nextId) : 1;
    return { nextId: Math.max(storedNext, maxId + 1, 1), events: events.slice(0, MAX_WATCHED_ACTIVITY_EVENTS) };
  } catch {
    return { nextId: 1, events: [] };
  }
}

async function writeStored(stored: StoredWatchedActivity): Promise<void> {
  await AsyncStorage.setItem(WATCHED_LIST_ACTIVITY_KEY, JSON.stringify(stored));
}

/** Record one "new products found" event for a watched list. */
export async function recordWatchedListActivity(
  event: Omit<WatchedListActivityEvent, 'id'>
): Promise<WatchedListActivityEvent> {
  return enqueue(async () => {
    const stored = await readStored();
    const recorded: WatchedListActivityEvent = { ...event, id: stored.nextId };
    const next: StoredWatchedActivity = {
      nextId: stored.nextId + 1,
      events: [recorded, ...stored.events].slice(0, MAX_WATCHED_ACTIVITY_EVENTS)
    };
    await writeStored(next);
    return recorded;
  });
}

export async function listWatchedListActivity(limit = 100): Promise<WatchedListActivityEvent[]> {
  const stored = await readStored();
  return [...stored.events]
    .sort((left, right) => right.checkedAt.localeCompare(left.checkedAt) || right.id - left.id)
    .slice(0, limit);
}

export async function clearWatchedListActivity(): Promise<void> {
  return enqueue(async () => {
    await AsyncStorage.removeItem(WATCHED_LIST_ACTIVITY_KEY);
  });
}
