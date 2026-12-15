/**
 * Local discovery price changes "since you last saw it".
 *
 * Explore records listing observations whenever a retailer is fetched, including
 * background refreshes the shopper never saw. This module compares the current
 * observation with a separate per-listing last-seen baseline that is only
 * recorded when the listing is actually presented, using the same conservative
 * comparability rules as discovery history: single prices only, same currency,
 * same price basis, no price range and neither side out of stock (a defined
 * price with unknown availability is comparable, matching grouping/history).
 *
 * A missing baseline is `new`; an observation older than the baseline (or one
 * that cannot establish recency) is `stale`; and anything that cannot be
 * compared honestly is `not-comparable`. Only `down`, `up` and `unchanged`
 * carry a price delta.
 */

import { formatRelativeTime } from './dates';
import { formatPrice } from './price';
import type { PriceBasis } from './priceBasis';
import type { Availability, DiscoveryProduct } from './types';

export type DiscoveryObservation = Pick<
  DiscoveryProduct,
  'priceMinor' | 'currency' | 'priceBasis' | 'hasPriceRange' | 'availability' | 'observedAt'
>;

/** The observation plus the time the shopper was actually shown it. */
export type DiscoverySeenBaseline = DiscoveryObservation & {
  seenAt: string;
};

export type DiscoveryChangeStatus = 'new' | 'down' | 'up' | 'unchanged' | 'not-comparable' | 'stale';

export type DiscoveryChangeReason =
  | 'out-of-stock'
  | 'price-range'
  | 'price-unavailable'
  | 'currency'
  | 'price-basis'
  | 'observation-time';

export type DiscoveryChange = {
  status: DiscoveryChangeStatus;
  /** Current price minus the last-seen price. Negative means lower; only set for down/up/unchanged. */
  deltaMinor?: number;
  /** The stored last-seen observation this result was compared with, when one exists. */
  baseline?: DiscoverySeenBaseline;
  /** Currency to format any delta in. */
  currency: string;
  /** Why a direction is not shown, for `not-comparable` and `stale` results. */
  reason?: DiscoveryChangeReason;
};

export type DiscoveryChangePresentation = {
  /** Badge direction, only present for a comparable down/up change. */
  direction?: 'down' | 'up';
  /** E.g. "AED 20 lower since you last saw it". */
  badgeText?: string;
  /** Muted supporting line for Explore rows, including when the price was checked. */
  rowText?: string;
  /** Muted supporting line for the compare sheet; "Checked ..." is rendered separately there. */
  compareText?: string;
  /** Direction/context phrase for the row accessibility label. */
  accessibilityText?: string;
};

export type DiscoveryHistoryRow = {
  observedAt: string;
  priceMinor?: number;
  currency: string;
  priceBasis?: PriceBasis;
  hasPriceRange?: boolean;
  availability: Availability;
  /** Signed difference from the previous local observation, when comparable. */
  deltaMinor?: number;
  direction?: 'down' | 'up';
  /** E.g. "AED 20 lower", "No price change", "First observation" or "Not compared". */
  deltaText: string;
};

/** How many recent observations the compare sheet shows per listing. */
export const DISCOVERY_RECENT_OBSERVATION_LIMIT = 5;

/**
 * Stable listing identity shared by observation history and the last-seen
 * baseline. The persisted key is the encoded form of this identity.
 */
export function discoveryListingKey(product: Pick<DiscoveryProduct, 'siteKey' | 'id' | 'url'>): string {
  return encodeURIComponent(JSON.stringify([product.siteKey, product.id, product.url]));
}

/** Compare the current observation with the state the shopper last saw. */
export function classifyDiscoveryChange(
  current: DiscoveryObservation,
  baseline?: DiscoverySeenBaseline | null
): DiscoveryChange {
  const currency = current.currency || baseline?.currency || 'AED';
  if (!baseline || typeof baseline !== 'object') {
    return { status: 'new', currency };
  }

  const baselineTime = timeOf(baseline.observedAt);
  const currentTime = timeOf(current.observedAt);
  // A cached listing can be older than a newer observation the shopper saw in
  // another Explore view. Never turn that regression into a price direction.
  if (currentTime === undefined || baselineTime === undefined || currentTime < baselineTime) {
    return { status: 'stale', currency, baseline, reason: 'observation-time' };
  }

  const notComparable = nonComparableReason(current, baseline);
  if (notComparable) {
    return { status: 'not-comparable', currency, baseline, reason: notComparable };
  }
  // A different price with the same observation timestamp cannot be ordered;
  // treating it as stale avoids claiming a direction we cannot justify.
  if (currentTime === baselineTime && current.priceMinor !== baseline.priceMinor) {
    return { status: 'stale', currency, baseline, reason: 'observation-time' };
  }

  const baselinePrice = baseline.priceMinor as number;
  const currentPrice = current.priceMinor as number;
  const deltaMinor = currentPrice - baselinePrice;
  if (deltaMinor === 0) {
    return { status: 'unchanged', deltaMinor, currency, baseline };
  }
  return { status: deltaMinor < 0 ? 'down' : 'up', deltaMinor, currency, baseline };
}

/**
 * Render the wording for a classified change. Returns `undefined` when no
 * change has been classified yet, so callers never claim a direction before
 * the baseline has loaded.
 */
export function discoveryChangePresentation(
  current: DiscoveryObservation,
  change?: DiscoveryChange
): DiscoveryChangePresentation | undefined {
  if (!change) {
    return undefined;
  }
  const currency = change.currency || current.currency || 'AED';
  const checked = inlineRelative(current.observedAt);
  const baseline = change.baseline;
  const seen = baseline ? inlineRelative(baseline.seenAt) : undefined;
  const baselinePrice = baseline?.priceMinor !== undefined
    ? formatPrice(baseline.priceMinor, baseline.currency || currency, baseline.priceBasis)
    : undefined;

  if (change.status === 'new') {
    // A first sighting only has a "price" to introduce when the current
    // observation actually carries a comparable single price.
    if (current.availability === 'out_of_stock') {
      return { compareText: 'First time seeing this listing · out of stock' };
    }
    if (current.hasPriceRange === true) {
      return { compareText: 'First time seeing this listing · price varies by variant' };
    }
    if (!isPrice(current.priceMinor)) {
      return { compareText: 'First time seeing this listing · price unavailable' };
    }
    return { compareText: 'First time seeing this price' };
  }

  if (change.status === 'down' || change.status === 'up') {
    const delta = Math.abs(change.deltaMinor ?? 0);
    const badgeText = `${formatPrice(delta, currency, current.priceBasis)} ${change.status === 'down' ? 'lower' : 'higher'} since you last saw it`;
    const baseContext = seen ? `Last seen ${seen} at ${baselinePrice}` : undefined;
    return {
      direction: change.status,
      badgeText,
      rowText: baseContext ? `${baseContext} · checked ${checked}` : undefined,
      compareText: baseContext,
      accessibilityText: [badgeText, baseContext, `checked ${checked}`].filter(Boolean).join(', ')
    };
  }

  if (change.status === 'unchanged') {
    const baseContext = seen
      ? `Same price as when you last saw it (${seen})`
      : 'Same price as when you last saw it';
    return {
      rowText: `${baseContext} · checked ${checked}`,
      compareText: baseContext,
      accessibilityText: `${baseContext}, checked ${checked}`
    };
  }

  if (change.status === 'stale') {
    const baseContext = `Price shown is older than your last visit${seen ? ` (${seen})` : ''} · refresh to compare`;
    return {
      rowText: `${baseContext} · checked ${checked}`,
      compareText: baseContext,
      accessibilityText: `${baseContext}, checked ${checked}`
    };
  }

  const baseContext = notComparableContext(change, current, seen, baselinePrice);
  return {
    rowText: `${baseContext} · checked ${checked}`,
    compareText: baseContext,
    accessibilityText: `${baseContext}, checked ${checked}`
  };
}

/**
 * Describe recent stored observations newest-first, with deltas between
 * consecutive local checks. The oldest shown observation is always compared
 * with the observation before it (when one is stored) rather than labelling it
 * "first" just because older rows are not displayed.
 */
export function discoveryHistoryRows(
  observations: DiscoveryObservation[],
  limit = DISCOVERY_RECENT_OBSERVATION_LIMIT
): DiscoveryHistoryRow[] {
  const sorted = (Array.isArray(observations) ? observations : [])
    .filter((entry): entry is DiscoveryObservation => Boolean(entry) && typeof entry.observedAt === 'string')
    .map((entry, index) => ({ entry, index, time: timeOf(entry.observedAt) }))
    .sort((left, right) => (left.time ?? 0) - (right.time ?? 0) || left.index - right.index)
    .map(({ entry }) => entry);

  const rows = sorted.map((observation, index) => {
    const previous = index > 0 ? sorted[index - 1] : undefined;
    const change = classifyDiscoveryChange(observation, previous ? { ...previous, seenAt: previous.observedAt } : undefined);
    if (change.status === 'down' || change.status === 'up') {
      const deltaText = `${formatPrice(Math.abs(change.deltaMinor ?? 0), change.currency, observation.priceBasis)} ${change.status === 'down' ? 'lower' : 'higher'}`;
      return { ...observation, deltaMinor: change.deltaMinor, direction: change.status, deltaText };
    }
    if (change.status === 'unchanged') {
      return { ...observation, deltaMinor: 0, deltaText: 'No price change' };
    }
    if (change.status === 'new') {
      return { ...observation, deltaText: 'First observation' };
    }
    return { ...observation, deltaText: 'Not compared' };
  });

  // Show the newest observations; the caller may pass any limit (including 0).
  const capped = limit > 0 ? rows.slice(-limit) : [];
  return capped.reverse();
}

/**
 * Honest group freshness label: when offers were observed at different times,
 * name both ends instead of implying every price was checked at the newest one.
 */
export function discoveryPricesCheckedLabel(observations: Pick<DiscoveryObservation, 'observedAt'>[]): string {
  const dated = (Array.isArray(observations) ? observations : [])
    .map((observation) => ({ observedAt: observation.observedAt, time: timeOf(observation.observedAt) }))
    .filter((entry): entry is { observedAt: string; time: number } => entry.time !== undefined);
  if (!dated.length) {
    return 'Prices checked at an unknown time';
  }
  dated.sort((left, right) => left.time - right.time);
  const oldest = inlineRelative(dated[0].observedAt);
  const newest = inlineRelative(dated[dated.length - 1].observedAt);
  return oldest === newest ? `Prices checked ${newest}` : `Prices checked ${oldest} to ${newest}`;
}

function nonComparableReason(current: DiscoveryObservation, baseline: DiscoverySeenBaseline): DiscoveryChangeReason | undefined {
  if (current.availability === 'out_of_stock' || baseline.availability === 'out_of_stock') {
    return 'out-of-stock';
  }
  if (current.hasPriceRange === true || baseline.hasPriceRange === true) {
    return 'price-range';
  }
  if (!isPrice(current.priceMinor) || !isPrice(baseline.priceMinor)) {
    return 'price-unavailable';
  }
  if (current.currency !== baseline.currency) {
    return 'currency';
  }
  if (current.priceBasis !== baseline.priceBasis) {
    return 'price-basis';
  }
  return undefined;
}

function notComparableContext(
  change: DiscoveryChange,
  current: DiscoveryObservation,
  seen: string | undefined,
  baselinePrice: string | undefined
): string {
  switch (change.reason) {
    case 'out-of-stock': {
      if (current.availability === 'out_of_stock') {
        if (change.baseline && change.baseline.availability !== 'out_of_stock') {
          return `Out of stock now · last seen ${seen}${baselinePrice ? ` at ${baselinePrice}` : ''}`;
        }
        return `Out of stock now${seen ? ` · last seen out of stock ${seen}` : ''}`;
      }
      if (current.availability === 'in_stock') {
        return `Back in stock since you last saw it (out of stock ${seen})`;
      }
      return `Out of stock when you last saw it${seen ? ` (${seen})` : ''} · current availability not confirmed`;
    }
    case 'price-range':
      return `Not compared: price varies by variant${seen ? ` · last seen ${seen}` : ''}`;
    case 'price-unavailable': {
      const unavailable = !isPrice(current.priceMinor)
        ? `current price unavailable${seen ? ` · last seen ${seen}` : ''}`
        : `last-seen price unavailable${seen ? ` (${seen})` : ''}`;
      return `Not compared: ${unavailable}`;
    }
    case 'currency':
      return `Not compared: currency changed since you last saw it${seen ? ` (${seen})` : ''}`;
    case 'price-basis':
      return `Not compared: price basis changed since you last saw it${seen ? ` (${seen})` : ''}`;
    default:
      return `Not compared with your last visit${seen ? ` (${seen})` : ''}`;
  }
}

function inlineRelative(iso?: string): string {
  const label = formatRelativeTime(iso);
  if (label === 'Just now') {
    return 'just now';
  }
  if (label === 'Yesterday') {
    return 'yesterday';
  }
  if (label === 'Never checked') {
    return 'never checked';
  }
  return label;
}

function isPrice(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function timeOf(iso: string | undefined): number | undefined {
  if (typeof iso !== 'string' || !iso) {
    return undefined;
  }
  const time = Date.parse(iso);
  return Number.isFinite(time) ? time : undefined;
}
