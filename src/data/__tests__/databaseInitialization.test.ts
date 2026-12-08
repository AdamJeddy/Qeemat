jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import type { PriceSnapshot, ProductDraft, TrackedProduct } from '../../domain/types';

const STORE_KEY = 'qeemat.local-store.v1';
const original: TrackedProduct = {
  id: 1, siteKey: 'noon', url: 'https://www.noon.com/legacy', canonicalUrl: 'https://www.noon.com/legacy',
  title: 'Legacy product', currency: 'AED', currentPriceMinor: 8000, alertMode: 'price_drop',
  checkPreference: 'daily', isActive: true, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z'
};
const snapshots: PriceSnapshot[] = [10000, 8000].map((priceMinor, index) => ({
  id: index + 1, trackedProductId: original.id, priceMinor, currency: 'AED', availability: 'in_stock',
  status: 'ok', source: 'background', checkedAt: `2026-12-0${index + 1}T00:00:00Z`
}));
const nextProduct: ProductDraft = {
  parsed: { siteKey: 'noon', canonicalUrl: 'https://www.noon.com/new', title: 'New product', priceMinor: 5000, currency: 'AED', availability: 'in_stock' },
  sourceUrl: 'https://www.noon.com/new', alertMode: 'price_drop', checkPreference: 'daily'
};

function loadFreshDatabase() {
  const storage = require('@react-native-async-storage/async-storage') as typeof import('@react-native-async-storage/async-storage').default;
  const database = require('../database') as typeof import('../database');
  return { storage, database };
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((finish) => { resolve = finish; });
  return { promise, resolve };
}

async function seedLegacyStore(storage: ReturnType<typeof loadFreshDatabase>['storage']) {
  await storage.setItem(STORE_KEY, JSON.stringify({
    products: [original], snapshots, activity: [], nextProductId: 2, nextSnapshotId: 3, nextActivityId: 1
  }));
}

describe('database cold initialization', () => {
  beforeEach(() => { jest.resetModules(); });

  it('makes overlapping initialization, reads, and creation wait for migrations without losing history', async () => {
    const { storage, database } = loadFreshDatabase();
    await seedLegacyStore(storage);
    const migrationStarted = deferred();
    const releaseMigration = deferred();
    const setItem = storage.setItem as jest.Mock;
    const persist = setItem.getMockImplementation()!;
    let paused = false;
    setItem.mockImplementation(async (...args: unknown[]) => {
      if (args[0] === STORE_KEY && !paused) {
        paused = true;
        migrationStarted.resolve();
        await releaseMigration.promise;
      }
      return persist(...args);
    });

    const initializing = database.initializeDatabase();
    await migrationStarted.promise;
    let readFinished = false;
    let createFinished = false;
    const reading = database.listProductsWithSnapshots().then((products) => { readFinished = true; return products; });
    const creating = database.createTrackedProduct(nextProduct).then((id) => { createFinished = true; return id; });
    const initializingAgain = database.initializeDatabase();
    try {
      await Promise.resolve();
      await Promise.resolve();
      expect(readFinished).toBe(false);
      expect(createFinished).toBe(false);
    } finally {
      releaseMigration.resolve();
    }
    const [, , readProducts, createdId] = await Promise.all([initializing, initializingAgain, reading, creating]);

    expect(readProducts.find(({ product }) => product.id === original.id)?.product.lastPriceChangeMinor).toBe(10000);
    expect(createdId).toBe(2);
    expect(await database.listTrackedProducts()).toHaveLength(2);
    expect(await database.listSnapshots(original.id)).toEqual([...snapshots].reverse());
    expect(await database.listSnapshots(createdId)).toHaveLength(1);
    const events = await database.listActivityEvents();
    expect(events).toHaveLength(3);
    expect(new Set(events.map((event) => event.id)).size).toBe(3);
    expect(events).toContainEqual(expect.objectContaining({ trackedProductId: original.id, previousPriceMinor: 10000, newPriceMinor: 8000, priceDirection: 'down' }));
  });

  it.each(['initial read', 'migration write'] as const)('allows initialization and mutation to retry after a failed %s', async (failure) => {
    const { storage, database } = loadFreshDatabase();
    if (failure === 'migration write') { await seedLegacyStore(storage); }
    const error = new Error('Initialization storage failure');
    if (failure === 'initial read') { (storage.getItem as jest.Mock).mockRejectedValueOnce(error); }
    else { (storage.setItem as jest.Mock).mockRejectedValueOnce(error); }

    const attempts = await Promise.allSettled([database.initializeDatabase(), database.listTrackedProducts()]);
    expect(attempts).toEqual([{ status: 'rejected', reason: error }, { status: 'rejected', reason: error }]);
    const [, createdId] = await Promise.all([database.initializeDatabase(), database.createTrackedProduct(nextProduct)]);

    expect(createdId).toBe(failure === 'migration write' ? 2 : 1);
    expect((await database.getTrackedProduct(createdId))?.title).toBe('New product');
    expect(await database.listSnapshots(createdId)).toHaveLength(1);
    if (failure === 'migration write') {
      expect((await database.getTrackedProduct(original.id))?.lastPriceChangeMinor).toBe(10000);
      expect(await database.listSnapshots(original.id)).toHaveLength(2);
      expect(await database.listActivityEvents()).toHaveLength(3);
    }
  });
});
