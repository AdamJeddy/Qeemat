import { checkDueProducts, checkProductNow, orderBackgroundCheckCandidates } from '../checker';
import { fetchAndParseProduct } from '../parser';
import { TrackedProduct } from '../types';
import { listTrackedProducts, recordFailedCheck, recordSuccessfulCheck } from '../../data/database';
import { maybeNotifyForCheck } from '../notifications';

jest.mock('../parser', () => ({
  fetchAndParseProduct: jest.fn()
}));

jest.mock('../../data/database', () => ({
  getTrackedProduct: jest.fn(),
  listTrackedProducts: jest.fn(),
  recordFailedCheck: jest.fn(),
  recordSuccessfulCheck: jest.fn()
}));

jest.mock('../notifications', () => ({
  maybeNotifyForCheck: jest.fn()
}));

const outOfStockProduct: TrackedProduct = {
  id: 1,
  url: 'https://www.noon.com/uae-en/example/p/',
  canonicalUrl: 'https://www.noon.com/uae-en/example/p/',
  siteKey: 'noon',
  title: 'Example product',
  currency: 'AED',
  currentPriceMinor: 10000,
  alertMode: 'price_drop',
  checkPreference: 'daily',
  isActive: true,
  lastAvailability: 'out_of_stock',
  createdAt: '2026-07-22T00:00:00.000Z',
  updatedAt: '2026-07-22T00:00:00.000Z'
};

describe('checkProductNow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (maybeNotifyForCheck as jest.Mock).mockResolvedValue(undefined);
  });

  it('preserves history and suppresses alerts when the pack size changes', async () => {
    (fetchAndParseProduct as jest.Mock).mockResolvedValue({ ok: true, product: { title: 'Rice 500g', priceMinor: 500, currency: 'AED', availability: 'in_stock' } });
    await checkProductNow({ ...outOfStockProduct, title: 'Rice 1kg', priceBasis: 'pack:1x1000g' }, 'manual_single');
    expect(recordSuccessfulCheck).not.toHaveBeenCalled();
    expect(maybeNotifyForCheck).not.toHaveBeenCalled();
    expect(recordFailedCheck).toHaveBeenCalledWith(expect.anything(), 'unsupported_page', 'manual_single', expect.stringContaining('pack size or pricing unit'));
  });
  it('keeps The Deal exact-variant checks working when the endpoint uses an internal catalogue title', async () => {
    const product: TrackedProduct = { ...outOfStockProduct, siteKey: 'the_deal', title: 'Body lotion 100ml', variant: { id: 'v1', label: '100ml', attributes: [{ name: 'Size', value: '100ml' }] } };
    (fetchAndParseProduct as jest.Mock).mockResolvedValue({ ok: true, product: { title: 'Internal catalogue title', priceMinor: 9000, currency: 'AED', availability: 'in_stock' } });
    (recordSuccessfulCheck as jest.Mock).mockResolvedValue({ status: 'price_changed', previousPriceMinor: 10000, newPriceMinor: 9000, previousProduct: product });
    await checkProductNow(product, 'manual_single');
    expect(recordFailedCheck).not.toHaveBeenCalled();
    expect(recordSuccessfulCheck).toHaveBeenCalledWith(product, expect.objectContaining({ title: 'Body lotion 100ml' }), 'manual_single');
  });
  it('retains a verified grocery basis for subsequent snapshots and notifications', async () => {
    const product = { ...outOfStockProduct, title: 'Milk 1L', currentPriceMinor: 600, priceBasis: 'pack:1x1000ml' as const };
    (fetchAndParseProduct as jest.Mock).mockResolvedValue({ ok: true, product: { title: 'Milk 1000ml', priceMinor: 500, currency: 'AED', availability: 'in_stock' } });
    (recordSuccessfulCheck as jest.Mock).mockResolvedValue({ status: 'price_changed', previousPriceMinor: 600, newPriceMinor: 500, previousProduct: product });
    await checkProductNow(product, 'manual_single');
    expect(recordSuccessfulCheck).toHaveBeenCalledWith(product, expect.objectContaining({ priceBasis: product.priceBasis }), 'manual_single');
    expect(maybeNotifyForCheck).toHaveBeenCalledWith(product, expect.objectContaining({ priceBasis: product.priceBasis }), 600, 500, 'out_of_stock');
  });

  it('rechecks a product already confirmed out of stock so it can detect a restock', async () => {
    (fetchAndParseProduct as jest.Mock).mockResolvedValue({
      ok: true,
      product: {
        siteKey: 'noon',
        canonicalUrl: outOfStockProduct.canonicalUrl,
        title: outOfStockProduct.title,
        priceMinor: 9000,
        currency: 'AED',
        availability: 'in_stock'
      }
    });
    (recordSuccessfulCheck as jest.Mock).mockResolvedValue({
      status: 'price_changed',
      previousPriceMinor: 10000,
      newPriceMinor: 9000,
      previousProduct: outOfStockProduct
    });

    await checkProductNow(outOfStockProduct, 'manual_single');

    expect(fetchAndParseProduct).toHaveBeenCalledWith(outOfStockProduct.canonicalUrl, undefined);
  });

  it('uses the latest committed product settings and availability when evaluating notifications', async () => {
    const captured = { ...outOfStockProduct, lastAvailability: 'in_stock' as const };
    const committed = { ...outOfStockProduct, currentPriceMinor: 8000, alertMode: 'target_price' as const, targetPriceMinor: 7000 };
    (fetchAndParseProduct as jest.Mock).mockResolvedValue({
      ok: true,
      product: {
        siteKey: 'noon',
        canonicalUrl: outOfStockProduct.canonicalUrl,
        title: outOfStockProduct.title,
        priceMinor: 9000,
        currency: 'AED',
        availability: 'unknown'
      }
    });
    (recordSuccessfulCheck as jest.Mock).mockResolvedValue({
      status: 'price_changed',
      previousPriceMinor: 8000,
      newPriceMinor: 9000,
      previousProduct: committed
    });

    await checkProductNow(captured, 'manual_single');

    expect(maybeNotifyForCheck).toHaveBeenCalledWith(
      committed,
      expect.objectContaining({ priceMinor: 9000, availability: 'unknown' }),
      8000,
      9000,
      'out_of_stock'
    );
  });

  it('checks the exact saved variant instead of the page-level product', async () => {
    const variantProduct: TrackedProduct = {
      ...outOfStockProduct,
      lastAvailability: 'in_stock',
      variant: {
        id: 'SHOE-43',
        label: 'Size: EU 43',
        attributes: [{ name: 'Size', value: 'EU 43' }]
      }
    };
    (fetchAndParseProduct as jest.Mock).mockResolvedValue({
      ok: false,
      code: 'variant_not_found',
      message: 'The selected product option is no longer available on this page.'
    });

    await checkProductNow(variantProduct, 'manual_single');

    expect(fetchAndParseProduct).toHaveBeenCalledWith(variantProduct.canonicalUrl, variantProduct.variant);
  });

  it('preserves The Deal page title when an exact variation check returns a catalog name', async () => {
    const variantProduct: TrackedProduct = {
      ...outOfStockProduct,
      url: 'https://www.thedealoutlet.com/ae-en/serve-slide-1.0-fabric/0188147CMA0025.html',
      canonicalUrl: 'https://www.thedealoutlet.com/ae-en/serve-slide-1.0-fabric/0188147CMA0025.html',
      siteKey: 'the_deal',
      title: 'Serve Slide 1.0 Fabric',
      currentPriceMinor: 9200,
      lastAvailability: 'in_stock',
      variant: {
        id: '0188147CMA0025|color=blue|size=42sEU',
        label: 'Color: Blue · Size: 42 EU',
        attributes: [
          { name: 'Color', value: 'Blue' },
          { name: 'Size', value: '42 EU' }
        ],
        url: 'https://www.thedealoutlet.com/on/demandware.store/Sites-TheDealOutlet_AE-Site/en_AE/Product-Variation?dwvar_0188147CMA0025_color=blue&dwvar_0188147CMA0025_size=42sEU&pid=0188147CMA0025&quantity=1'
      }
    };
    (fetchAndParseProduct as jest.Mock).mockResolvedValue({
      ok: true,
      product: {
        siteKey: 'the_deal',
        canonicalUrl: variantProduct.canonicalUrl,
        title: 'SERVE SLIDE 10 124 2 CMA',
        priceMinor: 9200,
        currency: 'AED',
        availability: 'in_stock',
        selectedVariant: variantProduct.variant
      }
    });
    (recordSuccessfulCheck as jest.Mock).mockResolvedValue({
      status: 'ok',
      previousPriceMinor: 9200,
      newPriceMinor: 9200,
      previousProduct: variantProduct
    });

    await checkProductNow(variantProduct, 'manual_single');

    expect(recordSuccessfulCheck).toHaveBeenCalledWith(
      variantProduct,
      expect.objectContaining({ title: 'Serve Slide 1.0 Fabric' }),
      'manual_single'
    );
  });
});

describe('background batch selection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (maybeNotifyForCheck as jest.Mock).mockResolvedValue(undefined);
  });

  const candidate = (id: number, lastCheckedAt: string | undefined, updatedAt: string, createdAt = '2026-01-01T00:00:00.000Z'): TrackedProduct => ({
    ...outOfStockProduct,
    id,
    url: `https://www.noon.com/uae-en/example-${id}/p/`,
    canonicalUrl: `https://www.noon.com/uae-en/example-${id}/p/`,
    title: `Example ${id}`,
    lastAvailability: 'in_stock',
    lastCheckedAt,
    updatedAt,
    createdAt
  });

  it('orders candidates oldest-checked first, with never-checked trackers first', () => {
    const products = [
      candidate(1, '2026-12-15T10:00:00.000Z', '2026-12-16T11:00:00.000Z'),
      candidate(2, undefined, '2026-12-16T12:00:00.000Z'),
      candidate(3, '2026-12-10T10:00:00.000Z', '2026-12-10T10:00:00.000Z'),
      candidate(4, '2026-12-12T10:00:00.000Z', '2026-12-15T10:00:00.000Z')
    ];
    expect(orderBackgroundCheckCandidates(products).map((product) => product.id)).toEqual([2, 3, 4, 1]);
  });

  it('checks the least recently checked due tracker in a bounded background batch', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z').getTime();
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const recentDue = candidate(1, '2026-12-15T10:00:00.000Z', '2026-12-15T10:00:00.000Z');
    const olderDue = candidate(2, '2026-12-10T10:00:00.000Z', '2026-12-10T10:00:00.000Z');
    const notDue = candidate(3, '2026-12-16T10:00:00.000Z', '2026-12-16T11:00:00.000Z');
    (listTrackedProducts as jest.Mock).mockResolvedValue([notDue, recentDue, olderDue]);
    (fetchAndParseProduct as jest.Mock).mockResolvedValue({
      ok: true,
      product: {
        siteKey: 'noon',
        canonicalUrl: olderDue.canonicalUrl,
        title: olderDue.title,
        priceMinor: olderDue.currentPriceMinor,
        currency: 'AED',
        availability: 'in_stock'
      }
    });
    (recordSuccessfulCheck as jest.Mock).mockResolvedValue({
      status: 'ok',
      previousPriceMinor: olderDue.currentPriceMinor,
      newPriceMinor: olderDue.currentPriceMinor,
      previousProduct: olderDue
    });
    try {
      await checkDueProducts(1);
      expect(fetchAndParseProduct).toHaveBeenCalledTimes(1);
      expect(fetchAndParseProduct).toHaveBeenCalledWith(olderDue.canonicalUrl, olderDue.variant);
    } finally {
      nowSpy.mockRestore();
    }
  });
});
