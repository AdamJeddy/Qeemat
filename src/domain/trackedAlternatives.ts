/**
 * Tracked-product alternatives: query building, conservative matching and
 * honest price comparison for the product-detail "Also available at other
 * places" section.
 *
 * The same product can only be recognised from the retailer listing itself,
 * so this module reuses the shared identity rules from `discoveryGroups` and
 * `productTokens`. There is no cross-retailer product identifier, so matching
 * stays conservative and every comparison names its scope.
 *
 * Comparison rules:
 * - The tracked price is the reference price, not a group minimum.
 * - A directional claim ("cheaper at X", "your price is lowest") requires a
 *   usable tracked reference (single known price, not out of stock, last check
 *   not failed, and not an option-specific variant).
 * - Another store's offer can support a claim only when it is a single price,
 *   in stock, in the same currency and on the same pack/weight basis.
 * - Unknown availability, price ranges, out-of-stock offers, other currencies,
 *   different bases and option-specific variants stay visible but are never
 *   used to claim a cheaper or lowest price.
 * - Nothing in the input is mutated; malformed input resolves to a safe state.
 */

import type { PriceBasis } from './priceBasis';
import { pricesShareBasis } from './priceBasis';
import { cleanUrl } from './sites';
import {
  buildListingIdentity,
  identitiesMatch,
  type ListingIdentity
} from './discoveryGroups';
import {
  isModelQualifierToken,
  isUnknownBrand,
  normalizeBrandKey,
  productColorTokens,
  productGenderGroups,
  productModelTokens,
  productSignatureTokens,
  productTypeKey,
  productVariantHardTokens,
  relevanceKeywords,
  sameAccessoryIntent
} from './productTokens';
import type { Availability, DiscoveryProduct, SiteKey, TrackedProduct } from './types';

type TrackedSearchQueryInput = Pick<TrackedProduct, 'title' | 'brand' | 'sourceMetadata'>;

export type TrackedAlternativeInput = Pick<
  TrackedProduct,
  | 'title'
  | 'siteKey'
  | 'url'
  | 'canonicalUrl'
  | 'brand'
  | 'sourceMetadata'
  | 'currency'
  | 'currentPriceMinor'
  | 'priceBasis'
  | 'variant'
  | 'lastAvailability'
  | 'lastErrorCode'
>;

export type TrackedReferenceReason =
  | 'variant_specific'
  | 'no_price'
  | 'out_of_stock'
  | 'check_failed'
  | 'availability_unconfirmed'
  | 'prices_stale';

export type TrackedPriceReference = {
  priceMinor?: number;
  currency: string;
  priceBasis?: PriceBasis;
  availability: Availability;
  checkFailed: boolean;
  /** True when the tracker targets a size, colour, capacity, configuration, etc. */
  variantSpecific: boolean;
  variantLabel?: string;
  /** True only when a cheaper/lowest claim may be made against this price. */
  claimable: boolean;
  reason?: TrackedReferenceReason;
};

export type AlternativeNotComparableReason =
  | 'no_price'
  | 'price_range'
  | 'out_of_stock'
  | 'different_currency'
  | 'different_basis'
  | 'availability_unconfirmed'
  | 'tracked_variant'
  | 'colour_mismatch'
  | 'colour_unconfirmed'
  | 'gender_mismatch'
  | 'gender_unconfirmed'
  | 'prices_stale'
  | 'tracked_reference_unavailable';

export type TrackedAlternativesEvaluationOptions = {
  /**
   * True when the comparison is based on a saved snapshot that is too old for
   * a cheaper/lowest claim. Prices stay visible but are not compared.
   */
  pricesStale?: boolean;
};

export type TrackedAlternativeOffer = {
  product: DiscoveryProduct;
  /** Original position among matched candidates, used for stable tie-breaks. */
  order: number;
  /** True only when this offer can support a cheaper/lowest claim. */
  claimEligible: boolean;
  /** Offer price minus tracked price; set only when the claim is safe. */
  priceDeltaMinor?: number;
  reason?: AlternativeNotComparableReason;
};

export type TrackedComparisonSummaryKind =
  | 'no-match'
  | 'reference-unavailable'
  | 'not-comparable'
  | 'cheaper-elsewhere'
  | 'same-price'
  | 'tracked-lowest';

export type TrackedComparisonSummary = {
  kind: TrackedComparisonSummaryKind;
  /** Cheapest claim-eligible offer, when at least one exists and the reference is claimable. */
  lowestOffer?: TrackedAlternativeOffer;
  /** Tracked price minus the cheapest eligible offer, when cheaper elsewhere. */
  savingMinor?: number;
  /** Number of other stores whose offer is eligible for a claim. */
  comparedOfferCount: number;
  /** Number of other stores with at least one conservative match. */
  matchedOfferCount: number;
  /** Matched stores that are not directly comparable for a claim. */
  notComparableOfferCount: number;
};

export type TrackedAlternativesEvaluation = {
  reference: TrackedPriceReference;
  offers: TrackedAlternativeOffer[];
  summary: TrackedComparisonSummary;
};

export type TrackedAlternativesSourceStatus = 'loading' | 'ready' | 'empty' | 'unavailable';

export type TrackedAlternativesCoverage = {
  totalStores: number;
  /** Stores where at least one weighted search request returned usable results. */
  checkedStores: number;
  /** Stores where at least one search request failed or was unreadable (may overlap checkedStores). */
  unavailableStores: SiteKey[];
};

export type TrackedAlternativesSourceSummary = {
  request: { siteKey: SiteKey };
  status: TrackedAlternativesSourceStatus;
};

/**
 * Option-defining variant attributes mean the tracked price belongs to one
 * exact option. Carrefour instead stores a synthetic "Seller" variant for
 * every product, which does not change the product option, so it is exempt.
 */
const SELLER_ONLY_VARIANT_ATTRIBUTES = new Set(['seller']);

const DEFAULT_CURRENCY = 'AED';
const MAX_QUERY_LENGTH = 120;
const MAX_NON_MODEL_QUERY_WORDS = 5;
const MAX_CONTEXT_WORDS = 2;
const MAX_LEADING_CONTEXT_WORDS = 3;

export function resolveTrackedBrand(product: Pick<TrackedProduct, 'brand' | 'sourceMetadata'>): string | undefined {
  for (const candidate of [product.brand, product.sourceMetadata?.brand]) {
    if (typeof candidate === 'string' && !isUnknownBrand(candidate)) {
      const trimmed = candidate.trim();
      if (trimmed) {
        return trimmed;
      }
    }
  }
  return undefined;
}

export function isOptionSpecificVariant(variant: TrackedProduct['variant']): boolean {
  if (!variant) {
    return false;
  }
  const attributes = Array.isArray(variant.attributes) ? variant.attributes : [];
  if (attributes.length === 0) {
    // Unknown option metadata is not proof that this is a page-level tracker.
    return true;
  }
  return attributes.some((attribute) => {
    const name = typeof attribute?.name === 'string' ? attribute.name.trim().toLowerCase() : '';
    return !SELLER_ONLY_VARIANT_ATTRIBUTES.has(name);
  });
}

export function buildTrackedReference(
  product: TrackedAlternativeInput,
  options: TrackedAlternativesEvaluationOptions = {}
): TrackedPriceReference {
  const priceMinor = readPrice(product.currentPriceMinor);
  const availability: Availability = product.lastAvailability ?? 'unknown';
  const checkFailed = isFailedCheck(product.lastErrorCode);
  const variantSpecific = isOptionSpecificVariant(product.variant);
  const reason: TrackedReferenceReason | undefined = variantSpecific
    ? 'variant_specific'
    : priceMinor === undefined
      ? 'no_price'
      : availability === 'out_of_stock'
        ? 'out_of_stock'
        : checkFailed
          ? 'check_failed'
          : availability !== 'in_stock'
            ? 'availability_unconfirmed'
            : options.pricesStale
              ? 'prices_stale'
              : undefined;
  return {
    ...(priceMinor !== undefined ? { priceMinor } : {}),
    currency: readCurrency(product.currency) ?? DEFAULT_CURRENCY,
    ...(product.priceBasis ? { priceBasis: product.priceBasis } : {}),
    availability,
    checkFailed,
    variantSpecific,
    ...(product.variant?.label ? { variantLabel: product.variant.label } : {}),
    claimable: reason === undefined,
    ...(reason ? { reason } : {})
  };
}

/**
 * Build a short retailer-search query for the tracked product.
 *
 * The query only needs to retrieve the retailer's first search page: the
 * conservative identity matcher does the exact matching over every observed
 * card. We therefore keep brand, model/code and capacity/pack tokens plus a
 * couple of nearby product-name words, instead of sending a long marketing
 * title that most store search engines would require verbatim.
 */
export function buildTrackedSearchQuery(product: TrackedSearchQueryInput): string | undefined {
  const title = typeof product.title === 'string' ? product.title.trim() : '';
  if (!title) {
    return undefined;
  }
  const brand = resolveTrackedBrand(product);
  const signature = productSignatureTokens(title, brand);
  const hardTokens = new Set([...productModelTokens(signature), ...productVariantHardTokens(signature)]);
  const keywords = relevanceKeywords(title, brand);
  if (!keywords.length) {
    return undefined;
  }
  const brandTokens = queryBrandTokens(brand);
  const isTypeToken = (token: string) => productTypeKey([token]) !== 'other';
  const typeKey = productTypeKey(signature);
  const hasBrand = brandTokens.length > 0;
  // Brand + model code ("New Balance 550"), brand + two distinctive tokens
  // ("Apple Pencil Pro", "Nike Dunk Low") or brand + one distinctive product
  // word ("Dyson Supersonic") can identify a product. Type-only generic names
  // ("Nike Shoes") still cannot.
  const hasDistinctiveSingleToken = signature.length === 1 &&
    typeKey === 'other' &&
    keywords.some((token) => token.length >= 4 && !isModelQualifierToken(token) && !isTypeToken(token));
  if (hasBrand) {
    if (hardTokens.size === 0 && signature.length < 2 && !hasDistinctiveSingleToken) {
      return undefined;
    }
  } else if (signature.length < 2) {
    return undefined;
  }
  let selected: string[];
  if (hardTokens.size > 0) {
    // Keep every model/capacity/pack token and all model qualifiers (Pro, Max,
    // Ultra, XL, ...), then fill the remaining context budget from distinctive
    // words before and after the first hard token. Type words are dropped
    // because another retailer may omit them; the matcher enforces the type.
    const qualifierTokens = keywords.filter(isModelQualifierToken);
    const firstHardIndex = keywords.findIndex((token) => hardTokens.has(token));
    const before = firstHardIndex > 0
      ? keywords.slice(0, firstHardIndex).filter((token) => !hardTokens.has(token) && !isTypeToken(token) && !isModelQualifierToken(token))
      : [];
    const after = firstHardIndex >= 0
      ? keywords.slice(firstHardIndex + 1).filter((token) => !hardTokens.has(token) && !isTypeToken(token) && !isModelQualifierToken(token))
      : [];
    // Keep up to three words before the first hard token so a leading model
    // name (for example "Fade" in "Fade Nitro Ls Y2k") is not dropped when
    // two or three model words precede a code. Trailing context still fits in
    // the original two-word budget; when three leading words are kept there is
    // no trailing budget left.
    const leadingLimit = brandTokens.length > 0 ? MAX_LEADING_CONTEXT_WORDS : MAX_CONTEXT_WORDS;
    const beforeContext = before.slice(-leadingLimit);
    const afterContext = after.slice(0, Math.max(0, MAX_CONTEXT_WORDS - beforeContext.length));
    const selectedSet = new Set<string>([
      ...qualifierTokens,
      ...beforeContext,
      ...afterContext,
      ...keywords.filter((token) => hardTokens.has(token))
    ]);
    selected = keywords.filter((token) => selectedSet.has(token));
  } else {
    // Without a model token the matcher needs the product-type word, so keep
    // the distinctive words (including the canonical type) in title order.
    selected = keywords.slice(0, MAX_NON_MODEL_QUERY_WORDS);
  }
  const brandKeyWords = new Set((normalizeBrandKey(brand) ?? '').split(' ').filter(Boolean));
  selected = selected.filter((token) => !brandKeyWords.has(token));
  if (selected.length === 0) {
    return undefined;
  }
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const token of [...brandTokens, ...selected]) {
    const key = token.toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      tokens.push(token);
    }
  }
  let query = tokens.map(retailerFacingQuantityToken).join(' ');
  if (query.length > MAX_QUERY_LENGTH) {
    query = query.slice(0, MAX_QUERY_LENGTH);
    const lastSpace = query.lastIndexOf(' ');
    if (lastSpace > 0) {
      query = query.slice(0, lastSpace);
    }
  }
  return query.length >= 2 ? query : undefined;
}

/** Decode only the tokenizer's internal decimal-quantity tokens (`1p5l` -> `1.5l`). */
function retailerFacingQuantityToken(token: string): string {
  const match = token.match(/^((?:\d+x)?)(\d+)p(\d+)(ml|cl|l|kg|g|mg|oz|gb|tb|mb)$/);
  return match ? `${match[1]}${match[2]}.${match[3]}${match[4]}` : token;
}

/**
 * Find listings that conservatively match the tracked product.
 *
 * The tracked store is excluded because this feature compares against other
 * places. URL equality is accepted first (matching the watchlist matcher);
 * otherwise the shared identity rules decide. Candidates are de-duplicated by
 * retailer listing id so repeated observations from multiple audience/search
 * requests cannot inflate the result.
 */
export function matchTrackedAlternatives(
  tracked: TrackedAlternativeInput,
  products: readonly DiscoveryProduct[]
): DiscoveryProduct[] {
  if (!tracked || !Array.isArray(products) || typeof tracked.title !== 'string' || !tracked.title.trim()) {
    return [];
  }
  const trackedIdentity = trackedIdentityFor(tracked);
  if (!trackedIdentity) {
    return [];
  }
  const trackedUrl = normalizedUrl(tracked.canonicalUrl || tracked.url);
  const seen = new Set<string>();
  const matches: DiscoveryProduct[] = [];
  for (const product of products) {
    if (!isUsableListing(product) || product.siteKey === tracked.siteKey) {
      continue;
    }
    if (!sameAccessoryIntent(tracked.title, product.title)) {
      continue;
    }
    const key = `${product.siteKey}\u0000${product.id || product.url}`;
    if (seen.has(key)) {
      continue;
    }
    const candidateUrl = normalizedUrl(product.url);
    const urlMatch = Boolean(trackedUrl && candidateUrl && trackedUrl === candidateUrl);
    if (!urlMatch && !identitiesMatch(trackedIdentity, buildListingIdentity(product))) {
      continue;
    }
    seen.add(key);
    matches.push(product);
  }
  return matches;
}

/**
 * Evaluate conservative matches against the tracked price. One offer per
 * retailer is selected using the same preference order as discovery grouping:
 * comparable first, then in-stock, lowest price and first observed.
 */
export function evaluateMatchedAlternatives(
  tracked: TrackedAlternativeInput,
  matchedProducts: readonly DiscoveryProduct[],
  options: TrackedAlternativesEvaluationOptions = {}
): TrackedAlternativesEvaluation {
  const reference = buildTrackedReference(tracked, options);
  const trackedColours = productColorTokens(tracked.title);
  const trackedGenders = productGenderGroups(tracked.title);
  const candidates: DiscoveryProduct[] = [];
  const seen = new Set<string>();
  if (Array.isArray(matchedProducts)) {
    for (const product of matchedProducts) {
      if (!isUsableListing(product) || product.siteKey === tracked?.siteKey) {
        continue;
      }
      // Defence in depth for cached candidates saved before an identity rule
      // changed: never show an accessory/related listing as the same product.
      if (!sameAccessoryIntent(tracked.title, product.title)) {
        continue;
      }
      const key = `${product.siteKey}\u0000${product.id || product.url}`;
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push(product);
      }
    }
  }
  const evaluated = candidates.map((product, order) =>
    evaluateOffer(product, order, tracked, reference, trackedColours, trackedGenders));
  const byStore = new Map<SiteKey, TrackedAlternativeOffer>();
  for (const offer of evaluated) {
    const existing = byStore.get(offer.product.siteKey);
    if (!existing || compareStoreOffers(offer, existing) < 0) {
      byStore.set(offer.product.siteKey, offer);
    }
  }
  const offers = [...byStore.values()].sort(compareDisplayOffers);
  const claimableOffers = offers.filter((offer) => offer.claimEligible);
  const matchedOfferCount = offers.length;
  const comparedOfferCount = claimableOffers.length;
  const notComparableOfferCount = matchedOfferCount - comparedOfferCount;
  const base = { comparedOfferCount, matchedOfferCount, notComparableOfferCount };
  if (matchedOfferCount === 0) {
    return { reference, offers, summary: { kind: 'no-match', ...base } };
  }
  if (!reference.claimable || reference.priceMinor === undefined) {
    return { reference, offers, summary: { kind: 'reference-unavailable', ...base } };
  }
  if (claimableOffers.length === 0) {
    return { reference, offers, summary: { kind: 'not-comparable', ...base } };
  }
  const lowestOffer = claimableOffers.reduce((lowest, offer) =>
    compareClaimOffers(offer, lowest) < 0 ? offer : lowest
  );
  const lowestPrice = lowestOffer.product.priceMinor!;
  if (lowestPrice < reference.priceMinor) {
    return {
      reference,
      offers,
      summary: {
        kind: 'cheaper-elsewhere',
        lowestOffer,
        savingMinor: reference.priceMinor - lowestPrice,
        ...base
      }
    };
  }
  if (lowestPrice === reference.priceMinor) {
    return { reference, offers, summary: { kind: 'same-price', lowestOffer, ...base } };
  }
  return { reference, offers, summary: { kind: 'tracked-lowest', lowestOffer, ...base } };
}

export function evaluateTrackedAlternatives(
  tracked: TrackedAlternativeInput,
  products: readonly DiscoveryProduct[],
  options: TrackedAlternativesEvaluationOptions = {}
): TrackedAlternativesEvaluation {
  return evaluateMatchedAlternatives(tracked, matchTrackedAlternatives(tracked, products), options);
}

/**
 * Summarize how many other stores responded. Weighted audience/section
 * requests for one store count as one store. A store counts as checked when at
 * least one of its requests returned usable results, and is also marked
 * unavailable when any of its requests failed, so one successful audience
 * cannot hide another audience's failure.
 */
export function summarizeTrackedSearchCoverage(
  requests: readonly { siteKey: SiteKey }[],
  sources: readonly TrackedAlternativesSourceSummary[]
): TrackedAlternativesCoverage {
  const requestsBySite = new Map<SiteKey, number>();
  for (const request of Array.isArray(requests) ? requests : []) {
    const siteKey = request?.siteKey;
    if (siteKey) {
      requestsBySite.set(siteKey, (requestsBySite.get(siteKey) ?? 0) + 1);
    }
  }
  const siteKeys = [...requestsBySite.keys()];
  const statusesBySite = new Map<SiteKey, TrackedAlternativesSourceStatus[]>();
  for (const source of Array.isArray(sources) ? sources : []) {
    const siteKey = source?.request?.siteKey;
    if (!siteKey) {
      continue;
    }
    const statuses = statusesBySite.get(siteKey) ?? [];
    statuses.push(source.status);
    statusesBySite.set(siteKey, statuses);
  }
  let checkedStores = 0;
  const unavailableStores: SiteKey[] = [];
  for (const siteKey of siteKeys) {
    const statuses = statusesBySite.get(siteKey) ?? [];
    const expected = requestsBySite.get(siteKey) ?? 0;
    // A partial/streaming snapshot is not yet conclusive for this store.
    if (expected === 0 || statuses.length < expected) {
      continue;
    }
    if (statuses.some((status) => status === 'loading')) {
      continue;
    }
    if (statuses.some((status) => status === 'unavailable')) {
      unavailableStores.push(siteKey);
    }
    if (statuses.some((status) => status === 'ready' || status === 'empty')) {
      checkedStores += 1;
    }
  }
  return { totalStores: siteKeys.length, checkedStores, unavailableStores };
}

function evaluateOffer(
  product: DiscoveryProduct,
  order: number,
  tracked: TrackedAlternativeInput,
  reference: TrackedPriceReference,
  trackedColours: readonly string[],
  trackedGenders: readonly string[]
): TrackedAlternativeOffer {
  const priceMinor = readPrice(product.priceMinor);
  const currency = readCurrency(product.currency) ?? DEFAULT_CURRENCY;
  const offerColours = productColorTokens(product.title);
  const offerGenders = productGenderGroups(product.title);
  let reason: AlternativeNotComparableReason | undefined;
  if (priceMinor === undefined) {
    reason = 'no_price';
  } else if (product.hasPriceRange === true) {
    reason = 'price_range';
  } else if (product.availability === 'out_of_stock') {
    reason = 'out_of_stock';
  } else if (currency !== reference.currency) {
    reason = 'different_currency';
  } else if (!pricesShareBasis({ title: tracked.title, priceBasis: reference.priceBasis }, { title: product.title, priceBasis: product.priceBasis })) {
    reason = 'different_basis';
  } else if (product.availability !== 'in_stock') {
    reason = 'availability_unconfirmed';
  } else if (reference.variantSpecific) {
    reason = 'tracked_variant';
  } else if (trackedColours.length > 0 && offerColours.length === 0) {
    reason = 'colour_unconfirmed';
  } else if (trackedColours.length > 0 && !sameStringLists(trackedColours, offerColours)) {
    reason = 'colour_mismatch';
  } else if (trackedGenders.length > 0 && offerGenders.length === 0) {
    reason = 'gender_unconfirmed';
  } else if (trackedGenders.length > 0 && !sameStringLists(trackedGenders, offerGenders)) {
    reason = 'gender_mismatch';
  } else if (reference.reason === 'prices_stale') {
    reason = 'prices_stale';
  } else if (!reference.claimable) {
    reason = 'tracked_reference_unavailable';
  }
  const claimEligible = reason === undefined;
  const priceDeltaMinor = claimEligible && priceMinor !== undefined && reference.priceMinor !== undefined
    ? priceMinor - reference.priceMinor
    : undefined;
  return {
    product,
    order,
    claimEligible,
    ...(priceDeltaMinor !== undefined ? { priceDeltaMinor } : {}),
    ...(reason ? { reason } : {})
  };
}

function compareStoreOffers(left: TrackedAlternativeOffer, right: TrackedAlternativeOffer): number {
  if (left.claimEligible !== right.claimEligible) {
    return left.claimEligible ? -1 : 1;
  }
  const availabilityDifference = availabilityRank(left.product.availability) - availabilityRank(right.product.availability);
  if (availabilityDifference !== 0) {
    return availabilityDifference;
  }
  const priceDifference = priceOrder(left.product.priceMinor) - priceOrder(right.product.priceMinor);
  if (priceDifference !== 0) {
    return priceDifference;
  }
  return left.order - right.order;
}

function compareClaimOffers(left: TrackedAlternativeOffer, right: TrackedAlternativeOffer): number {
  const priceDifference = priceOrder(left.product.priceMinor) - priceOrder(right.product.priceMinor);
  if (priceDifference !== 0) {
    return priceDifference;
  }
  return left.order - right.order;
}

function compareDisplayOffers(left: TrackedAlternativeOffer, right: TrackedAlternativeOffer): number {
  if (left.claimEligible !== right.claimEligible) {
    return left.claimEligible ? -1 : 1;
  }
  const priceDifference = priceOrder(left.product.priceMinor) - priceOrder(right.product.priceMinor);
  if (priceDifference !== 0) {
    return priceDifference;
  }
  return left.order - right.order;
}

function trackedIdentityFor(tracked: TrackedAlternativeInput): ListingIdentity | undefined {
  const brand = resolveTrackedBrand(tracked);
  const title = typeof tracked.title === 'string' ? tracked.title : '';
  if (!title.trim()) {
    return undefined;
  }
  return buildListingIdentity({ title, brand });
}

function queryBrandTokens(brand?: string): string[] {
  const key = normalizeBrandKey(brand);
  if (!key) {
    return [];
  }
  // Keep the retailer's own brand spelling so multi-word brands such as
  // "New Balance" and "The North Face" stay useful in the query.
  const raw = typeof brand === 'string' ? brand.trim() : '';
  return raw ? [raw] : [];
}

function readPrice(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function readCurrency(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const currency = value.trim();
  return currency ? currency : undefined;
}

function isFailedCheck(status: TrackedProduct['lastErrorCode']): boolean {
  return Boolean(status) && status !== 'ok' && status !== 'price_changed';
}

function isUsableListing(product: unknown): product is DiscoveryProduct {
  return Boolean(product) &&
    typeof product === 'object' &&
    typeof (product as DiscoveryProduct).title === 'string' &&
    typeof (product as DiscoveryProduct).siteKey === 'string';
}

function normalizedUrl(value: string | undefined): string {
  if (typeof value !== 'string' || !value.trim()) {
    return '';
  }
  return cleanUrl(value).replace(/\/+$/, '');
}

function availabilityRank(availability: DiscoveryProduct['availability']): number {
  if (availability === 'in_stock') {
    return 0;
  }
  if (availability === 'out_of_stock') {
    return 2;
  }
  return 1;
}

function priceOrder(price: number | undefined): number {
  return typeof price === 'number' && Number.isFinite(price) ? price : Number.POSITIVE_INFINITY;
}

function sameStringLists(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
