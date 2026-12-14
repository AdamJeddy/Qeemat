import { useEffect, useMemo, useRef, useState } from 'react';

import { getDiscoveryHistories } from '../data/discoveryHistory';
import { getDiscoverySeenBaselines, recordDiscoverySeen } from '../data/discoverySeen';
import { subscribeDiscoveryDataCleared } from '../data/discoveryDataEvents';
import { classifyDiscoveryChange, discoveryListingKey } from '../domain/discoveryChanges';
import type { DiscoveryChange, DiscoveryObservation, DiscoverySeenBaseline } from '../domain/discoveryChanges';
import { discoveryGroupDisplayProduct } from '../domain/discoveryFeed';
import type { DiscoveryProduct, DiscoveryProductGroup } from '../domain/types';

export type DiscoverySeenView = {
  /** Since-last-seen change for each listing currently presented, keyed by listing identity. */
  changes: Record<string, DiscoveryChange>;
  /** Recent local observations for listings shown in the compare sheet, keyed by listing identity. */
  histories: Record<string, DiscoveryObservation[]>;
};

type CachedChange = {
  observation: string;
  change: DiscoveryChange;
};

/** Identity of the observed values; a new observation or price invalidates a cached change. */
function observationKey(product: DiscoveryProduct): string {
  return [
    product.observedAt,
    product.priceMinor ?? '',
    product.currency,
    product.priceBasis ?? '',
    product.hasPriceRange === true ? '1' : '0',
    product.availability
  ].join('|');
}

function listingSignature(products: DiscoveryProduct[]): string {
  return products
    .map((product) => `${discoveryListingKey(product)}=${observationKey(product)}`)
    .sort()
    .join(';');
}

function deduplicateListings(products: DiscoveryProduct[]): DiscoveryProduct[] {
  const seen = new Set<string>();
  const unique: DiscoveryProduct[] = [];
  for (const product of products) {
    const key = discoveryListingKey(product);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(product);
    }
  }
  return unique;
}

/**
 * Compare the listings Explore actually presents with the state the shopper
 * last saw, and advance the stored baseline as those rows are shown.
 *
 * Rows only ever receive listings from published feed/search state, so data
 * from cancelled or superseded requests never reaches this hook. The async
 * work is also cancelled on cleanup and the store re-checks that guard before
 * committing, so a row that was replaced or hidden before its write completes
 * is not recorded as seen. Clearing discovery data resets the in-memory
 * baseline cache and recorded map so a mounted Explore view cannot keep stale
 * directions or skip re-recording after "Delete all local data".
 */
export function useDiscoverySeen({
  active,
  groups,
  compareOffers = []
}: {
  active: boolean;
  groups: DiscoveryProductGroup[];
  compareOffers?: DiscoveryProduct[];
}): DiscoverySeenView {
  const [changes, setChanges] = useState<Record<string, DiscoveryChange>>({});
  const [histories, setHistories] = useState<Record<string, DiscoveryObservation[]>>({});
  const [dataResetVersion, setDataResetVersion] = useState(0);
  const cache = useRef(new Map<string, CachedChange>());
  // Listing identity + observation key already recorded (or skipped as stale) in this view.
  const recorded = useRef(new Map<string, string>());

  useEffect(() => subscribeDiscoveryDataCleared(() => {
    cache.current.clear();
    recorded.current.clear();
    setHistories({});
    setChanges({});
    setDataResetVersion((version) => version + 1);
  }), []);

  const rowProducts = useMemo(
    () => groups.map(discoveryGroupDisplayProduct).filter((product): product is DiscoveryProduct => Boolean(product)),
    [groups]
  );
  const listings = useMemo(() => deduplicateListings([...rowProducts, ...compareOffers]), [rowProducts, compareOffers]);
  const signature = useMemo(() => listingSignature(listings), [listings]);
  const compareSignature = useMemo(() => listingSignature(deduplicateListings(compareOffers)), [compareOffers]);
  const listingsRef = useRef(listings);
  listingsRef.current = listings;
  const compareProductsRef = useRef(compareOffers);
  compareProductsRef.current = compareOffers;

  useEffect(() => {
    let cancelled = false;
    const currentListings = listingsRef.current;
    const compareProducts = compareProductsRef.current;
    const observationKeys = new Map(currentListings.map((product) => [discoveryListingKey(product), observationKey(product)]));
    const missingBaselines = currentListings.filter((product) => {
      const key = discoveryListingKey(product);
      return cache.current.get(key)?.observation !== observationKeys.get(key);
    });
    const ready = cache.current;

    const run = async () => {
      if (!currentListings.length && !compareProducts.length) {
        if (!cancelled) {
          setChanges({});
        }
        return;
      }
      const [baselines, loadedHistories] = await Promise.all([
        missingBaselines.length
          ? getDiscoverySeenBaselines(missingBaselines)
          : Promise.resolve<Record<string, DiscoverySeenBaseline>>({}),
        compareProducts.length
          ? getDiscoveryHistories(compareProducts)
          : Promise.resolve<Record<string, DiscoveryObservation[]> | undefined>(undefined)
      ]);
      if (cancelled) {
        return;
      }

      const nextChanges: Record<string, DiscoveryChange> = {};
      for (const product of currentListings) {
        const key = discoveryListingKey(product);
        const observation = observationKeys.get(key) ?? observationKey(product);
        const cached = ready.get(key);
        let change: DiscoveryChange;
        if (cached && cached.observation === observation) {
          change = cached.change;
        } else {
          change = classifyDiscoveryChange(product, baselines[key]);
          ready.set(key, { observation, change });
        }
        nextChanges[key] = change;
      }
      setChanges(nextChanges);
      if (loadedHistories) {
        setHistories((previous) => ({ ...previous, ...loadedHistories }));
      }

      // Rows on a hidden tab are not "seen"; wait until Explore is active.
      if (!active) {
        return;
      }
      const toRecord = currentListings.filter((product) => {
        const key = discoveryListingKey(product);
        return recorded.current.get(key) !== observationKeys.get(key);
      });
      if (!toRecord.length) {
        return;
      }
      try {
        await recordDiscoverySeen(toRecord, { isCurrent: () => !cancelled });
      } catch {
        // Last-seen persistence is best-effort; the change stays visible for this view.
        return;
      }
      if (cancelled) {
        return;
      }
      for (const product of toRecord) {
        recorded.current.set(discoveryListingKey(product), observationKeys.get(discoveryListingKey(product)) ?? observationKey(product));
      }
    };

    run().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [active, signature, compareSignature, dataResetVersion]);

  return { changes, histories };
}
