import { activityForCheck } from '../checkActivity';
import { ParsedProduct, TrackedProduct } from '../types';

const previous: TrackedProduct = {
  id: 7,
  url: 'https://www.noon.com/example',
  canonicalUrl: 'https://www.noon.com/example',
  siteKey: 'noon',
  title: 'Example product',
  currency: 'AED',
  currentPriceMinor: 10000,
  alertMode: 'price_drop',
  checkPreference: 'daily',
  isActive: true,
  lastAvailability: 'in_stock',
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z'
};
const observation: ParsedProduct = {
  siteKey: previous.siteKey,
  canonicalUrl: previous.canonicalUrl,
  title: previous.title,
  currency: 'AED',
  availability: 'in_stock',
  priceMinor: 9000
};
const checkedAt = '2026-12-05T09:00:00.000Z';

describe('activityForCheck', () => {
  it('does not repeat out-of-stock activity when availability has not changed', () => {
    const oos = { ...observation, priceMinor: undefined, availability: 'out_of_stock' as const };

    expect(activityForCheck({ ...previous, lastAvailability: 'out_of_stock' }, oos, 10000, 'background', checkedAt))
      .toBeUndefined();
  });

  it('records a price drop without claiming a restock when availability is unknown', () => {
    const event = activityForCheck(
      { ...previous, lastAvailability: 'out_of_stock' },
      { ...observation, availability: 'unknown' },
      9000,
      'background',
      checkedAt
    );

    expect(event).toEqual(expect.objectContaining({ previousPriceMinor: 10000, newPriceMinor: 9000, priceDirection: 'down' }));
    expect(event?.availability).toBeUndefined();
  });

  it('records entering out of stock with the last known price and the check source', () => {
    const event = activityForCheck(previous, { ...observation, priceMinor: undefined, availability: 'out_of_stock' }, 10000, 'background', checkedAt);

    expect(event).toEqual(expect.objectContaining({
      trackedProductId: previous.id,
      newPriceMinor: 10000,
      availability: 'out_of_stock',
      priceDirection: 'first',
      source: 'background',
      checkedAt
    }));
  });

  it('records a restock even when its price is unchanged', () => {
    const event = activityForCheck({ ...previous, lastAvailability: 'out_of_stock' }, { ...observation, priceMinor: 10000 }, 10000, 'manual_single', checkedAt);

    expect(event).toEqual(expect.objectContaining({ availability: 'in_stock', newPriceMinor: 10000, priceDirection: 'first' }));
  });

  it('omits activity for an unchanged price with no stock transition', () => {
    expect(activityForCheck(previous, { ...observation, priceMinor: 10000 }, 10000, 'background', checkedAt)).toBeUndefined();
  });

  it('records the first known price and retains its pricing basis', () => {
    const event = activityForCheck(
      { ...previous, currentPriceMinor: undefined, priceBasis: 'kg' },
      observation,
      9000,
      'manual_batch',
      checkedAt
    );

    expect(event).toEqual(expect.objectContaining({ newPriceMinor: 9000, priceDirection: 'first', priceBasis: 'kg', source: 'manual_batch' }));
  });
});
