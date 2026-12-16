import { saveTracking } from '../tracking';
import { fetchTheDealVariantForSaving } from '../parser';
import { createTrackedProductIfMissing } from '../../data/database';
import type { ParsedProduct, ProductDraft, ProductVariant, TrackedProduct } from '../types';

jest.mock('../parser', () => ({ fetchTheDealVariantForSaving: jest.fn() }));
jest.mock('../../data/database', () => ({ createTrackedProductIfMissing: jest.fn() }));

const create = createTrackedProductIfMissing as jest.Mock;
const verify = fetchTheDealVariantForSaving as jest.Mock;
const option: ProductVariant = {
  id: 'source-size-42', label: 'Size: 42', attributes: [{ name: 'Size', value: '42' }],
  url: 'https://www.thedealoutlet.com/ae-en/shoe.html?size=42',
  priceMinor: 12000, currency: 'AED', availability: 'in_stock', imageUrl: 'https://images.example/42.jpg'
};

function draft(parsed: Partial<ParsedProduct> = {}): ProductDraft {
  const canonicalUrl = parsed.canonicalUrl ?? (parsed.siteKey === 'the_deal'
    ? 'https://www.thedealoutlet.com/ae-en/shoe.html' : 'https://www.noon.com/shoe');
  return {
    parsed: {
      siteKey: 'noon', canonicalUrl, title: 'Running shoe',
      priceMinor: 10000, currency: 'AED', availability: 'in_stock', ...parsed
    },
    sourceUrl: canonicalUrl, checkPreference: 'daily', alertMode: 'price_drop',
    minimumPriceDropMinor: 1000, restockAlertEnabled: false, folder: 'Running'
  };
}

describe('saveTracking', () => {
  beforeEach(() => {
    create.mockReset().mockResolvedValue({ kind: 'created', id: 10 });
    verify.mockReset();
  });

  it.each(['created', 'existing'] as const)('returns the atomic %s outcome for a page-level tracker', async (kind) => {
    const input = draft();
    const product: TrackedProduct = {
      id: 10, url: input.sourceUrl, canonicalUrl: input.parsed.canonicalUrl, title: input.parsed.title,
      siteKey: 'noon', currency: 'AED', checkPreference: 'daily', alertMode: 'price_drop', isActive: true,
      createdAt: '2026-12-05T00:00:00Z', updatedAt: '2026-12-05T00:00:00Z'
    };
    const outcome = kind === 'created' ? { kind, id: 10 } : { kind, product };
    create.mockResolvedValueOnce(outcome);
    const phase = jest.fn();

    expect(await saveTracking(input, phase)).toEqual(outcome);
    expect(create).toHaveBeenCalledWith(input);
    expect(verify).not.toHaveBeenCalled();
    expect(phase).toHaveBeenLastCalledWith('saving');
  });

  it.each(['missing', 'unavailable', 'unknown'] as const)('rejects a %s required source option before saving', async (selection) => {
    const input = draft({ siteKey: 'the_deal', variants: [option] });
    if (selection === 'unavailable') {
      input.parsed.variants = [{ ...option, availability: 'out_of_stock' }];
      input.variant = option;
    } else if (selection === 'unknown') {
      input.variant = { ...option, id: 'not-an-advertised-source-option' };
    }

    expect(await saveTracking(input)).toEqual({ kind: 'error', message: expect.any(String) });
    expect(create).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });

  it('verifies the exact Deal option and preserves page metadata and tracking preferences', async () => {
    const input = draft({
      siteKey: 'the_deal', canonicalUrl: 'https://www.thedealoutlet.com/ae-en/shoe.html', variants: [option],
      sourceMetadata: { brand: 'Source brand', categoryPath: ['Shoes'], attributes: { material: 'Mesh' } }
    });
    input.variant = option;
    const verified: ParsedProduct = {
      ...input.parsed, selectedVariant: option, priceMinor: 12000, imageUrl: option.imageUrl,
      sourceMetadata: { attributes: { fit: 'Regular' } }
    };
    verify.mockResolvedValueOnce({ ok: true, product: verified });
    const phase = jest.fn();

    expect(await saveTracking(input, phase)).toEqual({ kind: 'created', id: 10 });
    expect(verify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Running shoe' }), expect.objectContaining({ id: option.id, url: option.url }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      sourceUrl: input.sourceUrl, variant: expect.objectContaining({ id: option.id, url: option.url }),
      minimumPriceDropMinor: 1000, restockAlertEnabled: false, folder: 'Running',
      parsed: expect.objectContaining({
        title: 'Running shoe', priceMinor: 12000, imageUrl: option.imageUrl,
        sourceMetadata: expect.objectContaining({ brand: 'Source brand', categoryPath: ['Shoes'], attributes: { material: 'Mesh', fit: 'Regular' } })
      })
    }));
    expect(phase.mock.calls.map(([value]) => value)).toEqual(['verifying', 'saving']);
  });

  it.each([undefined, 12000])('saves an out-of-stock Salomon size without using its advertised price (%s)', async (priceMinor) => {
    const unavailable = { ...option, availability: 'out_of_stock' as const, priceMinor };
    const input = draft({ siteKey: 'salomon_gcc', variants: [unavailable] });
    input.variant = option;
    input.restockAlertEnabled = true;

    expect(await saveTracking(input)).toEqual({ kind: 'created', id: 10 });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      restockAlertEnabled: true,
      variant: expect.objectContaining({ id: option.id }),
      parsed: expect.objectContaining({ availability: 'out_of_stock', priceMinor: undefined })
    }));
    expect(verify).not.toHaveBeenCalled();
  });

  it('rejects an unadvertised Salomon size even when another out-of-stock size is present', async () => {
    const input = draft({ siteKey: 'salomon_gcc', variants: [{ ...option, availability: 'out_of_stock' }] });
    input.variant = { ...option, id: 'missing-size' };
    expect(await saveTracking(input)).toEqual({ kind: 'error', message: expect.any(String) });
    expect(create).not.toHaveBeenCalled();
  });

  it('returns a retailer verification failure without creating a tracker', async () => {
    const input = draft({ siteKey: 'the_deal', variants: [option] });
    input.variant = option;
    verify.mockResolvedValueOnce({ ok: false, code: 'price_not_found', message: 'Could not confirm this option price.' });

    expect(await saveTracking(input)).toEqual({ kind: 'error', message: 'Could not confirm this option price.' });
    expect(create).not.toHaveBeenCalled();
  });

  it('saves authoritative source option details with the friendly display label', async () => {
    const input = draft({ variants: [{ ...option, priceBasis: 'pack:2pcs' }] });
    input.variant = { ...option, label: '42' };
    await saveTracking(input);
    expect(verify).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      variant: expect.objectContaining({ id: option.id, label: '42', url: option.url }),
      parsed: expect.objectContaining({ priceMinor: option.priceMinor, imageUrl: option.imageUrl, priceBasis: 'pack:2pcs' })
    }));
  });

  it.each(['verification', 'storage'] as const)('returns a recoverable error after a thrown %s failure and allows retry', async (failure) => {
    const input = draft(failure === 'verification' ? { siteKey: 'the_deal', variants: [option], selectedVariant: option } : {});
    if (failure === 'verification') {
      input.variant = option;
      verify.mockRejectedValueOnce(new Error('Request interrupted')).mockResolvedValue({ ok: true, product: input.parsed });
    } else {
      create.mockRejectedValueOnce(new Error('Storage unavailable'));
    }

    const failed = await saveTracking(input);
    expect(failed).toEqual({ kind: 'error', message: expect.any(String) });
    if (failed.kind === 'error') { expect(failed.message.length).toBeGreaterThan(0); }
    expect(await saveTracking(input)).toEqual({ kind: 'created', id: 10 });
  });
});
