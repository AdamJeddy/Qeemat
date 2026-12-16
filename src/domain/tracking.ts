import { createTrackedProductIfMissing, CreateTrackingResult } from '../data/database';
import { fetchTheDealVariantForSaving } from './parser';
import { mergeProductMetadata } from './productMetadata';
import { canTrackOutOfStockVariants, toVariantSelection } from './variants';
import type { ProductDraft } from './types';

export type TrackingPhase = 'verifying' | 'saving';
export type TrackingResult = CreateTrackingResult | { kind: 'error'; message: string };
export type TrackingSaveState = { phase: 'idle' } | { phase: TrackingPhase } | { phase: 'settled'; result: TrackingResult };

/** Shared save boundary for Add and Explore; duplicate detection and insertion are atomic. */
export async function saveTracking(draft: ProductDraft, onPhase?: (phase: TrackingPhase) => void): Promise<TrackingResult> {
  try {
    let parsed = draft.parsed;
    let selection = draft.variant ?? parsed.selectedVariant;
    if (parsed.variants?.length) {
      const variant = parsed.variants.find((option) => option.id === selection?.id &&
        (canTrackOutOfStockVariants(parsed.siteKey) || option.availability !== 'out_of_stock'));
      if (!variant) { return { kind: 'error', message: 'Select a product option available for tracking.' }; }
      selection = { ...toVariantSelection(variant), label: selection?.label ?? variant.label };
      parsed = { ...parsed, selectedVariant: selection, priceMinor: variant.availability === 'out_of_stock' ? undefined : variant.priceMinor,
        rawPriceText: variant.availability === 'out_of_stock' ? undefined : parsed.rawPriceText,
        currency: variant.currency ?? parsed.currency, availability: variant.availability,
        imageUrl: variant.imageUrl ?? parsed.imageUrl, sku: variant.sku ?? parsed.sku,
        priceBasis: variant.priceBasis ?? parsed.priceBasis };
    }
    if (parsed.siteKey === 'the_deal' && selection) {
      onPhase?.('verifying');
      const verified = await fetchTheDealVariantForSaving(parsed, selection);
      if (!verified.ok) { return { kind: 'error', message: verified.message }; }
      parsed = { ...verified.product, title: parsed.title, selectedVariant: selection,
        sourceMetadata: mergeProductMetadata(parsed.sourceMetadata, verified.product.sourceMetadata) };
    }
    onPhase?.('saving');
    return await createTrackedProductIfMissing({ ...draft, parsed, ...(selection ? { variant: selection } : {}) });
  } catch {
    return { kind: 'error', message: 'Could not save this product. Please try again.' };
  }
}
