import type { ActivityEvent, ParsedProduct, SnapshotSource, TrackedProduct } from './types';

/** Derive one event from the last committed tracker and this observation. */
export function activityForCheck(
  previous: TrackedProduct,
  parsed: ParsedProduct,
  newPriceMinor: number | undefined,
  source: SnapshotSource,
  checkedAt: string
): Omit<ActivityEvent, 'id'> | undefined {
  const availability = parsed.availability === 'out_of_stock' && previous.lastAvailability !== 'out_of_stock'
    ? 'out_of_stock'
    : previous.lastAvailability === 'out_of_stock' && parsed.availability === 'in_stock' ? 'in_stock' : undefined;
  if (parsed.availability === 'out_of_stock' && !availability) { return undefined; }
  const previousPriceMinor = previous.currentPriceMinor;
  if (!availability && (newPriceMinor === undefined || newPriceMinor === previousPriceMinor)) { return undefined; }
  const price = newPriceMinor ?? previousPriceMinor ?? 0;
  return {
    trackedProductId: previous.id,
    productTitle: previous.title,
    productImageUrl: previous.imageUrl,
    priceBasis: parsed.priceBasis ?? previous.priceBasis,
    previousPriceMinor,
    newPriceMinor: price,
    currency: parsed.currency ?? previous.currency,
    priceDirection: availability || previousPriceMinor === undefined ? 'first' : price < previousPriceMinor ? 'down' : 'up',
    ...(availability ? { availability } : {}),
    source,
    checkedAt
  };
}
