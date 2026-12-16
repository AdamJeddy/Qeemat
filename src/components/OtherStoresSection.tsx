import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { ExternalLink, Plus } from 'lucide-react-native';

import { AppText } from './AppText';
import { PriceDirectionBadge } from './PriceDirectionBadge';
import { PrimaryButton } from './PrimaryButton';
import { SiteIcon } from './SiteIcon';
import { Surface } from './Surface';
import { useTrackedAlternatives } from './useTrackedAlternatives';
import { formatRelativeTime } from '../domain/dates';
import { formatPrice } from '../domain/price';
import { getSiteByKey } from '../domain/sites';
import {
  resolveTrackedBrand,
  type AlternativeNotComparableReason,
  type TrackedAlternativeOffer,
  type TrackedComparisonSummaryKind,
  type TrackedReferenceReason
} from '../domain/trackedAlternatives';
import type { Availability, DiscoveryProduct, TrackedProduct } from '../domain/types';
import { colors, layoutMetrics, radius, spacing } from '../theme/theme';

export type OtherStoresSectionProps = {
  product: TrackedProduct;
  onOpenOffer: (offer: DiscoveryProduct) => void;
  onTrackOffer: (offer: DiscoveryProduct) => void;
};

function availabilityLabel(availability: Availability): string {
  if (availability === 'in_stock') {
    return 'In stock';
  }
  if (availability === 'out_of_stock') {
    return 'Out of stock';
  }
  return 'Availability not confirmed';
}

function availabilityStyle(availability: Availability) {
  if (availability === 'in_stock') {
    return styles.availabilityInStock;
  }
  if (availability === 'out_of_stock') {
    return styles.availabilityOutOfStock;
  }
  return styles.availabilityUnknown;
}

function notComparableText(reason?: AlternativeNotComparableReason): string | undefined {
  switch (reason) {
    case 'no_price':
      return 'Price unavailable';
    case 'price_range':
      return 'Not directly comparable · price varies by variant';
    case 'out_of_stock':
      return 'Not directly comparable · out of stock';
    case 'different_currency':
      return 'Not directly comparable · different currency';
    case 'different_basis':
      return 'Not directly comparable · different pack or weight basis';
    case 'availability_unconfirmed':
      return 'Not directly comparable · availability not confirmed';
    case 'tracked_variant':
      return 'Not compared · may be a different option';
    case 'colour_mismatch':
      return 'Not directly comparable · different colour';
    case 'colour_unconfirmed':
      return 'Not directly comparable · colour not confirmed';
    case 'gender_mismatch':
      return 'Not directly comparable · different gender fit';
    case 'gender_unconfirmed':
      return 'Not directly comparable · gender fit not confirmed';
    case 'prices_stale':
      return 'Not compared · saved prices are out of date';
    case 'tracked_reference_unavailable':
      return 'Not compared · tracked price unavailable';
    default:
      return undefined;
  }
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/**
 * Product-detail comparison against other stores. It is cache-first, searches
 * only from the explicit button, and never turns an unconfirmed, variant,
 * different-currency or different-pack offer into a "cheaper" claim.
 */
export function OtherStoresSection({ product, onOpenOffer, onTrackOffer }: OtherStoresSectionProps) {
  const { state, check } = useTrackedAlternatives(product);
  const {
    query,
    coverage,
    progressCoverage,
    searching,
    hasData,
    fromCache,
    searchIssue,
    offers,
    reference,
    summary,
    observedAt,
    canCheck
  } = state;
  const trackedSite = getSiteByKey(product.siteKey);
  const trackedPrice = formatPrice(product.currentPriceMinor, product.currency, product.priceBasis);
  const trackedAvailability = product.lastAvailability === 'out_of_stock'
    ? 'Out of stock'
    : product.lastAvailability === 'in_stock'
      ? 'In stock'
      : 'Availability not confirmed';
  const trackedCheck = product.lastCheckedAt
    ? `${reference.checkFailed ? 'Last check failed' : 'Checked'} ${formatRelativeTime(product.lastCheckedAt)}`
    : undefined;
  const trackedMeta = [trackedAvailability, trackedCheck].filter(Boolean).join(' · ');
  const hasBrand = Boolean(resolveTrackedBrand(product));
  const optionLabel = reference.variantSpecific ? reference.variantLabel ?? product.variant?.label : undefined;
  const sellerLabel = !reference.variantSpecific && product.variant?.label
    ? product.variant.label.replace(/^Sold by\s+/i, '')
    : undefined;
  const unavailableCount = coverage.unavailableStores.length;
  const unavailableNames = coverage.unavailableStores.slice(0, 3).map((siteKey) => getSiteByKey(siteKey).shortName);
  const unavailableNote = unavailableCount === 0
    ? undefined
    : unavailableCount <= 3
      ? `Some searches failed for ${unavailableNames.join(', ')}.`
      : `Some searches failed for ${unavailableCount} stores.`;
  const progressChecked = progressCoverage?.checkedStores ?? 0;
  const progressTotal = progressCoverage?.totalStores ?? coverage.totalStores;
  const checkButtonLabel = searching
    ? 'Checking…'
    : hasData
      ? 'Refresh prices'
      : searchIssue === 'failed'
        ? 'Try again'
        : 'Check other stores';
  const showRows = hasData && offers.length > 0;
  const showNoMatch = !searching && hasData && offers.length === 0 && coverage.checkedStores > 0;
  const showFailure = !searching && searchIssue === 'failed' && !hasData;
  const showRefreshFailure = !searching && searchIssue === 'failed' && hasData;
  const summaryCopy = buildSummaryCopy({
    hasData,
    referenceReason: reference.reason,
    variantSpecific: reference.variantSpecific,
    trackedStore: trackedSite.shortName,
    summaryKind: summary?.kind,
    comparedOfferCount: summary?.comparedOfferCount ?? 0,
    savingMinor: summary?.savingMinor,
    lowestOffer: summary?.lowestOffer,
    referencePriceMinor: reference.priceMinor,
    referenceCurrency: reference.currency,
    checkedStores: coverage.checkedStores,
    totalStores: coverage.totalStores,
    unavailableCount,
    notComparableOfferCount: summary?.notComparableOfferCount ?? 0
  });

  return (
    <View style={styles.section}>
      <AppText weight="bold" accessibilityRole="header" style={styles.heading}>
        Also available at other places
      </AppText>
      <AppText muted style={styles.intro}>
        The same product at other stores, matched conservatively by brand, model, size and pack tokens.
      </AppText>

      <Surface variant="muted" padding="sm" style={styles.referenceCard}>
        <View style={styles.referenceRow}>
          <SiteIcon siteKey={product.siteKey} size={20} />
          <View style={styles.flex}>
            <AppText weight="semibold" style={styles.referenceTitle}>
              Your tracked price at {trackedSite.shortName}
            </AppText>
            <AppText muted style={styles.metaText}>{trackedMeta || 'Availability not confirmed'}</AppText>
          </View>
          <AppText weight="bold" style={styles.referencePrice}>{trackedPrice}</AppText>
        </View>
        {reference.variantSpecific && product.variant?.label ? (
          <AppText muted style={styles.metaText}>Option: {product.variant.label}</AppText>
        ) : null}
        {sellerLabel ? (
          <AppText muted style={styles.metaText}>Seller: {sellerLabel}</AppText>
        ) : null}
        {reference.variantSpecific ? (
          <AppText muted style={styles.caveatCopy}>
            Your option{optionLabel ? ` (${optionLabel})` : ''} may not match the option other stores list, so prices are
            shown for reference only. No cheaper or lowest price is claimed.
          </AppText>
        ) : null}
      </Surface>

      {!query ? (
        <AppText muted style={styles.copy}>
          {hasBrand
            ? 'Qeemat can’t safely recognise this product at other stores because its name is too generic to match reliably. Try searching for it in the Explore tab.'
            : 'Qeemat can’t safely recognise this product at other stores because no brand was captured. Try searching for it in the Explore tab.'}
        </AppText>
      ) : null}

      {query && !hasData && !searching && !showFailure ? (
        <AppText muted style={styles.copy}>
          Check the other {plural(coverage.totalStores, 'store', 'stores')} for the same product. Prices are retailer
          search results observed at the times shown, not live quotes.
        </AppText>
      ) : null}

      {query ? (
        <View testID="other-stores-footer" style={styles.footer}>
          {!searching && hasData ? (
            <AppText muted style={styles.freshness}>
              Checked {coverage.checkedStores} of {coverage.totalStores} other stores.
            </AppText>
          ) : null}
          <PrimaryButton
            label={checkButtonLabel}
            onPress={check}
            loading={searching}
            disabled={searching || !canCheck}
            variant={hasData ? 'outline' : 'primary'}
            style={styles.checkButton}
          />
        </View>
      ) : null}

      {searching && !hasData ? (
        <View style={styles.progressRow} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.primary} />
          <AppText muted style={styles.flex}>
            Checking other stores… {progressChecked} of {progressTotal} checked
          </AppText>
        </View>
      ) : null}

      {showFailure ? (
        <AppText style={styles.errorNote}>
          Could not check other stores right now. Check your connection and try again.
        </AppText>
      ) : null}

      {hasData && !reference.variantSpecific && summary?.kind !== 'no-match' && summaryCopy ? (
        <View style={[styles.summaryCard, summaryCopy.tone === 'good' ? styles.summaryGood : summaryCopy.tone === 'warning' ? styles.summaryWarning : styles.summaryNeutral]}>
          <AppText weight="semibold" style={summaryCopy.tone === 'good' ? styles.goodText : summaryCopy.tone === 'warning' ? styles.warningText : styles.summaryTitle}>
            {summaryCopy.title}
          </AppText>
          {summaryCopy.detail ? <AppText muted style={styles.summaryDetail}>{summaryCopy.detail}</AppText> : null}
        </View>
      ) : null}

      {showRows ? (
        <View style={styles.offerList}>
          {offers.map((offer) => (
            <OfferCard
              key={`${offer.product.siteKey}:${offer.product.id}:${offer.order}`}
              offer={offer}
              trackedTitle={product.title}
              referenceCurrency={reference.currency}
              onOpenOffer={onOpenOffer}
              onTrackOffer={onTrackOffer}
            />
          ))}
        </View>
      ) : null}

      {searching && hasData ? (
        <View style={styles.progressRow} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.primary} />
          <AppText muted style={styles.flex}>
            Still checking other stores… {progressChecked} of {progressTotal} checked
          </AppText>
        </View>
      ) : null}

      {showNoMatch && summaryCopy ? (
        <View style={[styles.summaryCard, styles.summaryNeutral]}>
          <AppText weight="semibold" style={styles.summaryTitle}>{summaryCopy.title}</AppText>
          {summaryCopy.detail ? <AppText muted style={styles.summaryDetail}>{summaryCopy.detail}</AppText> : null}
        </View>
      ) : null}

      {unavailableNote && !showFailure ? <AppText muted style={styles.noteText}>{unavailableNote}</AppText> : null}
      {showRefreshFailure ? (
        <AppText style={styles.errorNote}>Could not refresh prices. Showing saved prices.</AppText>
      ) : null}

      {hasData ? (
        <AppText muted style={styles.freshness}>
          {fromCache ? 'Saved prices' : 'Prices'} checked {observedAt ? formatRelativeTime(observedAt) : 'recently'}.
          Retailer search results, not live quotes.
        </AppText>
      ) : null}

    </View>
  );
}

type SummaryCopy = {
  title: string;
  detail?: string;
  tone: 'good' | 'warning' | 'neutral';
};

function buildSummaryCopy(input: {
  hasData: boolean;
  referenceReason?: TrackedReferenceReason;
  variantSpecific: boolean;
  trackedStore: string;
  summaryKind?: TrackedComparisonSummaryKind;
  comparedOfferCount: number;
  notComparableOfferCount: number;
  savingMinor?: number;
  lowestOffer?: TrackedAlternativeOffer;
  referencePriceMinor?: number;
  referenceCurrency: string;
  checkedStores: number;
  totalStores: number;
  unavailableCount: number;
}): SummaryCopy | undefined {
  if (!input.hasData) {
    return undefined;
  }
  if (input.summaryKind === 'no-match') {
    const allStoresChecked = input.totalStores > 0 && input.checkedStores >= input.totalStores && input.unavailableCount === 0;
    return {
      title: allStoresChecked ? 'No other store matched this product' : 'No match in the stores checked',
      detail: 'Retailers may word titles differently; only conservative same-product matches are shown. Try a wider search in Explore if you still can’t find it.',
      tone: 'neutral'
    };
  }
  if (input.variantSpecific) {
    return undefined;
  }
  if (input.summaryKind === 'reference-unavailable' || input.referenceReason) {
    if (input.referenceReason === 'out_of_stock') {
      return {
        title: `Out of stock at ${input.trackedStore}`,
        detail: 'Its last known price isn’t used to claim a cheaper or lowest price.',
        tone: 'warning'
      };
    }
    if (input.referenceReason === 'check_failed') {
      return {
        title: `Last check failed at ${input.trackedStore}`,
        detail: 'Its last known price isn’t used to claim a cheaper or lowest price.',
        tone: 'warning'
      };
    }
    if (input.referenceReason === 'availability_unconfirmed') {
      return {
        title: `Availability not confirmed at ${input.trackedStore}`,
        detail: 'Its listed price isn’t used to claim a cheaper or lowest price.',
        tone: 'warning'
      };
    }
    if (input.referenceReason === 'prices_stale') {
      return {
        title: 'Saved prices are out of date',
        detail: 'Refresh prices before comparing cheaper or lowest offers.',
        tone: 'warning'
      };
    }
    return {
      title: 'No tracked price to compare',
      detail: 'Other-store prices are shown without a cheaper or lowest claim.',
      tone: 'warning'
    };
  }
  if (input.summaryKind === 'not-comparable') {
    return {
      title: 'Prices found, but not directly comparable',
      detail: 'A comparison needs a single in-stock price for the same colour and gender fit, in the same currency and pack or weight basis.',
      tone: 'warning'
    };
  }
  const lowest = input.lowestOffer;
  if (!lowest) {
    return undefined;
  }
  const store = getSiteByKey(lowest.product.siteKey).shortName;
  const lowestPrice = formatPrice(lowest.product.priceMinor, lowest.product.currency, lowest.product.priceBasis);
  const excludedNote = input.notComparableOfferCount > 0
    ? ` ${plural(input.notComparableOfferCount, 'other listing was', 'other listings were')} not directly comparable.`
    : '';
  if (input.summaryKind === 'cheaper-elsewhere' && input.savingMinor !== undefined && input.referencePriceMinor !== undefined) {
    return {
      title: `${formatPrice(input.savingMinor, input.referenceCurrency)} cheaper at ${store}`,
      detail: `${lowestPrice} vs your tracked price · lowest of ${plural(input.comparedOfferCount, 'compared store', 'compared stores')}.${excludedNote}`,
      tone: 'good'
    };
  }
  if (input.summaryKind === 'same-price') {
    return {
      title: `Same price at ${store}`,
      detail: `${lowestPrice} matches your tracked price · ${plural(input.comparedOfferCount, 'compared store', 'compared stores')}.${excludedNote}`,
      tone: 'neutral'
    };
  }
  if (input.summaryKind === 'tracked-lowest' && input.referencePriceMinor !== undefined && lowest.product.priceMinor !== undefined) {
    const difference = lowest.product.priceMinor - input.referencePriceMinor;
    return {
      title: `Your tracked price is ${formatPrice(difference, input.referenceCurrency)} lower than the lowest compared store`,
      detail: `${store} lists it at ${lowestPrice} · lowest of ${plural(input.comparedOfferCount, 'compared store', 'compared stores')}.${excludedNote}`,
      tone: 'good'
    };
  }
  return undefined;
}

function OfferCard({
  offer,
  trackedTitle,
  referenceCurrency,
  onOpenOffer,
  onTrackOffer
}: {
  offer: TrackedAlternativeOffer;
  trackedTitle: string;
  referenceCurrency: string;
  onOpenOffer: (offer: DiscoveryProduct) => void;
  onTrackOffer: (offer: DiscoveryProduct) => void;
}) {
  const product = offer.product;
  const site = getSiteByKey(product.siteKey);
  const currency = product.currency || referenceCurrency;
  const price = product.priceMinor === undefined
    ? formatPrice(undefined, currency, product.priceBasis)
    : `${product.hasPriceRange ? 'From ' : ''}${formatPrice(product.priceMinor, currency, product.priceBasis)}`;
  const delta = offer.priceDeltaMinor;
  const reasonText = notComparableText(offer.reason);
  return (
    <Surface variant="card" padding="sm" style={styles.offerCard}>
      <View style={styles.offerTopRow}>
        <SiteIcon siteKey={product.siteKey} size={24} />
        <View style={styles.offerIdentity}>
          <AppText weight="semibold" numberOfLines={1} style={styles.storeName}>{site.shortName}</AppText>
          <AppText style={[styles.availability, availabilityStyle(product.availability)]}>
            {availabilityLabel(product.availability)}
          </AppText>
        </View>
        <AppText weight="bold" style={styles.offerPrice}>{price}</AppText>
      </View>
      {product.title !== trackedTitle ? (
        <AppText muted numberOfLines={2} style={styles.offerTitle}>{product.title}</AppText>
      ) : null}
      <View style={styles.offerStatusRow}>
        <AppText muted style={styles.metaText}>Checked {formatRelativeTime(product.observedAt)}</AppText>
        {delta !== undefined ? (
          delta === 0 ? (
            <AppText weight="semibold" style={styles.samePrice}>Same as your tracked price</AppText>
          ) : (
            <PriceDirectionBadge
              direction={delta < 0 ? 'down' : 'up'}
              text={`${formatPrice(Math.abs(delta), referenceCurrency)} ${delta < 0 ? 'lower' : 'higher'} than your tracked price`}
              accessibilityLabel={`${formatPrice(Math.abs(delta), referenceCurrency)} ${delta < 0 ? 'lower' : 'higher'} than your tracked price`}
            />
          )
        ) : reasonText ? (
          <AppText muted style={styles.metaText}>{reasonText}</AppText>
        ) : null}
      </View>
      <View style={styles.offerActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${site.shortName} offer`}
          onPress={() => onOpenOffer(product)}
          style={({ pressed }) => [styles.offerAction, pressed && styles.pressed]}
        >
          <ExternalLink size={15} color={colors.primary} />
          <AppText weight="semibold" style={styles.actionText}>Open</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Track at ${site.shortName}`}
          onPress={() => onTrackOffer(product)}
          style={({ pressed }) => [styles.offerAction, pressed && styles.pressed]}
        >
          <Plus size={15} color={colors.primary} />
          <AppText weight="semibold" style={styles.actionText}>Track here</AppText>
        </Pressable>
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.md
  },
  heading: {
    fontSize: 18,
    lineHeight: 24
  },
  intro: {
    fontSize: 13,
    lineHeight: 18
  },
  copy: {
    fontSize: 14,
    lineHeight: 20
  },
  flex: {
    flex: 1,
    minWidth: 0
  },
  referenceCard: {
    gap: spacing.sm
  },
  referenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  referenceTitle: {
    fontSize: 14,
    lineHeight: 19
  },
  referencePrice: {
    fontSize: 18,
    lineHeight: 24
  },
  metaText: {
    fontSize: 12,
    lineHeight: 17
  },
  caveatCopy: {
    fontSize: 12,
    lineHeight: 17
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: layoutMetrics.touchTarget
  },
  errorNote: {
    color: colors.amber,
    fontSize: 13,
    lineHeight: 18
  },
  noteText: {
    fontSize: 12,
    lineHeight: 17
  },
  summaryCard: {
    gap: 3,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  summaryGood: {
    backgroundColor: colors.greenSoft,
    borderColor: colors.greenSoft
  },
  summaryWarning: {
    backgroundColor: colors.amberSoft,
    borderColor: colors.amberSoft
  },
  summaryNeutral: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border
  },
  goodText: {
    color: colors.green,
    fontSize: 14,
    lineHeight: 19
  },
  warningText: {
    color: colors.amber,
    fontSize: 14,
    lineHeight: 19
  },
  summaryTitle: {
    fontSize: 14,
    lineHeight: 19
  },
  summaryDetail: {
    fontSize: 12,
    lineHeight: 17
  },
  offerList: {
    gap: spacing.md
  },
  offerCard: {
    gap: 6
  },
  offerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md
  },
  offerIdentity: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  storeName: {
    fontSize: 15,
    lineHeight: 20
  },
  availability: {
    fontSize: 12,
    lineHeight: 16
  },
  availabilityInStock: {
    color: colors.green
  },
  availabilityOutOfStock: {
    color: colors.amber
  },
  availabilityUnknown: {
    color: colors.textMuted
  },
  offerPrice: {
    fontSize: 17,
    lineHeight: 23
  },
  offerTitle: {
    fontSize: 12,
    lineHeight: 17
  },
  offerStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm
  },
  samePrice: {
    fontSize: 12,
    lineHeight: 17
  },
  offerActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 2
  },
  offerAction: {
    flex: 1,
    minHeight: layoutMetrics.touchTarget,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10
  },
  actionText: {
    color: colors.primary,
    fontSize: 13
  },
  pressed: {
    opacity: 0.82
  },
  freshness: {
    fontSize: 12,
    lineHeight: 17
  },
  footer: {
    gap: spacing.sm
  },
  checkButton: {
    minHeight: layoutMetrics.touchTarget
  }
});
