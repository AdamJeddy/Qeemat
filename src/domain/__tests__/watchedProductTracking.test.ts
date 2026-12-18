import { findTrackedProductForWatchedProduct } from '../watchedProductTracking';
import type { TrackedProduct } from '../types';

function tracked(id: number, url: string, overrides: Partial<TrackedProduct> = {}): TrackedProduct {
  return {
    id,
    url,
    canonicalUrl: url,
    siteKey: 'brands_for_less',
    title: `Product ${id}`,
    currency: 'AED',
    currentPriceMinor: 10000,
    alertMode: 'price_drop',
    checkPreference: 'daily',
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
    ...overrides
  };
}

const base = 'https://www.brandsforless.com/en-ae/shoe/1234/p/';

it('matches a tracked product by exact cleaned URL, including http/https and trailing slash differences', () => {
  const item = tracked(1, `${base}?utm_source=test`);
  expect(findTrackedProductForWatchedProduct({ url: base }, 'brands_for_less', [item])).toBe(item);
  expect(findTrackedProductForWatchedProduct({ url: `${base.replace('https://', 'http://')}#frag` }, 'brands_for_less', [item])).toBe(item);
  expect(findTrackedProductForWatchedProduct({ url: base.replace(/\/$/, '') }, 'brands_for_less', [item])).toBe(item);
});

it('matches a tracked variant URL against the watched product base URL without matching another store', () => {
  const variant = tracked(2, base, {
    variant: { id: 'size-m', label: 'Size: M', attributes: [{ name: 'Size', value: 'M' }], url: `${base}?size=m` }
  });
  expect(findTrackedProductForWatchedProduct({ url: `${base}?size=l` }, 'brands_for_less', [variant])).toBe(variant);
  expect(findTrackedProductForWatchedProduct({ url: base }, 'noon', [variant])).toBeUndefined();
});

it('prefers an exact URL match over a newer base-URL variant match and returns the newest match otherwise', () => {
  const exact = tracked(3, base, { updatedAt: '2026-12-08T00:00:00.000Z' });
  const newerVariant = tracked(4, `${base}?size=m`, {
    updatedAt: '2026-12-12T00:00:00.000Z',
    variant: { id: 'size-m', label: 'Size: M', attributes: [{ name: 'Size', value: 'M' }], url: `${base}?size=m` }
  });
  expect(findTrackedProductForWatchedProduct({ url: base }, 'brands_for_less', [newerVariant, exact])).toBe(exact);

  const olderVariant = tracked(5, base, { updatedAt: '2026-12-09T00:00:00.000Z' });
  expect(findTrackedProductForWatchedProduct({ url: `${base}?size=l` }, 'brands_for_less', [newerVariant, olderVariant])).toBe(newerVariant);
});

it('returns undefined for unrelated, empty or unsupported URLs', () => {
  const item = tracked(6, base);
  expect(findTrackedProductForWatchedProduct({ url: 'https://www.brandsforless.com/en-ae/other/999/p/' }, 'brands_for_less', [item])).toBeUndefined();
  expect(findTrackedProductForWatchedProduct({ url: '' }, 'brands_for_less', [item])).toBeUndefined();
  expect(findTrackedProductForWatchedProduct({ url: base }, 'brands_for_less', [])).toBeUndefined();
});
