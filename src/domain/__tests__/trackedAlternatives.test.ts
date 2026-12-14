import {
  buildTrackedSearchQuery,
  evaluateMatchedAlternatives,
  evaluateTrackedAlternatives,
  isOptionSpecificVariant,
  matchTrackedAlternatives,
  resolveTrackedBrand,
  summarizeTrackedSearchCoverage
} from '../trackedAlternatives';
import { buildListingIdentity, groupDiscoveryProducts, identitiesMatch } from '../discoveryGroups';
import { buildSearchRequests, matchesProductSearch } from '../discoverySearch';
import type { DiscoveryProduct, SiteKey, TrackedProduct } from '../types';

const OBSERVED_AT = '2026-12-14T08:00:00.000Z';
const PEGASUS = 'Nike Air Zoom Pegasus 41 Running Shoes';

function listing(siteKey: SiteKey, overrides: Partial<DiscoveryProduct> = {}): DiscoveryProduct {
  const id = overrides.id ?? `${siteKey}-pegasus`;
  return {
    id,
    siteKey,
    category: 'footwear',
    brand: 'Nike',
    title: PEGASUS,
    url: `https://www.${siteKey.replace(/_/g, '')}.com/products/${id}`,
    priceMinor: 39900,
    currency: 'AED',
    availability: 'in_stock',
    observedAt: OBSERVED_AT,
    ...overrides
  };
}

function tracked(overrides: Partial<TrackedProduct> = {}): TrackedProduct {
  return {
    id: 1,
    url: 'https://www.noon.com/uae-en/pegasus-41/p/PEGASUS',
    canonicalUrl: 'https://www.noon.com/uae-en/pegasus-41/p/PEGASUS',
    siteKey: 'noon',
    title: PEGASUS,
    brand: 'Nike',
    currency: 'AED',
    currentPriceMinor: 41900,
    lastAvailability: 'in_stock',
    lastErrorCode: 'ok',
    alertMode: 'price_drop',
    checkPreference: 'daily',
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-14T00:00:00.000Z',
    ...overrides
  };
}

describe('tracked-product search query', () => {
  it('keeps brand, model and capacity words while dropping marketing noise', () => {
    expect(buildTrackedSearchQuery({ title: PEGASUS, brand: 'Nike' })).toBe('Nike zoom pegasus 41');
    expect(buildTrackedSearchQuery({ title: "Nike Air Force 1 '07 Men's Shoes", brand: 'Nike' })).toBe('Nike air force 1 7');
    expect(buildTrackedSearchQuery({ title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple' })).toBe('Apple 16 pro 128gb');
    expect(buildTrackedSearchQuery({ title: 'Dior Sauvage EDP 100ml', brand: 'Dior' })).toBe('Dior sauvage 100ml');
    expect(buildTrackedSearchQuery({ title: 'Sony WH-1000XM5', brand: 'Sony' })).toBe('Sony wh 1000xm5');
    expect(buildTrackedSearchQuery({ title: 'Adidas Samba OG Shoes', brand: 'Adidas' })).toBe('Adidas samba og shoes');
  });

  it('produces queries that the existing search tokenizer accepts for the same product', () => {
    const nike = listing('amazon_ae', { title: "Nike Air Zoom Pegasus 41 Men's Running Shoes - Black" });
    const apple = listing('amazon_ae', { title: 'Apple iPhone 16 Pro 128 GB', brand: 'Apple' });
    const dior = listing('amazon_ae', { title: 'Dior Sauvage Eau de Parfum 100ml', brand: 'Dior' });
    expect(matchesProductSearch(nike, 'Nike zoom pegasus 41')).toBe(true);
    expect(matchesProductSearch(apple, 'Apple 16 pro 128gb')).toBe(true);
    expect(matchesProductSearch(dior, 'Dior sauvage 100ml')).toBe(true);
  });

  it('uses the leading brand word when the tracker has no brand and omits ambiguous short titles', () => {
    expect(buildTrackedSearchQuery({ title: PEGASUS })).toBe('zoom pegasus 41');
    expect(buildTrackedSearchQuery({ title: 'Shoes', brand: 'Nike' })).toBeUndefined();
    expect(buildTrackedSearchQuery({ title: 'Nike Running Shoes', brand: 'Nike' })).toBeUndefined();
    expect(buildTrackedSearchQuery({ title: '  ', brand: 'Nike' })).toBeUndefined();
  });

  it('uses the product metadata brand when the tracker has no top-level brand', () => {
    expect(resolveTrackedBrand({ sourceMetadata: { brand: 'Dior' } })).toBe('Dior');
    expect(resolveTrackedBrand({ brand: 'Other brands', sourceMetadata: { brand: 'Nike' } })).toBe('Nike');
    expect(resolveTrackedBrand({ brand: 'Other brands' })).toBeUndefined();
    expect(buildTrackedSearchQuery({ title: 'Dior Sauvage EDP 100ml', sourceMetadata: { brand: 'Dior' } })).toBe('Dior sauvage 100ml');
  });

  it('handles short brand spellings and caps very long queries', () => {
    expect(buildTrackedSearchQuery({ title: 'H&M Cotton T-Shirt', brand: 'H&M' })).toBe('H&M cotton t shirt');
    const long = buildTrackedSearchQuery({
      title: 'Acme Supercalifragilistic Extraordinary Limited Edition Premium Collector Series Widget 9000',
      brand: 'Acme'
    });
    expect(long).toBeDefined();
    expect(long!.length).toBeLessThanOrEqual(120);
    expect(long!.toLowerCase()).toContain('acme');
  });
});

describe('grouping-identity parity', () => {
  const parityCases: { name: string; left: DiscoveryProduct; right: DiscoveryProduct; expected: boolean }[] = [
    {
      name: 'same product differently worded',
      left: listing('noon', { title: PEGASUS, id: 'a' }),
      right: listing('amazon_ae', { title: "Nike Air Zoom Pegasus 41 Men's Running Shoes", id: 'b' }),
      expected: true
    },
    {
      name: 'different numeric models',
      left: listing('noon', { title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple iPhone 15 Pro 128GB', brand: 'Apple', id: 'b' }),
      expected: false
    },
    {
      name: 'different storage',
      left: listing('noon', { title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple iPhone 16 Pro 256GB', brand: 'Apple', id: 'b' }),
      expected: false
    },
    {
      name: 'different model qualifiers',
      left: listing('noon', { title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple iPhone 16 Pro Max 128GB', brand: 'Apple', id: 'b' }),
      expected: false
    },
    {
      name: 'different brands with identical titles',
      left: listing('noon', { title: PEGASUS, brand: 'Nike', id: 'a' }),
      right: listing('amazon_ae', { title: PEGASUS, brand: 'Adidas', id: 'b' }),
      expected: false
    },
    {
      name: 'compatible brand extension',
      left: listing('noon', { title: 'Adidas Samba OG Shoes', brand: 'Adidas', id: 'a' }),
      right: listing('amazon_ae', { title: 'adidas originals Samba OG Shoes', brand: 'adidas originals', id: 'b' }),
      expected: true
    },
    {
      name: 'retailer-appended model code',
      left: listing('amazon_ae', { title: 'Sony WH-1000XM5 Wireless Noise Canceling Headphones', brand: 'Sony', id: 'a' }),
      right: listing('centrepoint_uae', { title: 'Sony True Wireless Over Ear Headphone|WH1000XM5B165935990', brand: 'Sony', id: 'b' }),
      expected: true
    },
    {
      name: 'marketing title versus typed listing',
      left: listing('noon', { title: 'Apple AirPods Pro 2 Wireless Earbuds, Bluetooth Headphones, Active Noise Cancellation', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple AirPods Pro 2nd Generation With USB-C MagSafe Case', brand: 'Apple', id: 'b' }),
      expected: true
    },
    {
      name: 'inferred leading brand on an unknown-brand card',
      left: listing('noon', { title: 'Apple AirPods Pro 3 Wireless Earbuds, Active Noise Cancellation', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple AirPods Pro 3 Wireless Earbuds, Active Noise Cancellation, H2 Chip, USB-C', brand: 'Other brands', id: 'b' }),
      expected: true
    },
    {
      name: 'accessory title does not gain the inferred brand',
      left: listing('noon', { title: 'Apple AirPods Pro 3 Wireless Earbuds, Active Noise Cancellation', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Case for Apple AirPods Pro 3 Protective Cover', brand: 'Other brands', id: 'b' }),
      expected: false
    },
    {
      name: 'identical unknown-brand titles with a distinctive signature',
      left: listing('noon', { title: 'Mystery Widget 3000', brand: 'Other brands', id: 'a' }),
      right: listing('amazon_ae', { title: 'Mystery Widget 3000', brand: 'Other brands', id: 'b' }),
      expected: true
    },
    {
      name: 'fragrance concentrations stay apart',
      left: listing('noon', { title: 'Dior Sauvage Eau de Parfum 100ml', brand: 'Dior', id: 'a' }),
      right: listing('amazon_ae', { title: 'Dior Sauvage EDT 100ml', brand: 'Dior', id: 'b' }),
      expected: false
    },
    {
      name: 'generic running shoes without a model token stay apart',
      left: listing('noon', { title: 'Nike Running Shoes', id: 'a' }),
      right: listing('amazon_ae', { title: 'Nike Running Shoes for Men', id: 'b' }),
      expected: false
    },
    {
      name: 'colour words do not block the same product',
      left: listing('noon', { title: 'Adidas Samba OG Shoes - White', brand: 'Adidas', id: 'a' }),
      right: listing('amazon_ae', { title: 'Adidas Samba OG Shoes - Black', brand: 'Adidas', id: 'b' }),
      expected: true
    },
    {
      name: 'decimal quantities stay apart',
      left: listing('noon', { title: 'Acme Hydrating Face Serum 1.5 ml', brand: 'Acme', id: 'a' }),
      right: listing('amazon_ae', { title: 'Acme Hydrating Face Serum 2.5 ml', brand: 'Acme', id: 'b' }),
      expected: false
    }
  ];

  it.each(parityCases)('matches grouping identity for $name', ({ left, right, expected }) => {
    const groups = groupDiscoveryProducts([left, right]);
    const grouped = groups.length === 1;
    const identity = identitiesMatch(buildListingIdentity(left), buildListingIdentity(right));
    expect(grouped).toBe(expected);
    expect(identity).toBe(expected);
    expect(identitiesMatch(buildListingIdentity(right), buildListingIdentity(left))).toBe(expected);
  });
});

describe('tracked-product matching', () => {
  it('matches the same product at other stores and excludes the tracked store', () => {
    const products = [
      listing('noon', { id: 'own' }),
      listing('amazon_ae', { id: 'amazon', title: "Nike Air Zoom Pegasus 41 Men's Running Shoes", priceMinor: 37900 }),
      listing('sun_sand_sports', { id: 'sss', priceMinor: 40900 }),
      listing('amazon_ae', { id: 'unrelated', title: 'Nike Air Force 1 07 Shoes', priceMinor: 20000 })
    ];
    const matches = matchTrackedAlternatives(tracked(), products);
    expect(matches.map((item) => item.id)).toEqual(['amazon', 'sss']);

    // Own store is never a comparable "other place", even for a URL match.
    expect(matchTrackedAlternatives(tracked(), [listing('noon', { id: 'own', url: tracked().canonicalUrl })])).toEqual([]);
  });

  it('deduplicates repeated observations of the same listing', () => {
    const first = listing('amazon_ae', { id: 'amazon' });
    const duplicate = listing('amazon_ae', { id: 'amazon', title: "Nike Air Zoom Pegasus 41 Men's Shoes" });
    expect(matchTrackedAlternatives(tracked(), [first, duplicate])).toEqual([first]);
  });

  it('leaves different models, capacities, qualifiers and brands unmatched', () => {
    const products = [
      listing('amazon_ae', { id: 'iphone-15', title: 'Apple iPhone 15 Pro 128GB', brand: 'Apple' }),
      listing('amazon_ae', { id: 'iphone-256', title: 'Apple iPhone 16 Pro 256GB', brand: 'Apple' }),
      listing('amazon_ae', { id: 'iphone-max', title: 'Apple iPhone 16 Pro Max 128GB', brand: 'Apple' }),
      listing('amazon_ae', { id: 'other-brand', title: 'Apple iPhone 16 Pro 128GB', brand: 'Samsung' })
    ];
    const apple = tracked({ title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple', siteKey: 'noon', currentPriceMinor: 450000, priceBasis: undefined });
    expect(matchTrackedAlternatives(apple, products)).toEqual([]);
  });

  it('matches a brandless tracker through leading-brand inference and source metadata', () => {
    const products = [listing('amazon_ae', { id: 'amazon', title: PEGASUS, brand: 'Nike' })];
    expect(matchTrackedAlternatives(tracked({ brand: undefined, sourceMetadata: { brand: 'Nike' } }), products)).toHaveLength(1);
    expect(matchTrackedAlternatives(tracked({ brand: 'Other brands' }), products)).toHaveLength(1);
    expect(matchTrackedAlternatives(tracked({ brand: undefined, title: PEGASUS }), products)).toHaveLength(1);
    // Without a brand field, the title must still lead with the retailer's brand word.
    expect(matchTrackedAlternatives(tracked({ brand: 'Other brands', title: 'Air Zoom Pegasus 41 Running Shoes' }), products)).toEqual([]);
  });

  it('tolerates malformed listings and inputs', () => {
    expect(matchTrackedAlternatives(tracked(), [null as unknown as DiscoveryProduct, {} as DiscoveryProduct, listing('amazon_ae')])).toHaveLength(1);
    expect(matchTrackedAlternatives(tracked({ title: '' }), [listing('amazon_ae')])).toEqual([]);
  });
});

describe('tracked price comparison', () => {
  it('claims cheaper elsewhere only for an in-stock single price in the same currency and basis', () => {
    const evaluation = evaluateTrackedAlternatives(tracked(), [
      listing('amazon_ae', { id: 'amazon', priceMinor: 37900 }),
      listing('sun_sand_sports', { id: 'sss', priceMinor: 40900 }),
      listing('carrefour_uae', { id: 'carrefour', priceMinor: 41900 })
    ]);

    expect(evaluation.reference).toMatchObject({ claimable: true, priceMinor: 41900, currency: 'AED' });
    expect(evaluation.offers.map((offer) => [offer.product.siteKey, offer.priceDeltaMinor])).toEqual([
      ['amazon_ae', -4000],
      ['sun_sand_sports', -1000],
      ['carrefour_uae', 0]
    ]);
    expect(evaluation.summary).toMatchObject({
      kind: 'cheaper-elsewhere',
      savingMinor: 4000,
      comparedOfferCount: 3,
      matchedOfferCount: 3,
      notComparableOfferCount: 0
    });
    expect(evaluation.summary.lowestOffer?.product.siteKey).toBe('amazon_ae');
  });

  it('reports same price and tracked-lowest outcomes without a saving', () => {
    const same = evaluateTrackedAlternatives(tracked(), [listing('amazon_ae', { id: 'amazon', priceMinor: 41900 })]);
    expect(same.summary).toMatchObject({ kind: 'same-price', comparedOfferCount: 1, matchedOfferCount: 1 });
    expect(same.summary.savingMinor).toBeUndefined();
    expect(same.offers[0].priceDeltaMinor).toBe(0);

    const lowest = evaluateTrackedAlternatives(tracked(), [
      listing('amazon_ae', { id: 'amazon', priceMinor: 43900 }),
      listing('sun_sand_sports', { id: 'sss', priceMinor: 44900 })
    ]);
    expect(lowest.summary).toMatchObject({ kind: 'tracked-lowest', comparedOfferCount: 2, matchedOfferCount: 2 });
    expect(lowest.summary.savingMinor).toBeUndefined();
    expect(lowest.summary.lowestOffer?.product.siteKey).toBe('amazon_ae');
    expect(lowest.offers.map((offer) => offer.priceDeltaMinor)).toEqual([2000, 3000]);
  });

  it('treats price ranges, out-of-stock, unknown availability, currency and basis as not directly comparable', () => {
    const cases: { product: DiscoveryProduct; reason: string }[] = [
      { product: listing('amazon_ae', { id: 'range', hasPriceRange: true, priceMinor: 30000 }), reason: 'price_range' },
      { product: listing('amazon_ae', { id: 'oos', availability: 'out_of_stock', priceMinor: 30000 }), reason: 'out_of_stock' },
      { product: listing('amazon_ae', { id: 'unknown', availability: 'unknown', priceMinor: 30000 }), reason: 'availability_unconfirmed' },
      { product: listing('amazon_ae', { id: 'usd', currency: 'USD', priceMinor: 30000 }), reason: 'different_currency' }
    ];
    for (const { product, reason } of cases) {
      const evaluation = evaluateTrackedAlternatives(tracked(), [product]);
      expect(evaluation.offers).toHaveLength(1);
      expect(evaluation.offers[0]).toMatchObject({ claimEligible: false, reason });
      expect(evaluation.offers[0].priceDeltaMinor).toBeUndefined();
      expect(evaluation.summary).toMatchObject({ kind: 'not-comparable', comparedOfferCount: 0, matchedOfferCount: 1, notComparableOfferCount: 1 });
    }

    const milkTracked = tracked({
      title: 'Almarai Full Fat Milk 1 L',
      brand: 'Almarai',
      siteKey: 'carrefour_uae',
      currentPriceMinor: 1050,
      priceBasis: 'kg'
    });
    const milkOffer = listing('noon', {
      id: 'milk',
      title: 'Almarai Full Fat Milk 1 L',
      brand: 'Almarai',
      priceMinor: 900,
      priceBasis: undefined
    });
    const milkEvaluation = evaluateTrackedAlternatives(milkTracked, [milkOffer]);
    expect(milkEvaluation.offers[0]).toMatchObject({ claimEligible: false, reason: 'different_basis' });
    expect(milkEvaluation.summary.kind).toBe('not-comparable');
  });

  it('does not let unknown-availability offers support a cheaper claim', () => {
    const evaluation = evaluateTrackedAlternatives(tracked(), [
      listing('amazon_ae', { id: 'unknown-cheap', availability: 'unknown', priceMinor: 35000 }),
      listing('sun_sand_sports', { id: 'in-stock', priceMinor: 37900 })
    ]);
    expect(evaluation.offers.map((offer) => [offer.product.id, offer.claimEligible, offer.reason])).toEqual([
      ['in-stock', true, undefined],
      ['unknown-cheap', false, 'availability_unconfirmed']
    ]);
    expect(evaluation.summary).toMatchObject({
      kind: 'cheaper-elsewhere',
      savingMinor: 4000,
      comparedOfferCount: 1,
      matchedOfferCount: 2,
      notComparableOfferCount: 1
    });
    expect(evaluation.summary.lowestOffer?.product.id).toBe('in-stock');
  });

  it('selects one offer per store, preferring a comparable in-stock offer over a cheaper out-of-stock one', () => {
    const evaluation = evaluateTrackedAlternatives(tracked(), [
      listing('amazon_ae', { id: 'amazon-oos', availability: 'out_of_stock', priceMinor: 30000 }),
      listing('amazon_ae', { id: 'amazon-in-stock', priceMinor: 42000 })
    ]);
    expect(evaluation.offers).toHaveLength(1);
    expect(evaluation.offers[0].product.id).toBe('amazon-in-stock');
    expect(evaluation.offers[0].priceDeltaMinor).toBe(100);
    expect(evaluation.summary).toMatchObject({ kind: 'tracked-lowest', matchedOfferCount: 1 });
  });

  it('blocks directional claims for option-specific variant trackers but keeps rows visible', () => {
    const sizeTracked = tracked({
      variant: { id: 'size-42', label: 'Size 42', attributes: [{ name: 'Size', value: '42' }] }
    });
    expect(isOptionSpecificVariant(sizeTracked.variant)).toBe(true);
    const evaluation = evaluateTrackedAlternatives(sizeTracked, [listing('amazon_ae', { id: 'amazon', priceMinor: 34900 })]);
    expect(evaluation.reference).toMatchObject({ claimable: false, variantSpecific: true, reason: 'variant_specific' });
    expect(evaluation.offers).toHaveLength(1);
    expect(evaluation.offers[0]).toMatchObject({ claimEligible: false, reason: 'tracked_variant' });
    expect(evaluation.offers[0].priceDeltaMinor).toBeUndefined();
    expect(evaluation.summary).toMatchObject({ kind: 'reference-unavailable', comparedOfferCount: 0, matchedOfferCount: 1 });
  });

  it('treats a seller-only Carrefour variant as page-level while protecting real option variants', () => {
    const sellerVariant = { id: 'seller-1', label: 'Sold by Carrefour', attributes: [{ name: 'Seller', value: 'Carrefour' }] };
    expect(isOptionSpecificVariant(sellerVariant)).toBe(false);
    expect(isOptionSpecificVariant({ id: 'x', label: 'Unknown', attributes: [] })).toBe(true);
    expect(isOptionSpecificVariant({ id: 'x', label: 'Colour: Black', attributes: [{ name: 'Color', value: 'Black' }] })).toBe(true);

    const sellerTracked = tracked({
      siteKey: 'carrefour_uae',
      title: 'Almarai Full Fat Milk 1 L',
      brand: 'Almarai',
      currentPriceMinor: 1050,
      priceBasis: 'pack:1x1000ml',
      variant: sellerVariant
    });
    const offer = listing('noon', {
      id: 'milk',
      title: 'Almarai Full Fat Milk 1 L',
      brand: 'Almarai',
      priceMinor: 900,
      priceBasis: 'pack:1x1000ml'
    });
    const evaluation = evaluateTrackedAlternatives(sellerTracked, [offer]);
    expect(evaluation.reference).toMatchObject({ claimable: true, variantSpecific: false });
    expect(evaluation.offers[0]).toMatchObject({ claimEligible: true, priceDeltaMinor: -150 });
    expect(evaluation.summary).toMatchObject({ kind: 'cheaper-elsewhere', savingMinor: 150 });
  });

  it('blocks claims when the tracked reference is out of stock, failed or unpriced, while keeping matched rows', () => {
    const oos = tracked({ lastAvailability: 'out_of_stock' });
    const failed = tracked({ lastErrorCode: 'network_error', lastAvailability: 'in_stock' });
    const unpriced = tracked({ currentPriceMinor: undefined, lastAvailability: 'in_stock' });
    const offer = listing('amazon_ae', { id: 'amazon', priceMinor: 34900 });
    for (const [product, reason] of [[oos, 'out_of_stock'], [failed, 'check_failed'], [unpriced, 'no_price']] as const) {
      const evaluation = evaluateTrackedAlternatives(product, [offer]);
      expect(evaluation.reference).toMatchObject({ claimable: false, reason });
      expect(evaluation.offers).toHaveLength(1);
      expect(evaluation.offers[0]).toMatchObject({ claimEligible: false, reason: 'tracked_reference_unavailable' });
      expect(evaluation.summary).toMatchObject({ kind: 'reference-unavailable', matchedOfferCount: 1, comparedOfferCount: 0 });
      expect(evaluation.summary.savingMinor).toBeUndefined();
    }
  });

  it('reports no-match with no offers when nothing conservatively matches', () => {
    const evaluation = evaluateTrackedAlternatives(tracked(), [listing('amazon_ae', { title: 'Nike Air Force 1 07 Shoes', id: 'other' })]);
    expect(evaluation.offers).toEqual([]);
    expect(evaluation.summary).toEqual({
      kind: 'no-match',
      comparedOfferCount: 0,
      matchedOfferCount: 0,
      notComparableOfferCount: 0
    });
  });

  it('evaluates a pre-matched candidate list without re-running identity matching and tolerates malformed input', () => {
    const candidates = matchTrackedAlternatives(tracked(), [listing('amazon_ae', { id: 'amazon', priceMinor: 37900 })]);
    const evaluation = evaluateMatchedAlternatives(tracked(), [...candidates, null as unknown as DiscoveryProduct]);
    expect(evaluation.summary.kind).toBe('cheaper-elsewhere');
    expect(evaluation.summary.savingMinor).toBe(4000);
    expect(() => evaluateMatchedAlternatives(tracked(), undefined as unknown as DiscoveryProduct[])).not.toThrow();
  });
});

describe('other-store coverage summary', () => {
  const requests = buildSearchRequests('shoes').filter((request) => ['noon', 'ounass', 'amazon_ae', 'sun_sand_sports'].includes(request.siteKey));

  it('counts weighted audience requests as one store and separates verified empty from unavailable', () => {
    const sources = [
      { request: requests.find((request) => request.siteKey === 'noon')!, status: 'ready' as const },
      { request: requests.find((request) => request.siteKey === 'ounass')!, status: 'ready' as const },
      ...requests.filter((request) => request.siteKey === 'ounass').map((request) => ({ request, status: 'unavailable' as const })),
      ...requests.filter((request) => request.siteKey === 'amazon_ae').map((request) => ({ request, status: 'unavailable' as const })),
      { request: requests.find((request) => request.siteKey === 'sun_sand_sports')!, status: 'empty' as const }
    ];
    expect(summarizeTrackedSearchCoverage(requests, sources)).toEqual({
      totalStores: 4,
      checkedStores: 3,
      unavailableStores: ['amazon_ae']
    });
  });

  it('does not count loading stores as checked or unavailable', () => {
    const sources = requests.map((request) => ({ request, status: 'loading' as const }));
    expect(summarizeTrackedSearchCoverage(requests, sources)).toEqual({
      totalStores: 4,
      checkedStores: 0,
      unavailableStores: []
    });
    expect(summarizeTrackedSearchCoverage([], [])).toEqual({ totalStores: 0, checkedStores: 0, unavailableStores: [] });
  });
});
