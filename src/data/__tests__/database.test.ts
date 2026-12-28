jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';

import { createTrackedProduct, DeletedTrackedProduct, deleteAllLocalData, deleteTrackedProductWithRecovery, deleteTrackedProducts, deriveLastPriceChange, getProductWithSnapshots, getTrackedProduct, initializeDatabase, listActivityEvents, listSnapshots, listTrackedProducts, recordSuccessfulCheck, restoreDeletedTrackedProduct, updateTrackedProducts, updateTrackingSettings } from '../database';
import { getTrackedAlternativesSnapshot, saveTrackedAlternativesSnapshot, type TrackedAlternativesSnapshotInput } from '../trackedAlternativesCache';
import { ParsedProduct, PriceSnapshot, ProductDraft, TrackedProduct } from '../../domain/types';

describe('createTrackedProduct', () => {
  beforeEach(async () => {
    await initializeDatabase();
    await deleteAllLocalData();
  });

  afterEach(async () => {
    await deleteAllLocalData();
  });

  it('saves a product category and lets the user change or clear it', async () => {
    const id = await createTrackedProduct({ sourceUrl: 'https://www.noon.com/example', checkPreference: 'daily', alertMode: 'price_drop', category: 'footwear', brand: 'Example', parsed: {
      siteKey: 'noon', canonicalUrl: 'https://www.noon.com/example', title: 'Shoes', priceMinor: 10000, currency: 'AED', availability: 'in_stock'
    } });
    expect((await getTrackedProduct(id))?.category).toBe('footwear');
    expect((await getTrackedProduct(id))?.brand).toBe('Example');
    await updateTrackingSettings(id, { alertMode: 'price_drop', checkPreference: 'daily', isActive: true, category: 'clothing' });
    expect((await getTrackedProduct(id))?.category).toBe('clothing');
    await updateTrackingSettings(id, { alertMode: 'price_drop', checkPreference: 'daily', isActive: true, category: null });
    expect((await getTrackedProduct(id))?.category).toBeUndefined();
    expect((await getTrackedProduct(id))?.categoryExcluded).toBe(true);
  });

  it('keeps source metadata on creation and updates it without losing missing fields or a user category', async () => {
    const parsed = { siteKey: 'nike_uae' as const, canonicalUrl: 'https://www.nike.ae/en/example.html', title: 'Runner', priceMinor: 10000, currency: 'AED', availability: 'in_stock' as const,
      sourceMetadata: { categoryPath: ['Women', 'Shoes'], productType: 'Running shoes', brand: 'Nike', attributes: { material: 'Mesh' } } };
    const id = await createTrackedProduct({ sourceUrl: parsed.canonicalUrl, checkPreference: 'daily', alertMode: 'price_drop', category: 'clothing', parsed });
    const tracked = (await getTrackedProduct(id))!;
    expect(tracked.sourceMetadata).toEqual(parsed.sourceMetadata);
    expect(tracked.brand).toBe('Nike');
    await recordSuccessfulCheck(tracked, { ...parsed, sourceMetadata: { productType: 'Trail running shoes', attributes: { color: 'Blue' } } }, 'manual_single');
    const updated = (await getTrackedProduct(id))!;
    expect(updated.category).toBe('clothing');
    expect(updated.sourceMetadata).toEqual({ categoryPath: ['Women', 'Shoes'], productType: 'Trail running shoes', brand: 'Nike', attributes: { material: 'Mesh', color: 'Blue' } });
    await recordSuccessfulCheck(updated, { ...parsed, sourceMetadata: undefined }, 'manual_single');
    expect((await getTrackedProduct(id))?.sourceMetadata).toEqual(updated.sourceMetadata);
  });

  it('persists the selected variant with a new tracker', async () => {
    const id = await createTrackedProduct({
      sourceUrl: 'https://www.levelshoes.com/example.html',
      checkPreference: 'daily',
      alertMode: 'price_drop',
      variant: {
        id: 'SHOE-43',
        label: 'Size: EU 43',
        attributes: [{ name: 'Size', value: 'EU 43' }],
        url: 'https://www.levelshoes.com/example-size-43.html'
      },
      parsed: {
        siteKey: 'level_shoes',
        canonicalUrl: 'https://www.levelshoes.com/example.html',
        title: 'Example sneaker',
        priceMinor: 49000,
        currency: 'AED',
        availability: 'in_stock',
        selectedVariant: {
          id: 'SHOE-43',
          label: 'Size: EU 43',
          attributes: [{ name: 'Size', value: 'EU 43' }],
          url: 'https://www.levelshoes.com/example-size-43.html'
        }
      }
    });

    expect((await getTrackedProduct(id))?.variant).toEqual({
      id: 'SHOE-43',
      label: 'Size: EU 43',
      attributes: [{ name: 'Size', value: 'EU 43' }],
      url: 'https://www.levelshoes.com/example-size-43.html'
    });
  });

  it('persists local organization and alert preferences', async () => {
    const id = await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/example',
      checkPreference: 'daily',
      alertMode: 'price_drop',
      minimumPriceDropMinor: 2500,
      restockAlertEnabled: false,
      folder: ' Running ',
      parsed: {
        siteKey: 'noon',
        canonicalUrl: 'https://www.noon.com/example',
        title: 'Example product',
        priceMinor: 10000,
        currency: 'AED',
        availability: 'in_stock'
      }
    });

    await updateTrackingSettings(id, {
      alertMode: 'price_drop',
      checkPreference: 'weekly',
      minimumPriceDropMinor: 5000,
      restockAlertEnabled: true,
      folder: 'Gifts',
      isActive: true
    });

    expect(await getTrackedProduct(id)).toEqual(expect.objectContaining({
      minimumPriceDropMinor: 5000,
      restockAlertEnabled: true,
      folder: 'Gifts',
      checkPreference: 'weekly'
    }));
  });

  it('reuses existing folder casing when saving another product', async () => {
    await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/first',
      checkPreference: 'daily',
      alertMode: 'price_drop',
      folder: 'Running',
      parsed: { siteKey: 'noon', canonicalUrl: 'https://www.noon.com/first', title: 'First product', priceMinor: 10000, currency: 'AED', availability: 'in_stock' }
    });

    const id = await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/second',
      checkPreference: 'daily',
      alertMode: 'price_drop',
      folder: ' running ',
      parsed: { siteKey: 'noon', canonicalUrl: 'https://www.noon.com/second', title: 'Second product', priceMinor: 10000, currency: 'AED', availability: 'in_stock' }
    });

    expect(await getTrackedProduct(id)).toEqual(expect.objectContaining({ folder: 'Running' }));
  });

  it('updates folders, activity, and archive state for selected products only', async () => {
    const first = await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/first', checkPreference: 'daily', alertMode: 'price_drop', folder: 'Running',
      parsed: { siteKey: 'noon', canonicalUrl: 'https://www.noon.com/first', title: 'First', priceMinor: 10000, currency: 'AED', availability: 'in_stock' }
    });
    const second = await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/second', checkPreference: 'daily', alertMode: 'price_drop',
      parsed: { siteKey: 'noon', canonicalUrl: 'https://www.noon.com/second', title: 'Second', priceMinor: 10000, currency: 'AED', availability: 'in_stock' }
    });

    await updateTrackedProducts([first, second], { folder: ' running ', isActive: false, isArchived: true });

    expect(await getTrackedProduct(first)).toEqual(expect.objectContaining({ folder: 'Running', isActive: false, isArchived: true }));
    expect(await getTrackedProduct(second)).toEqual(expect.objectContaining({ folder: 'Running', isActive: false, isArchived: true }));
  });

  it('deletes every selected product in one storage update', async () => {
    const ids = await Promise.all(['first', 'second', 'third'].map((name) => createTrackedProduct({
      sourceUrl: `https://www.noon.com/${name}`,
      checkPreference: 'daily',
      alertMode: 'price_drop',
      parsed: { siteKey: 'noon', canonicalUrl: `https://www.noon.com/${name}`, title: name, priceMinor: 10000, currency: 'AED', availability: 'in_stock' }
    })));

    await deleteTrackedProducts(ids);

    await expect(Promise.all(ids.map(getTrackedProduct))).resolves.toEqual([undefined, undefined, undefined]);
  });
});

describe('price change memory', () => {
  beforeEach(async () => {
    await initializeDatabase();
    await deleteAllLocalData();
  });

  afterEach(async () => {
    await deleteAllLocalData();
  });

  const parsed = (priceMinor: number) => ({
    siteKey: 'noon' as const,
    canonicalUrl: 'https://www.noon.com/price-memory',
    title: 'Price memory product',
    priceMinor,
    currency: 'AED',
    availability: 'in_stock' as const
  });

  it('keeps the last real price change after later unchanged checks', async () => {
    const id = await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/price-memory',
      checkPreference: 'daily',
      alertMode: 'price_drop',
      parsed: parsed(10000)
    });
    const initial = (await getTrackedProduct(id))!;

    const firstCheck = await recordSuccessfulCheck(initial, parsed(9000), 'manual_single');
    expect(firstCheck?.status).toBe('price_changed');
    let updated = (await getTrackedProduct(id))!;
    expect(updated.lastPriceChangeMinor).toBe(10000);
    expect(updated.lastPriceChangeAt).toBeDefined();

    await recordSuccessfulCheck(updated, parsed(9000), 'manual_single');
    updated = (await getTrackedProduct(id))!;
    expect(updated.lastPriceChangeMinor).toBe(10000);
    expect(updated.lastPriceChangeAt).toBeDefined();
    expect(updated.lastErrorCode).toBe('ok');

    await recordSuccessfulCheck(updated, parsed(9500), 'manual_single');
    updated = (await getTrackedProduct(id))!;
    expect(updated.lastPriceChangeMinor).toBe(9000);
  });

  it('derives the most recent change from stored snapshots', () => {
    const snapshots: PriceSnapshot[] = [
      { id: 1, trackedProductId: 1, priceMinor: 10000, currency: 'AED', availability: 'in_stock', status: 'ok', source: 'manual_single', checkedAt: '2026-10-31T00:00:00.000Z' },
      { id: 2, trackedProductId: 1, priceMinor: 9000, currency: 'AED', availability: 'in_stock', status: 'price_changed', source: 'manual_single', checkedAt: '2026-11-01T00:00:00.000Z' },
      { id: 3, trackedProductId: 1, priceMinor: 9000, currency: 'AED', availability: 'in_stock', status: 'ok', source: 'manual_single', checkedAt: '2026-11-02T00:00:00.000Z' },
      { id: 4, trackedProductId: 1, priceMinor: 9500, currency: 'AED', availability: 'in_stock', status: 'price_changed', source: 'manual_single', checkedAt: '2026-11-03T00:00:00.000Z' }
    ];

    expect(deriveLastPriceChange(snapshots)).toEqual({
      previousPriceMinor: 9000,
      at: '2026-11-03T00:00:00.000Z'
    });
    expect(deriveLastPriceChange(snapshots.slice(0, 2))).toEqual({
      previousPriceMinor: 10000,
      at: '2026-11-01T00:00:00.000Z'
    });
    expect(deriveLastPriceChange([snapshots[0]])).toBeUndefined();
  });
});

describe('tracked product deletion recovery', () => {
  beforeEach(async () => {
    await initializeDatabase();
    await deleteAllLocalData();
  });

  afterEach(async () => {
    await deleteAllLocalData();
  });

  const parsedProduct = (name: string, priceMinor: number): ParsedProduct => ({
    siteKey: 'noon',
    canonicalUrl: `https://www.noon.com/${name}`,
    title: name,
    priceMinor,
    currency: 'AED',
    availability: 'in_stock'
  });

  async function trackProduct(
    name: string,
    priceMinor = 10000,
    draft: Partial<ProductDraft> = {}
  ): Promise<TrackedProduct> {
    const parsed = parsedProduct(name, priceMinor);
    const id = await createTrackedProduct({
      sourceUrl: parsed.canonicalUrl,
      parsed,
      checkPreference: 'daily',
      alertMode: 'price_drop',
      ...draft
    });
    return (await getTrackedProduct(id))!;
  }

  function alternativesInput(productId: number): TrackedAlternativesSnapshotInput {
    const now = new Date().toISOString();
    return {
      query: `query-${productId}`,
      title: `title-${productId}`,
      brand: 'Example',
      candidates: [],
      coverage: { totalStores: 1, checkedStores: 1, unavailableStores: [] },
      observedAt: now,
      savedAt: now
    };
  }

  it('recovers the product and every snapshot beyond the 60-row window, removing product, snapshots, and alternatives but keeping Activity', async () => {
    const other = await trackProduct('recover-other', 15000);
    const target = await trackProduct('recover-target', 10000);
    for (let index = 1; index <= 65; index += 1) {
      await recordSuccessfulCheck(target, parsedProduct('recover-target', 10000 + index), 'background');
    }
    await saveTrackedAlternativesSnapshot(target.id, alternativesInput(target.id));
    await saveTrackedAlternativesSnapshot(other.id, alternativesInput(other.id));

    const targetBefore = (await getTrackedProduct(target.id))!;
    const allTargetSnapshots = await listSnapshots(target.id, 1000);
    const otherSnapshots = await listSnapshots(other.id, 1000);
    const activityBefore = await listActivityEvents(200);
    expect(allTargetSnapshots).toHaveLength(66);
    expect(await listSnapshots(target.id)).toHaveLength(60);
    expect(activityBefore.filter((event) => event.trackedProductId === target.id)).toHaveLength(66);

    const deleted = (await deleteTrackedProductWithRecovery(target.id))!;

    expect(deleted).toBeDefined();
    expect(deleted.product).toEqual(targetBefore);
    expect(deleted.snapshots).toHaveLength(66);
    expect(new Set(deleted.snapshots.map((snapshot) => snapshot.id)).size).toBe(66);
    expect(deleted.snapshots.every((snapshot) => snapshot.trackedProductId === target.id)).toBe(true);
    expect([...deleted.snapshots].sort((left, right) => left.id - right.id))
      .toEqual([...allTargetSnapshots].sort((left, right) => left.id - right.id));
    expect(await getTrackedProduct(target.id)).toBeUndefined();
    expect(await listSnapshots(target.id, 1000)).toEqual([]);
    expect(await getTrackedProduct(other.id)).toEqual(other);
    expect(await listSnapshots(other.id, 1000)).toEqual(otherSnapshots);
    await expect(getTrackedAlternativesSnapshot(target.id)).resolves.toBeUndefined();
    await expect(getTrackedAlternativesSnapshot(other.id)).resolves.toBeDefined();
    expect(await listActivityEvents(200)).toEqual(activityBefore);
  });

  it('returns undefined when the product is missing and leaves existing data untouched', async () => {
    const existing = await trackProduct('missing-id-existing', 10000);
    await saveTrackedAlternativesSnapshot(existing.id, alternativesInput(existing.id));
    const snapshotsBefore = await listSnapshots(existing.id, 1000);
    const activityBefore = await listActivityEvents(200);

    await expect(deleteTrackedProductWithRecovery(999)).resolves.toBeUndefined();

    expect(await getTrackedProduct(existing.id)).toEqual(existing);
    expect(await listSnapshots(existing.id, 1000)).toEqual(snapshotsBefore);
    expect(await listActivityEvents(200)).toEqual(activityBefore);
    await expect(getTrackedAlternativesSnapshot(existing.id)).resolves.toBeDefined();
  });

  it('restores the exact product and every snapshot, is idempotent, and keeps alternatives cleared', async () => {
    const other = await trackProduct('roundtrip-other', 15000);
    const target = await trackProduct('roundtrip-target', 10000, {
      folder: ' Running ',
      targetPriceMinor: 7500,
      minimumPriceDropMinor: 2500,
      restockAlertEnabled: false,
      brand: 'Example',
      category: 'footwear'
    });
    await recordSuccessfulCheck(target, parsedProduct('roundtrip-target', 9000), 'manual_single');
    await recordSuccessfulCheck(target, parsedProduct('roundtrip-target', 9500), 'background');
    await saveTrackedAlternativesSnapshot(target.id, alternativesInput(target.id));
    await saveTrackedAlternativesSnapshot(other.id, alternativesInput(other.id));

    const before = await getProductWithSnapshots(target.id);
    const targetBefore = (await getTrackedProduct(target.id))!;
    expect(before?.snapshots).toHaveLength(3);
    const deleted = (await deleteTrackedProductWithRecovery(target.id))!;
    const activityAfterDelete = await listActivityEvents(200);
    await expect(getTrackedAlternativesSnapshot(target.id)).resolves.toBeUndefined();

    await expect(restoreDeletedTrackedProduct(deleted)).resolves.toBe(true);

    const after = await getProductWithSnapshots(target.id);
    expect(after).toEqual(before);
    expect(after?.product.id).toBe(target.id);
    expect(after?.product.createdAt).toBe(targetBefore.createdAt);
    expect(await getTrackedProduct(target.id)).toEqual(targetBefore);
    expect(await listSnapshots(target.id, 1000)).toEqual(deleted.snapshots);
    expect(await listTrackedProducts()).toHaveLength(2);
    expect(await getTrackedProduct(other.id)).toEqual(other);
    expect(await listSnapshots(other.id, 1000)).toHaveLength(1);
    expect(await listActivityEvents(200)).toEqual(activityAfterDelete);
    await expect(getTrackedAlternativesSnapshot(target.id)).resolves.toBeUndefined();
    await expect(getTrackedAlternativesSnapshot(other.id)).resolves.toBeDefined();

    await expect(restoreDeletedTrackedProduct(deleted)).resolves.toBe(false);

    expect(await getProductWithSnapshots(target.id)).toEqual(after);
    expect(await listTrackedProducts()).toHaveLength(2);
    expect(await listSnapshots(target.id, 1000)).toHaveLength(3);
    expect(new Set((await listSnapshots(target.id, 1000)).map((snapshot) => snapshot.id)).size).toBe(3);
    expect(await listActivityEvents(200)).toEqual(activityAfterDelete);
    await expect(getTrackedAlternativesSnapshot(target.id)).resolves.toBeUndefined();

    const nextId = await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/roundtrip-next',
      checkPreference: 'daily',
      alertMode: 'price_drop',
      parsed: parsedProduct('roundtrip-next', 8000)
    });
    expect(nextId).toBe(target.id + 1);
    const nextSnapshots = await listSnapshots(nextId, 1000);
    expect(nextSnapshots).toHaveLength(1);
    expect(nextSnapshots[0].id).toBe(Math.max(...deleted.snapshots.map((snapshot) => snapshot.id)) + 1);
    expect(deleted.snapshots.some((snapshot) => snapshot.id === nextSnapshots[0].id)).toBe(false);
    expect(await listSnapshots(target.id, 1000)).toHaveLength(3);
  });

  it('keeps next product and snapshot IDs above restored IDs after local data was reset', async () => {
    await trackProduct('reset-other', 15000);
    const target = await trackProduct('reset-target', 10000);
    await recordSuccessfulCheck(target, parsedProduct('reset-target', 9000), 'manual_single');
    await recordSuccessfulCheck(target, parsedProduct('reset-target', 8000), 'manual_single');
    const targetBefore = (await getTrackedProduct(target.id))!;
    const deleted = (await deleteTrackedProductWithRecovery(target.id))!;
    expect(deleted.snapshots).toHaveLength(3);

    await deleteAllLocalData();
    await expect(restoreDeletedTrackedProduct(deleted)).resolves.toBe(true);

    expect(await getTrackedProduct(target.id)).toEqual(targetBefore);
    expect(await listSnapshots(target.id, 1000)).toHaveLength(3);
    expect(await listActivityEvents(200)).toEqual([]);

    const nextId = await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/reset-next',
      checkPreference: 'daily',
      alertMode: 'price_drop',
      parsed: parsedProduct('reset-next', 7000)
    });
    expect(nextId).toBe(target.id + 1);
    const nextSnapshots = await listSnapshots(nextId, 1000);
    expect(nextSnapshots).toHaveLength(1);
    expect(nextSnapshots[0].id).toBe(Math.max(...deleted.snapshots.map((snapshot) => snapshot.id)) + 1);
    expect(nextSnapshots[0].trackedProductId).toBe(nextId);
    expect(await listSnapshots(target.id, 1000)).toHaveLength(3);
    expect(await getTrackedProduct(target.id)).toEqual(targetBefore);
  });

  it('skips snapshot IDs already present in the store instead of attaching them to the restored product', async () => {
    await trackProduct('skip-first', 15000);
    const target = await trackProduct('skip-target', 10000);
    await recordSuccessfulCheck(target, parsedProduct('skip-target', 9000), 'manual_single');
    await recordSuccessfulCheck(target, parsedProduct('skip-target', 8000), 'manual_single');
    expect(target.id).toBe(2);
    const deleted = (await deleteTrackedProductWithRecovery(target.id))!;
    expect(deleted.snapshots.map((snapshot) => snapshot.id).sort((left, right) => left - right)).toEqual([2, 3, 4]);

    await deleteAllLocalData();
    const occupant = await trackProduct('skip-occupant', 15000);
    await recordSuccessfulCheck(occupant, parsedProduct('skip-occupant', 14000), 'manual_single');
    expect(occupant.id).toBe(1);
    const occupantProductBefore = (await getTrackedProduct(occupant.id))!;
    const occupantSnapshotsBefore = await listSnapshots(occupant.id, 1000);
    expect(occupantSnapshotsBefore.map((snapshot) => snapshot.id).sort((left, right) => left - right)).toEqual([1, 2]);
    const activityBefore = await listActivityEvents(200);

    await expect(restoreDeletedTrackedProduct(deleted)).resolves.toBe(true);

    expect(await getTrackedProduct(target.id)).toEqual(deleted.product);
    expect(await getTrackedProduct(occupant.id)).toEqual(occupantProductBefore);
    expect(await listSnapshots(occupant.id, 1000)).toEqual(occupantSnapshotsBefore);
    const restoredSnapshots = await listSnapshots(target.id, 1000);
    expect(restoredSnapshots.map((snapshot) => snapshot.id).sort((left, right) => left - right)).toEqual([3, 4]);
    expect(restoredSnapshots.every((snapshot) => snapshot.trackedProductId === target.id)).toBe(true);
    expect(await listActivityEvents(200)).toEqual(activityBefore);

    const nextId = await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/skip-next',
      checkPreference: 'daily',
      alertMode: 'price_drop',
      parsed: parsedProduct('skip-next', 7000)
    });
    expect(nextId).toBe(target.id + 1);
    const nextSnapshots = await listSnapshots(nextId, 1000);
    expect(nextSnapshots).toHaveLength(1);
    expect(nextSnapshots[0].id).toBe(5);
    const allSnapshotIds = [...occupantSnapshotsBefore, ...restoredSnapshots, ...nextSnapshots]
      .map((snapshot) => snapshot.id);
    expect(new Set(allSnapshotIds).size).toBe(allSnapshotIds.length);
  });

  it('restores each snapshot once when a recovery record repeats a snapshot ID', async () => {
    const target = await trackProduct('duplicate-target', 10000);
    await recordSuccessfulCheck(target, parsedProduct('duplicate-target', 9000), 'manual_single');
    const deleted = (await deleteTrackedProductWithRecovery(target.id))!;
    expect(deleted.snapshots).toHaveLength(2);
    const repeated: DeletedTrackedProduct = {
      product: deleted.product,
      snapshots: [deleted.snapshots[0], deleted.snapshots[0], ...deleted.snapshots]
    };

    await expect(restoreDeletedTrackedProduct(repeated)).resolves.toBe(true);

    const restoredSnapshots = await listSnapshots(target.id, 1000);
    expect(restoredSnapshots).toHaveLength(2);
    expect(new Set(restoredSnapshots.map((snapshot) => snapshot.id)).size).toBe(2);
    expect(restoredSnapshots.map((snapshot) => snapshot.id).sort((left, right) => left - right))
      .toEqual(deleted.snapshots.map((snapshot) => snapshot.id).sort((left, right) => left - right));

    const nextId = await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/duplicate-next',
      checkPreference: 'daily',
      alertMode: 'price_drop',
      parsed: parsedProduct('duplicate-next', 8000)
    });
    expect(nextId).toBe(target.id + 1);
    const nextSnapshots = await listSnapshots(nextId, 1000);
    expect(nextSnapshots).toHaveLength(1);
    expect(nextSnapshots[0].id).toBe(Math.max(...deleted.snapshots.map((snapshot) => snapshot.id)) + 1);
  });

  it('refuses to restore over a product that already uses the recovered ID', async () => {
    await trackProduct('refuse-other', 15000);
    const target = await trackProduct('refuse-target', 10000);
    await recordSuccessfulCheck(target, parsedProduct('refuse-target', 9000), 'manual_single');
    const deleted = (await deleteTrackedProductWithRecovery(target.id))!;
    expect(deleted.product.id).toBe(2);

    await deleteAllLocalData();
    const firstReplacement = await trackProduct('replacement-first', 20000);
    const replacement = await trackProduct('replacement-second', 18000, { folder: 'Replacement' });
    await recordSuccessfulCheck(replacement, parsedProduct('replacement-second', 17000), 'manual_single');
    expect(replacement.id).toBe(deleted.product.id);
    const replacementBefore = (await getProductWithSnapshots(replacement.id))!;
    const replacementSnapshotsBefore = await listSnapshots(replacement.id, 1000);
    const firstReplacementBefore = (await getTrackedProduct(firstReplacement.id))!;
    const activityBefore = await listActivityEvents(200);

    await expect(restoreDeletedTrackedProduct(deleted)).resolves.toBe(false);

    expect(replacementBefore.product.title).toBe('replacement-second');
    expect(replacementBefore.snapshots).toHaveLength(2);
    expect(await getProductWithSnapshots(replacement.id)).toEqual(replacementBefore);
    expect(await listSnapshots(replacement.id, 1000)).toEqual(replacementSnapshotsBefore);
    expect(await getTrackedProduct(firstReplacement.id)).toEqual(firstReplacementBefore);
    expect(await listTrackedProducts()).toHaveLength(2);
    expect(await listActivityEvents(200)).toEqual(activityBefore);

    const nextId = await createTrackedProduct({
      sourceUrl: 'https://www.noon.com/refuse-next',
      checkPreference: 'daily',
      alertMode: 'price_drop',
      parsed: parsedProduct('refuse-next', 7000)
    });
    expect(nextId).toBe(3);
    const nextSnapshots = await listSnapshots(nextId, 1000);
    expect(nextSnapshots).toHaveLength(1);
    expect(nextSnapshots[0].id).toBe(4);
  });

  it('leaves product, snapshots, alternatives, and Activity intact when the delete write fails', async () => {
    const target = await trackProduct('failed-delete', 10000);
    await recordSuccessfulCheck(target, parsedProduct('failed-delete', 9000), 'manual_single');
    await saveTrackedAlternativesSnapshot(target.id, alternativesInput(target.id));
    const targetBefore = (await getTrackedProduct(target.id))!;
    const snapshotsBefore = await listSnapshots(target.id, 1000);
    const activityBefore = await listActivityEvents(200);

    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('Storage unavailable'));
    await expect(deleteTrackedProductWithRecovery(target.id)).rejects.toThrow('Storage unavailable');

    expect(await getTrackedProduct(target.id)).toEqual(targetBefore);
    expect(await listSnapshots(target.id, 1000)).toEqual(snapshotsBefore);
    expect(await listActivityEvents(200)).toEqual(activityBefore);
    await expect(getTrackedAlternativesSnapshot(target.id)).resolves.toBeDefined();

    const retried = (await deleteTrackedProductWithRecovery(target.id))!;
    expect(retried.product).toEqual(targetBefore);
    expect(retried.snapshots).toHaveLength(2);
    expect(await getTrackedProduct(target.id)).toBeUndefined();
    await expect(getTrackedAlternativesSnapshot(target.id)).resolves.toBeUndefined();
  });
});
