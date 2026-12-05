jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../parser', () => ({ fetchAndParseProduct: jest.fn() }));
jest.mock('../notifications', () => ({ maybeNotifyForCheck: jest.fn() }));

import { checkProductNow } from '../checker';
import { fetchAndParseProduct } from '../parser';
import { maybeNotifyForCheck } from '../notifications';
import { ParsedProduct, TrackedProduct } from '../types';
import {
  createTrackedProduct,
  deleteAllLocalData,
  deleteTrackedProduct,
  getTrackedProduct,
  initializeDatabase,
  listActivityEvents,
  listSnapshots
} from '../../data/database';

const fetchProduct = jest.mocked(fetchAndParseProduct);
const notify = jest.mocked(maybeNotifyForCheck);

function parsed(priceMinor: number): ParsedProduct {
  return {
    siteKey: 'noon',
    canonicalUrl: 'https://www.noon.com/concurrent-check',
    title: 'Concurrent check product',
    priceMinor,
    currency: 'AED',
    availability: 'in_stock'
  };
}

async function track(): Promise<TrackedProduct> {
  const product = parsed(10000);
  const id = await createTrackedProduct({ sourceUrl: product.canonicalUrl, parsed: product, checkPreference: 'daily', alertMode: 'price_drop' });
  return (await getTrackedProduct(id))!;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => { resolve = finish; });
  return { promise, resolve };
}

describe('coordinated product checks', () => {
  beforeEach(async () => {
    await initializeDatabase();
    await deleteAllLocalData();
    fetchProduct.mockReset();
    notify.mockReset();
    notify.mockResolvedValue(undefined);
  });

  it('shares an overlapping check of the same tracker across manual and background callers', async () => {
    const product = await track();
    const started = deferred<void>();
    const response = deferred<{ ok: true; product: ParsedProduct }>();
    fetchProduct.mockImplementation(() => { started.resolve(); return response.promise; });

    const manual = checkProductNow(product, 'manual_single');
    const background = checkProductNow(product, 'background');
    await started.promise;
    response.resolve({ ok: true, product: parsed(8000) });
    await Promise.all([manual, background]);

    expect(fetchProduct).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(await listSnapshots(product.id)).toHaveLength(2);
    expect(await listActivityEvents()).toHaveLength(2);
    expect((await getTrackedProduct(product.id))?.currentPriceMinor).toBe(8000);
  });

  it('settles without notification or an orphan snapshot when the tracker is deleted during the fetch', async () => {
    const product = await track();
    const started = deferred<void>();
    const response = deferred<{ ok: true; product: ParsedProduct }>();
    fetchProduct.mockImplementation(() => { started.resolve(); return response.promise; });

    const checking = checkProductNow(product, 'background');
    await started.promise;
    await deleteTrackedProduct(product.id);
    response.resolve({ ok: true, product: parsed(8000) });
    await checking;

    expect(notify).not.toHaveBeenCalled();
    expect(await getTrackedProduct(product.id)).toBeUndefined();
    expect(await listSnapshots(product.id)).toEqual([]);
  });

  it('preserves committed price-change activity when notification delivery rejects', async () => {
    const product = await track();
    fetchProduct.mockResolvedValue({ ok: true, product: parsed(8000) });
    notify.mockRejectedValueOnce(new Error('Notification service unavailable'));

    await checkProductNow(product, 'background').catch(() => undefined);

    expect((await getTrackedProduct(product.id))?.currentPriceMinor).toBe(8000);
    expect(await listSnapshots(product.id)).toHaveLength(2);
    expect(await listActivityEvents()).toContainEqual(expect.objectContaining({
      trackedProductId: product.id,
      previousPriceMinor: 10000,
      newPriceMinor: 8000,
      priceDirection: 'down',
      source: 'background'
    }));
  });
});
