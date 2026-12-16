import type { SiteKey, SnapshotSource } from './types';

export const MAX_WATCHED_ACTIVITY_EVENTS = 100;

/**
 * One "new products found" event for a watched list. Kept separate from
 * price-change activity so a list update never looks like a tracked-product
 * price movement.
 */
export type WatchedListActivityEvent = {
  id: number;
  watchedLinkId: string;
  listLabel: string;
  siteKey: SiteKey;
  newProductCount: number;
  firstNewProductTitle: string;
  firstNewProductImageUrl?: string;
  firstNewProductPriceMinor?: number;
  firstNewProductCurrency?: string;
  source: SnapshotSource;
  checkedAt: string;
};
