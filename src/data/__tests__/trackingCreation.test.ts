jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { createTrackedProductIfMissing, deleteAllLocalData, listActivityEvents, listSnapshots, listTrackedProducts, recordSuccessfulCheck } from '../database';
import { saveTracking } from '../../domain/tracking';
import type { ProductDraft } from '../../domain/types';

const draft: ProductDraft = {
  sourceUrl: 'https://www.noon.com/shoe', checkPreference: 'daily', alertMode: 'price_drop',
  parsed: { siteKey: 'noon', canonicalUrl: 'https://www.noon.com/shoe', title: 'Shoe', priceMinor: 10000, currency: 'AED', availability: 'in_stock' }
};

describe('atomic tracker creation', () => {
  beforeEach(async () => { await deleteAllLocalData(); });

  it('creates only one tracker, snapshot and activity when the same product is saved together', async () => {
    const outcomes = await Promise.all([createTrackedProductIfMissing(draft), createTrackedProductIfMissing(draft)]);
    expect(outcomes.map((outcome) => outcome.kind)).toEqual(['created', 'existing']);
    const products = await listTrackedProducts();
    expect(products).toHaveLength(1);
    expect(await listSnapshots(products[0].id)).toHaveLength(1);
    expect(await listActivityEvents()).toHaveLength(1);
  });

  it('allows different source options of the same product and reuses an exact option', async () => {
    const option = (id: string): ProductDraft => ({ ...draft, variant: { id, label: id, attributes: [{ name: 'Size', value: id }] } });
    const outcomes = await Promise.all(['42', '44', '42'].map((id) => createTrackedProductIfMissing(option(id))));
    expect(outcomes.map((outcome) => outcome.kind)).toEqual(['created', 'created', 'existing']);
    expect(await listTrackedProducts()).toHaveLength(2);
  });

  it('persists and deduplicates an option supplied by the parsed product', async () => {
    const variant = { id: '42', label: 'Size: 42', attributes: [{ name: 'Size', value: '42' }] };
    const input = { ...draft, parsed: { ...draft.parsed, selectedVariant: variant } };
    const outcomes = await Promise.all([createTrackedProductIfMissing(input), createTrackedProductIfMissing(input)]);
    expect(outcomes.map((outcome) => outcome.kind)).toEqual(['created', 'existing']);
    expect((await listTrackedProducts())[0].variant).toEqual(variant);
  });

  it('keeps a new unavailable Salomon size price-free until that exact size restocks', async () => {
    const url = 'https://salomongcc.com/products/shoe';
    const variant = { id: 'source-43', label: 'Size: 43', attributes: [{ name: 'Size', value: '43' }] };
    const input: ProductDraft = {
      ...draft, sourceUrl: url, variant, restockAlertEnabled: true,
      parsed: { ...draft.parsed, siteKey: 'salomon_gcc', canonicalUrl: url,
        variants: [{ ...variant, availability: 'out_of_stock', priceMinor: 45500 }] }
    };
    expect((await saveTracking(input)).kind).toBe('created');
    expect((await saveTracking(input)).kind).toBe('existing');
    const [tracked] = await listTrackedProducts();
    expect(tracked).toEqual(expect.objectContaining({ variant, lastAvailability: 'out_of_stock', restockAlertEnabled: true }));
    expect(tracked.currentPriceMinor).toBeUndefined();
    expect((await listSnapshots(tracked.id))[0].priceMinor).toBeUndefined();
    expect(await listActivityEvents()).toHaveLength(0);

    await recordSuccessfulCheck(tracked, { ...input.parsed, selectedVariant: variant, availability: 'in_stock', priceMinor: 44000 }, 'background');
    expect((await listTrackedProducts())[0]).toEqual(expect.objectContaining({
      variant, currentPriceMinor: 44000, lastAvailability: 'in_stock'
    }));
  });
});
