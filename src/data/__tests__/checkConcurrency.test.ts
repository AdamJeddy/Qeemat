jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createTrackedProduct,
  deleteAllLocalData,
  deleteTrackedProduct,
  getTrackedProduct,
  initializeDatabase,
  listActivityEvents,
  listSnapshots,
  recordFailedCheck,
  recordSuccessfulCheck,
  updateTrackingSettings
} from '../database';
import { ParsedProduct, TrackedProduct } from '../../domain/types';

function parsedProduct(name: string, priceMinor: number): ParsedProduct {
  return {
    siteKey: 'noon',
    canonicalUrl: `https://www.noon.com/${name}`,
    title: name,
    priceMinor,
    currency: 'AED',
    availability: 'in_stock'
  };
}

async function track(name: string, priceMinor = 10000): Promise<TrackedProduct> {
  const parsed = parsedProduct(name, priceMinor);
  const id = await createTrackedProduct({
    sourceUrl: parsed.canonicalUrl,
    parsed,
    checkPreference: 'daily',
    alertMode: 'price_drop'
  });
  return (await getTrackedProduct(id))!;
}

describe('check persistence during overlapping work', () => {
  beforeEach(async () => {
    await initializeDatabase();
    await deleteAllLocalData();
    jest.clearAllMocks();
  });

  it('preserves both product updates and every snapshot when different products finish together', async () => {
    const first = await track('first');
    const second = await track('second', 20000);

    await Promise.all([
      recordSuccessfulCheck(first, parsedProduct('first', 8000), 'manual_single'),
      recordSuccessfulCheck(second, parsedProduct('second', 16000), 'background')
    ]);

    expect((await getTrackedProduct(first.id))?.currentPriceMinor).toBe(8000);
    expect((await getTrackedProduct(second.id))?.currentPriceMinor).toBe(16000);
    const snapshots = [...await listSnapshots(first.id), ...await listSnapshots(second.id)];
    expect(snapshots).toHaveLength(4);
    expect(new Set(snapshots.map((snapshot) => snapshot.id)).size).toBe(4);
  });

  it('compares a later check with the latest committed price even when its captured product is older', async () => {
    const captured = await track('price-baseline');

    await recordSuccessfulCheck(captured, parsedProduct('price-baseline', 8000), 'manual_single');
    const result = await recordSuccessfulCheck(captured, parsedProduct('price-baseline', 9000), 'background');

    expect(result?.previousPriceMinor).toBe(8000);
    expect(await getTrackedProduct(captured.id)).toEqual(expect.objectContaining({
      currentPriceMinor: 9000,
      previousPriceMinor: 8000,
      lastPriceChangeMinor: 8000
    }));
  });

  it('keeps a completed price check and tracking settings saved at the same time', async () => {
    const product = await track('settings-race');

    await Promise.all([
      recordSuccessfulCheck(product, parsedProduct('settings-race', 8000), 'background'),
      updateTrackingSettings(product.id, {
        alertMode: 'target_price',
        targetPriceMinor: 7500,
        checkPreference: 'weekly',
        folder: 'Gifts',
        isActive: false
      })
    ]);

    expect(await getTrackedProduct(product.id)).toEqual(expect.objectContaining({
      currentPriceMinor: 8000,
      alertMode: 'target_price',
      targetPriceMinor: 7500,
      checkPreference: 'weekly',
      folder: 'Gifts',
      isActive: false
    }));
    expect(await listSnapshots(product.id)).toHaveLength(2);
  });

  it.each(['success', 'failure'] as const)('does not leave orphan snapshots when a %s arrives after deletion', async (outcome) => {
    const captured = await track('removed-during-check');
    await deleteTrackedProduct(captured.id);

    if (outcome === 'success') {
      await recordSuccessfulCheck(captured, parsedProduct('removed-during-check', 8000), 'background');
    } else {
      await recordFailedCheck(captured, 'network_error', 'background');
    }

    expect(await getTrackedProduct(captured.id)).toBeUndefined();
    expect(await listSnapshots(captured.id)).toEqual([]);
  });

  it('allows a later check to save after a previous storage write fails', async () => {
    const product = await track('storage-recovery');
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('Storage unavailable'));

    await expect(recordSuccessfulCheck(product, parsedProduct('storage-recovery', 8000), 'background'))
      .rejects.toThrow('Storage unavailable');
    await recordSuccessfulCheck(product, parsedProduct('storage-recovery', 9000), 'manual_single');

    expect((await getTrackedProduct(product.id))?.currentPriceMinor).toBe(9000);
    expect(await listSnapshots(product.id)).toHaveLength(2);
  });

  it('commits price-change activity using the latest committed baseline with its snapshot', async () => {
    const captured = await track('activity-baseline');

    await recordSuccessfulCheck(captured, parsedProduct('activity-baseline', 8000), 'manual_single');
    await recordSuccessfulCheck(captured, parsedProduct('activity-baseline', 9000), 'background');

    const events = await listActivityEvents();
    expect(events).toHaveLength(3);
    expect(events).toContainEqual(expect.objectContaining({
      trackedProductId: captured.id,
      previousPriceMinor: 8000,
      newPriceMinor: 9000,
      priceDirection: 'up',
      source: 'background'
    }));
    expect(await listSnapshots(captured.id)).toHaveLength(3);
  });

  it('records OOS and restock activity only on committed availability transitions', async () => {
    const captured = await track('availability-baseline');
    const oos: ParsedProduct = { ...parsedProduct('availability-baseline', 10000), priceMinor: undefined, availability: 'out_of_stock' };

    await recordSuccessfulCheck(captured, oos, 'background');
    await recordSuccessfulCheck(captured, oos, 'background');
    await recordSuccessfulCheck(captured, parsedProduct('availability-baseline', 9000), 'manual_single');

    const events = await listActivityEvents();
    expect(events).toHaveLength(3);
    expect(events.filter((event) => event.availability === 'out_of_stock')).toHaveLength(1);
    expect(events.filter((event) => event.availability === 'in_stock')).toEqual([
      expect.objectContaining({ previousPriceMinor: 10000, newPriceMinor: 9000, source: 'manual_single' })
    ]);
    expect((await getTrackedProduct(captured.id))?.lastAvailability).toBe('in_stock');
    expect(await listSnapshots(captured.id)).toHaveLength(4);
  });

  it('leaves the price, snapshots, and activity unchanged when committing a check fails', async () => {
    const captured = await track('atomic-check');
    const beforeEvents = await listActivityEvents();
    const beforeSnapshots = await listSnapshots(captured.id);
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('Storage unavailable'));

    await expect(recordSuccessfulCheck(captured, parsedProduct('atomic-check', 8000), 'background'))
      .rejects.toThrow('Storage unavailable');

    expect(await getTrackedProduct(captured.id)).toEqual(captured);
    expect(await listSnapshots(captured.id)).toEqual(beforeSnapshots);
    expect(await listActivityEvents()).toEqual(beforeEvents);
  });
});
