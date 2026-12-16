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
    expect(buildTrackedSearchQuery({ title: PEGASUS, brand: 'Nike' })).toBe('Nike air zoom pegasus 41');
    expect(buildTrackedSearchQuery({ title: "Nike Air Force 1 '07 Men's Shoes", brand: 'Nike' })).toBe('Nike air force 1 7');
    expect(buildTrackedSearchQuery({ title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple' })).toBe('Apple 16 pro 128gb');
    expect(buildTrackedSearchQuery({ title: 'Dior Sauvage EDP 100ml', brand: 'Dior' })).toBe('Dior sauvage 100ml');
    expect(buildTrackedSearchQuery({ title: 'Sony WH-1000XM5', brand: 'Sony' })).toBe('Sony wh 1000xm5');
    expect(buildTrackedSearchQuery({ title: 'Adidas Samba OG Shoes', brand: 'Adidas' })).toBe('Adidas samba og shoes');
  });

  it('keeps model qualifiers after the first hard token', () => {
    expect(buildTrackedSearchQuery({ title: 'Apple iPhone 16 Pro Max 256GB', brand: 'Apple' })).toBe('Apple 16 pro max 256gb');
    expect(buildTrackedSearchQuery({ title: 'Samsung Galaxy S24 Ultra 256GB', brand: 'Samsung' })).toBe('Samsung galaxy s24 ultra 256gb');
    expect(buildTrackedSearchQuery({ title: 'Google Pixel 9 Pro XL 256GB', brand: 'Google' })).toBe('Google pixel 9 pro xl 256gb');
    expect(buildTrackedSearchQuery({ title: 'Samsung Galaxy S25 Edge', brand: 'Samsung' })).toBe('Samsung galaxy s25 edge');
    expect(buildTrackedSearchQuery({ title: 'Samsung Galaxy S24+', brand: 'Samsung' })).toBe('Samsung galaxy s24 plus');
    expect(buildTrackedSearchQuery({ title: 'Sony WH-1000XM5 Wireless Headphones', brand: 'Sony' })).toBe('Sony wh 1000xm5 wireless');
  });

  it('keeps a leading model word when several words precede the first hard token', () => {
    expect(buildTrackedSearchQuery({
      title: 'Men Fade Nitro Ls Y2k Lace Up Outdoor Shoes, Black',
      brand: 'Puma'
    })).toBe('Puma fade nitro ls y2k');
  });

  it('builds queries for concise official titles instead of treating them as missing detail', () => {
    expect(buildTrackedSearchQuery({ title: 'Apple Pencil Pro', brand: 'Apple' })).toBe('Apple pencil pro');
    expect(buildTrackedSearchQuery({ title: 'Beats Studio Pro', brand: 'Beats' })).toBe('Beats studio pro');
    expect(buildTrackedSearchQuery({ title: 'Nike Dunk Low', brand: 'Nike' })).toBe('Nike dunk low');
    expect(buildTrackedSearchQuery({ title: 'New Balance 550', brand: 'New Balance' })).toBe('New Balance 550');
    expect(buildTrackedSearchQuery({ title: 'Adidas Samba OG', brand: 'Adidas' })).toBe('Adidas samba og');
    expect(buildTrackedSearchQuery({ title: 'Dyson Supersonic', brand: 'Dyson' })).toBe('Dyson supersonic');
    expect(buildTrackedSearchQuery({ title: 'Apple Pencil', brand: 'Apple' })).toBe('Apple pencil');
  });

  it('converts internal decimal quantity tokens into retailer-facing query text', () => {
    expect(buildTrackedSearchQuery({ title: 'Al Ain Water 1.5 L', brand: 'Al Ain' })).toBe('Al Ain 1.5l');
    expect(buildTrackedSearchQuery({ title: 'Acme Serum 2.5 ml', brand: 'Acme' })).toBe('Acme 2.5ml');
    expect(buildTrackedSearchQuery({ title: 'AOC 24P2Q Monitor', brand: 'AOC' })).toBe('AOC 24p2q monitor');
  });

  it('produces queries that the existing search tokenizer accepts for the same product', () => {
    const nike = listing('amazon_ae', { title: "Nike Air Zoom Pegasus 41 Men's Running Shoes - Black" });
    const apple = listing('amazon_ae', { title: 'Apple iPhone 16 Pro 128 GB', brand: 'Apple' });
    const dior = listing('amazon_ae', { title: 'Dior Sauvage Eau de Parfum 100ml', brand: 'Dior' });
    const pencil = listing('amazon_ae', { title: 'Apple Pencil Pro', brand: 'Apple' });
    const balance = listing('amazon_ae', { title: 'New Balance 550 Sneakers', brand: 'New Balance' });
    const water = listing('amazon_ae', { title: 'Al Ain Water 1.5 L', brand: 'Al Ain' });
    expect(matchesProductSearch(nike, 'Nike air zoom pegasus 41')).toBe(true);
    expect(matchesProductSearch(apple, 'Apple 16 pro 128gb')).toBe(true);
    expect(matchesProductSearch(dior, 'Dior sauvage 100ml')).toBe(true);
    expect(matchesProductSearch(pencil, 'Apple pencil pro')).toBe(true);
    expect(matchesProductSearch(balance, 'New Balance 550')).toBe(true);
    expect(matchesProductSearch(water, buildTrackedSearchQuery({ title: 'Al Ain Water 1.5 L', brand: 'Al Ain' })!)).toBe(true);
  });

  it('uses the leading brand word when the tracker has no brand and omits ambiguous short titles', () => {
    expect(buildTrackedSearchQuery({ title: PEGASUS })).toBe('air zoom pegasus 41');
    expect(buildTrackedSearchQuery({ title: 'Shoes', brand: 'Nike' })).toBeUndefined();
    expect(buildTrackedSearchQuery({ title: 'Nike Running Shoes', brand: 'Nike' })).toBe('Nike running shoes');
    expect(buildTrackedSearchQuery({ title: 'Nike Air', brand: 'Nike' })).toBeUndefined();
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
    },
    {
      name: 'equivalent litre and millilitre pack sizes match',
      left: listing('noon', { title: 'Almarai Full Fat Milk 1 L', brand: 'Almarai', id: 'a' }),
      right: listing('amazon_ae', { title: 'Almarai Full Fat Milk 1000 ml', brand: 'Almarai', id: 'b' }),
      expected: true
    },
    {
      name: 'different pack sizes stay apart',
      left: listing('noon', { title: 'Almarai Full Fat Milk 1 L', brand: 'Almarai', id: 'a' }),
      right: listing('amazon_ae', { title: 'Almarai Full Fat Milk 500 ml', brand: 'Almarai', id: 'b' }),
      expected: false
    },
    {
      name: 'Apple Watch with a bundled sport band is still the watch',
      left: listing('noon', { title: 'Apple Watch Series 10 46mm GPS', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple Watch Series 10 46mm GPS with Sport Band', brand: 'Apple', id: 'b' }),
      expected: true
    },
    {
      name: 'Apple Watch does not match a sport band',
      left: listing('noon', { title: 'Apple Watch Series 10 46mm GPS', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple Watch Series 10 46mm Sport Band', brand: 'Apple', id: 'b' }),
      expected: false
    },
    {
      name: 'Apple Watch does not match a case or screen protector',
      left: listing('noon', { title: 'Apple Watch Series 10 46mm GPS', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Case for Apple Watch Series 10 46mm with Screen Protector', brand: 'Apple', id: 'b' }),
      expected: false
    },
    {
      name: 'Apple Watch sport band does not match the watch',
      left: listing('noon', { title: 'Apple Watch Sport Band 46mm', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple Watch Series 10 46mm GPS', brand: 'Apple', id: 'b' }),
      expected: false
    },
    {
      name: 'Samsung TV does not match a wall mount or stand',
      left: listing('noon', { title: 'Samsung 55 inch Crystal UHD 4K Smart TV', brand: 'Samsung', id: 'a' }),
      right: listing('amazon_ae', { title: 'Samsung 55 inch TV Wall Mount Stand', brand: 'Samsung', id: 'b' }),
      expected: false
    },
    {
      name: 'iPhone does not match a clear case',
      left: listing('noon', { title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple iPhone 16 Pro 128GB Clear Case', brand: 'Apple', id: 'b' }),
      expected: false
    },
    {
      name: 'Nike Pegasus shoes do not match running socks',
      left: listing('noon', { title: PEGASUS, brand: 'Nike', id: 'a' }),
      right: listing('amazon_ae', { title: 'Nike Pegasus 41 Running Socks', brand: 'Nike', id: 'b' }),
      expected: false
    },
    {
      name: 'Nike Pegasus shoes do not match a running hat',
      left: listing('noon', { title: PEGASUS, brand: 'Nike', id: 'a' }),
      right: listing('amazon_ae', { title: 'Nike Pegasus 41 Running Hat', brand: 'Nike', id: 'b' }),
      expected: false
    },
    {
      name: 'AirPods with a MagSafe case stay the same product',
      left: listing('noon', { title: 'Apple AirPods Pro 2', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple AirPods Pro 2 with MagSafe Charging Case (USB-C)', brand: 'Apple', id: 'b' }),
      expected: true
    },
    {
      name: 'both accessory listings can still match each other',
      left: listing('noon', { title: 'Elago Clear designed for AirPods Pro 2 case cover with Strap - Transparent', brand: 'Elago', id: 'a' }),
      right: listing('amazon_ae', { title: 'Elago Clear designed for AirPods Pro 2 case cover with Strap - Lavender', brand: 'Elago', id: 'b' }),
      expected: true
    },
    {
      name: 'exact Sony WH-1000XM5 title',
      left: listing('noon', { title: 'Sony WH-1000XM5', brand: 'Sony', id: 'a' }),
      right: listing('amazon_ae', { title: 'Sony WH-1000XM5', brand: 'Sony', id: 'b' }),
      expected: true
    },
    {
      name: 'concise Sony title versus a longer retailer title',
      left: listing('noon', { title: 'Sony WH-1000XM5', brand: 'Sony', id: 'a' }),
      right: listing('amazon_ae', { title: 'Sony WH-1000XM5 Wireless Noise Canceling Headphones', brand: 'Sony', id: 'b' }),
      expected: true
    },
    {
      name: 'exact Apple Pencil Pro title',
      left: listing('noon', { title: 'Apple Pencil Pro', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple Pencil Pro', brand: 'Apple', id: 'b' }),
      expected: true
    },
    {
      name: 'concise Apple Pencil title versus a longer accessory title',
      left: listing('noon', { title: 'Apple Pencil Pro', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple Pencil Pro Stylus', brand: 'Apple', id: 'b' }),
      expected: true
    },
    {
      name: 'Apple Pencil Pro does not match a case for the pencil',
      left: listing('noon', { title: 'Apple Pencil Pro', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple Pencil Pro Case', brand: 'Apple', id: 'b' }),
      expected: false
    },
    {
      name: 'Apple Watch Sport Band does not match a case for the band',
      left: listing('noon', { title: 'Apple Watch Sport Band 46mm', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple Watch Sport Band 46mm Case', brand: 'Apple', id: 'b' }),
      expected: false
    },
    {
      name: 'exact New Balance 550 title',
      left: listing('noon', { title: 'New Balance 550', brand: 'New Balance', id: 'a' }),
      right: listing('amazon_ae', { title: 'New Balance 550', brand: 'New Balance', id: 'b' }),
      expected: true
    },
    {
      name: 'concise New Balance 550 title versus a longer retailer title',
      left: listing('noon', { title: 'New Balance 550', brand: 'New Balance', id: 'a' }),
      right: listing('amazon_ae', { title: 'New Balance 550 Sneakers', brand: 'New Balance', id: 'b' }),
      expected: true
    },
    {
      name: 'exact Dyson Supersonic title',
      left: listing('noon', { title: 'Dyson Supersonic', brand: 'Dyson', id: 'a' }),
      right: listing('amazon_ae', { title: 'Dyson Supersonic', brand: 'Dyson', id: 'b' }),
      expected: true
    },
    {
      name: 'concise Dyson Supersonic title versus a longer retailer title',
      left: listing('noon', { title: 'Dyson Supersonic', brand: 'Dyson', id: 'a' }),
      right: listing('amazon_ae', { title: 'Dyson Supersonic Hair Dryer', brand: 'Dyson', id: 'b' }),
      expected: true
    },
    {
      name: 'Apple Pencil does not match Apple Pencil USB-C',
      left: listing('noon', { title: 'Apple Pencil', brand: 'Apple', id: 'a' }),
      right: listing('amazon_ae', { title: 'Apple Pencil USB-C', brand: 'Apple', id: 'b' }),
      expected: false
    },
    {
      name: 'Dyson Supersonic does not match Dyson Supersonic Nural Hair Dryer',
      left: listing('noon', { title: 'Dyson Supersonic', brand: 'Dyson', id: 'a' }),
      right: listing('amazon_ae', { title: 'Dyson Supersonic Nural Hair Dryer', brand: 'Dyson', id: 'b' }),
      expected: false
    },
    {
      name: 'exact Beats Studio Pro title',
      left: listing('noon', { title: 'Beats Studio Pro', brand: 'Beats', id: 'a' }),
      right: listing('amazon_ae', { title: 'Beats Studio Pro', brand: 'Beats', id: 'b' }),
      expected: true
    },
    {
      name: 'concise Nike Dunk Low title versus a longer retailer title',
      left: listing('noon', { title: 'Nike Dunk Low', brand: 'Nike', id: 'a' }),
      right: listing('amazon_ae', { title: 'Nike Dunk Low Shoes', brand: 'Nike', id: 'b' }),
      expected: true
    },
    {
      name: 'concise Adidas Samba OG title versus a longer retailer title',
      left: listing('noon', { title: 'Adidas Samba OG', brand: 'Adidas', id: 'a' }),
      right: listing('amazon_ae', { title: 'Adidas Samba OG Shoes', brand: 'Adidas', id: 'b' }),
      expected: true
    },
    {
      name: 'Pixel 9 Pro XL stays apart from Pixel 9 Pro',
      left: listing('noon', { title: 'Google Pixel 9 Pro XL 256GB', brand: 'Google', id: 'a' }),
      right: listing('amazon_ae', { title: 'Google Pixel 9 Pro 256GB', brand: 'Google', id: 'b' }),
      expected: false
    },
    {
      name: 'Galaxy S25 Edge stays apart from Galaxy S25',
      left: listing('noon', { title: 'Samsung Galaxy S25 Edge 256GB', brand: 'Samsung', id: 'a' }),
      right: listing('amazon_ae', { title: 'Samsung Galaxy S25 256GB', brand: 'Samsung', id: 'b' }),
      expected: false
    },
    {
      name: 'Galaxy S24+ matches Galaxy S24 Plus',
      left: listing('noon', { title: 'Samsung Galaxy S24+ 256GB', brand: 'Samsung', id: 'a' }),
      right: listing('amazon_ae', { title: 'Samsung Galaxy S24 Plus 256GB', brand: 'Samsung', id: 'b' }),
      expected: true
    },
    {
      name: 'Galaxy S24+ stays apart from Galaxy S24',
      left: listing('noon', { title: 'Samsung Galaxy S24+ 256GB', brand: 'Samsung', id: 'a' }),
      right: listing('amazon_ae', { title: 'Samsung Galaxy S24 256GB', brand: 'Samsung', id: 'b' }),
      expected: false
    },
    {
      name: 'Nike Air Force 1 Low stays apart from Nike Air Force 1 Mid',
      left: listing('noon', { title: 'Nike Air Force 1 Low', brand: 'Nike', id: 'a' }),
      right: listing('amazon_ae', { title: 'Nike Air Force 1 Mid', brand: 'Nike', id: 'b' }),
      expected: false
    },
    {
      name: 'Nike Dunk Low stays apart from Nike Dunk Low Retro',
      left: listing('noon', { title: 'Nike Dunk Low', brand: 'Nike', id: 'a' }),
      right: listing('amazon_ae', { title: 'Nike Dunk Low Retro', brand: 'Nike', id: 'b' }),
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

  it('rejects accessory and related listings for device trackers', () => {
    const watch = tracked({ title: 'Apple Watch Series 10 46mm GPS', brand: 'Apple', siteKey: 'noon', currentPriceMinor: 199900 });
    const iphone = tracked({ title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple', siteKey: 'noon', currentPriceMinor: 449900 });
    const tv = tracked({ title: 'Samsung 55 inch Crystal UHD 4K Smart TV', brand: 'Samsung', siteKey: 'noon', currentPriceMinor: 199900 });
    expect(matchTrackedAlternatives(watch, [
      listing('amazon_ae', { id: 'watch', title: 'Apple Watch Series 10 46mm GPS', brand: 'Apple', priceMinor: 189900 }),
      listing('amazon_ae', { id: 'watch-band', title: 'Apple Watch Series 10 46mm Sport Band', brand: 'Apple' }),
      listing('amazon_ae', { id: 'watch-case', title: 'Case for Apple Watch Series 10 46mm', brand: 'Apple' }),
      listing('amazon_ae', { id: 'watch-protector', title: 'Screen Protector for Apple Watch Series 10 46mm', brand: 'Apple' }),
      listing('amazon_ae', { id: 'watch-bundle', title: 'Apple Watch Series 10 46mm GPS with Sport Band', brand: 'Apple' })
    ]).map((product) => product.id)).toEqual(['watch', 'watch-bundle']);

    expect(matchTrackedAlternatives(iphone, [
      listing('amazon_ae', { id: 'iphone', title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple' }),
      listing('amazon_ae', { id: 'iphone-case', title: 'Apple iPhone 16 Pro 128GB Clear Case', brand: 'Apple' })
    ]).map((product) => product.id)).toEqual(['iphone']);

    expect(matchTrackedAlternatives(tv, [
      listing('amazon_ae', { id: 'tv', title: 'Samsung 55 inch Crystal UHD 4K Smart TV', brand: 'Samsung' }),
      listing('amazon_ae', { id: 'tv-mount', title: 'Samsung 55 inch TV Wall Mount Stand', brand: 'Samsung' }),
      listing('amazon_ae', { id: 'tv-mount-for', title: 'Wall Mount for Samsung 55 inch TV', brand: 'Samsung' })
    ]).map((product) => product.id)).toEqual(['tv']);

    expect(matchTrackedAlternatives(tracked(), [
      listing('amazon_ae', { id: 'pegasus', title: PEGASUS, priceMinor: 37900 }),
      listing('amazon_ae', { id: 'socks', title: 'Nike Pegasus 41 Running Socks' }),
      listing('amazon_ae', { id: 'hat', title: 'Nike Pegasus 41 Running Hat' })
    ]).map((product) => product.id)).toEqual(['pegasus']);
  });

  it('matches a lace-up shoe tracker against listings that omit the closure wording', () => {
    const puma = tracked({
      siteKey: 'brands_for_less',
      title: 'Men Fade Nitro Ls Y2k Lace Up Outdoor Shoes, Black',
      brand: 'Puma',
      currentPriceMinor: 28900,
      url: 'https://www.brandsforless.com/en-ae/men-fade-nitro-ls-y2k-lace-up-outdoor-shoes-black/2094948/p/',
      canonicalUrl: 'https://www.brandsforless.com/en-ae/men-fade-nitro-ls-y2k-lace-up-outdoor-shoes-black/2094948/p/'
    });
    const products = [
      listing('namshi', { id: 'namshi', title: 'Fade Nitro Ls Y2K', brand: 'Puma', priceMinor: 29900 }),
      listing('puma_uae', { id: 'puma', title: 'Fade LS Y2K Sneakers Unisex', brand: 'Puma', priceMinor: 29900 }),
      listing('amazon_ae', { id: 'amazon', title: 'Fade Nitro™ Y2K Shoes', brand: 'PUMA', priceMinor: 56476 }),
      listing('amazon_ae', { id: 'other', title: 'Puma Velocity Nitro 3 Running Shoes', brand: 'Puma', priceMinor: 34900 })
    ];
    expect(matchTrackedAlternatives(puma, products).map((product) => product.id)).toEqual(['namshi', 'puma', 'amazon']);
  });

  it('matches a plain shoe tracker against a listing that adds Lace Up', () => {
    expect(matchTrackedAlternatives(tracked(), [
      listing('amazon_ae', { id: 'lace-up', title: 'Nike Air Zoom Pegasus 41 Lace Up Running Shoes' })
    ]).map((product) => product.id)).toEqual(['lace-up']);
  });

  it('does not match an accessory tracker against the main device and still matches the accessory itself', () => {
    const band = tracked({ title: 'Apple Watch Sport Band 46mm', brand: 'Apple', siteKey: 'noon', currentPriceMinor: 19900 });
    expect(matchTrackedAlternatives(band, [
      listing('amazon_ae', { id: 'band', title: 'Apple Watch Sport Band 46mm', brand: 'Apple', priceMinor: 18900 }),
      listing('amazon_ae', { id: 'watch', title: 'Apple Watch Series 10 46mm GPS', brand: 'Apple', priceMinor: 199900 })
    ]).map((product) => product.id)).toEqual(['band']);

    const airpods = tracked({ title: 'Apple AirPods Pro 2', brand: 'Apple', siteKey: 'noon', currentPriceMinor: 69900 });
    expect(matchTrackedAlternatives(airpods, [
      listing('amazon_ae', { id: 'airpods-case-bundle', title: 'Apple AirPods Pro 2 with MagSafe Charging Case (USB-C)', brand: 'Apple', priceMinor: 64900 }),
      listing('amazon_ae', { id: 'airpods-case', title: 'Apple AirPods Pro 2 Silicone Case Cover', brand: 'Apple', priceMinor: 3900 })
    ]).map((product) => product.id)).toEqual(['airpods-case-bundle']);
  });

  it('matches concise official titles and their longer retailer titles', () => {
    const sony = tracked({ title: 'Sony WH-1000XM5', brand: 'Sony', siteKey: 'noon', currentPriceMinor: 129900 });
    expect(matchTrackedAlternatives(sony, [
      listing('amazon_ae', { id: 'sony-exact', title: 'Sony WH-1000XM5', brand: 'Sony', priceMinor: 119900 }),
      listing('amazon_ae', { id: 'sony-long', title: 'Sony WH-1000XM5 Wireless Noise Canceling Headphones', brand: 'Sony', priceMinor: 124900 }),
      listing('amazon_ae', { id: 'sony-old', title: 'Sony WH-1000XM4 Wireless Noise Canceling Headphones', brand: 'Sony', priceMinor: 99900 })
    ]).map((product) => product.id)).toEqual(['sony-exact', 'sony-long']);

    const pencil = tracked({ title: 'Apple Pencil Pro', brand: 'Apple', siteKey: 'noon', currentPriceMinor: 49900 });
    expect(matchTrackedAlternatives(pencil, [
      listing('amazon_ae', { id: 'pencil-exact', title: 'Apple Pencil Pro', brand: 'Apple', priceMinor: 44900 }),
      listing('amazon_ae', { id: 'pencil-stylus', title: 'Apple Pencil Pro Stylus', brand: 'Apple', priceMinor: 45900 }),
      listing('amazon_ae', { id: 'pencil-base', title: 'Apple Pencil', brand: 'Apple', priceMinor: 29900 }),
      listing('amazon_ae', { id: 'pencil-case', title: 'Apple Pencil Pro Case', brand: 'Apple', priceMinor: 1900 })
    ]).map((product) => product.id)).toEqual(['pencil-exact', 'pencil-stylus']);

    const balance = tracked({ title: 'New Balance 550', brand: 'New Balance', siteKey: 'noon', currentPriceMinor: 39900 });
    expect(matchTrackedAlternatives(balance, [
      listing('amazon_ae', { id: 'nb-550', title: 'New Balance 550', brand: 'New Balance', priceMinor: 34900 }),
      listing('amazon_ae', { id: 'nb-550-sneakers', title: 'New Balance 550 Sneakers', brand: 'New Balance', priceMinor: 35900 }),
      listing('amazon_ae', { id: 'nb-530', title: 'New Balance 530 Sneakers', brand: 'New Balance', priceMinor: 29900 })
    ]).map((product) => product.id)).toEqual(['nb-550', 'nb-550-sneakers']);

    const dyson = tracked({ title: 'Dyson Supersonic', brand: 'Dyson', siteKey: 'noon', currentPriceMinor: 179900 });
    expect(matchTrackedAlternatives(dyson, [
      listing('amazon_ae', { id: 'dyson-exact', title: 'Dyson Supersonic', brand: 'Dyson', priceMinor: 169900 }),
      listing('amazon_ae', { id: 'dyson-dryer', title: 'Dyson Supersonic Hair Dryer', brand: 'Dyson', priceMinor: 172900 })
    ]).map((product) => product.id)).toEqual(['dyson-exact', 'dyson-dryer']);

    const dunk = tracked({ title: 'Nike Dunk Low', brand: 'Nike', siteKey: 'noon', currentPriceMinor: 39900 });
    expect(matchTrackedAlternatives(dunk, [
      listing('amazon_ae', { id: 'dunk-shoes', title: 'Nike Dunk Low Shoes', brand: 'Nike', priceMinor: 36900 })
    ]).map((product) => product.id)).toEqual(['dunk-shoes']);

    const samba = tracked({ title: 'Adidas Samba OG', brand: 'Adidas', siteKey: 'noon', currentPriceMinor: 39900 });
    expect(matchTrackedAlternatives(samba, [
      listing('amazon_ae', { id: 'samba-shoes', title: 'Adidas Samba OG Shoes', brand: 'Adidas', priceMinor: 36900 })
    ]).map((product) => product.id)).toEqual(['samba-shoes']);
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
    const unknown = tracked({ lastAvailability: 'unknown' });
    const legacyUnknown = tracked({ lastAvailability: undefined });
    const offer = listing('amazon_ae', { id: 'amazon', priceMinor: 34900 });
    for (const [product, reason] of [
      [oos, 'out_of_stock'],
      [failed, 'check_failed'],
      [unpriced, 'no_price'],
      [unknown, 'availability_unconfirmed'],
      [legacyUnknown, 'availability_unconfirmed']
    ] as const) {
      const evaluation = evaluateTrackedAlternatives(product, [offer]);
      expect(evaluation.reference).toMatchObject({ claimable: false, reason });
      expect(evaluation.offers).toHaveLength(1);
      expect(evaluation.offers[0]).toMatchObject({ claimEligible: false, reason: 'tracked_reference_unavailable' });
      expect(evaluation.summary).toMatchObject({ kind: 'reference-unavailable', matchedOfferCount: 1, comparedOfferCount: 0 });
      expect(evaluation.summary.savingMinor).toBeUndefined();
    }
  });

  it('suppresses claims for saved prices when marked stale', () => {
    const evaluation = evaluateTrackedAlternatives(tracked(), [listing('amazon_ae', { id: 'amazon', priceMinor: 37900 })], { pricesStale: true });
    expect(evaluation.reference).toMatchObject({ claimable: false, reason: 'prices_stale' });
    expect(evaluation.offers).toHaveLength(1);
    expect(evaluation.offers[0]).toMatchObject({ claimEligible: false, reason: 'prices_stale' });
    expect(evaluation.offers[0].priceDeltaMinor).toBeUndefined();
    expect(evaluation.summary.kind).toBe('reference-unavailable');
    expect(evaluation.summary.savingMinor).toBeUndefined();
    // A variant caveat still takes precedence over stale prices.
    const variant = evaluateTrackedAlternatives(
      tracked({ variant: { id: 's', label: 'Size 42', attributes: [{ name: 'Size', value: '42' }] } }),
      [listing('amazon_ae', { id: 'amazon', priceMinor: 37900 })],
      { pricesStale: true }
    );
    expect(variant.reference.reason).toBe('variant_specific');
  });

  it('blocks claims for colour and gender mismatches or unconfirmed fits', () => {
    const black = tracked({
      title: 'Apple iPhone 16 Pro 128GB Black Titanium',
      brand: 'Apple',
      currentPriceMinor: 450000
    });
    const colours = evaluateTrackedAlternatives(black, [
      listing('amazon_ae', { id: 'black', title: 'Apple iPhone 16 Pro 128GB Black Titanium', brand: 'Apple', priceMinor: 420000 }),
      listing('sun_sand_sports', { id: 'white', title: 'Apple iPhone 16 Pro 128GB White Titanium', brand: 'Apple', priceMinor: 410000 }),
      listing('carrefour_uae', { id: 'no-colour', title: 'Apple iPhone 16 Pro 128GB', brand: 'Apple', priceMinor: 400000 })
    ]);
    expect(colours.offers.map((offer) => [offer.product.id, offer.claimEligible, offer.reason])).toEqual([
      ['black', true, undefined],
      ['no-colour', false, 'colour_unconfirmed'],
      ['white', false, 'colour_mismatch']
    ]);
    expect(colours.summary).toMatchObject({
      kind: 'cheaper-elsewhere',
      savingMinor: 30000,
      comparedOfferCount: 1,
      matchedOfferCount: 3,
      notComparableOfferCount: 2
    });
    expect(colours.summary.lowestOffer?.product.id).toBe('black');

    const mens = tracked({
      title: "Nike Air Zoom Pegasus 41 Men's Running Shoes",
      brand: 'Nike',
      currentPriceMinor: 41900
    });
    const genders = evaluateTrackedAlternatives(mens, [
      listing('amazon_ae', { id: 'mens', title: "Nike Air Zoom Pegasus 41 Men's Running Shoes", priceMinor: 37900 }),
      listing('sun_sand_sports', { id: 'womens', title: "Nike Air Zoom Pegasus 41 Women's Running Shoes", priceMinor: 35900 }),
      listing('carrefour_uae', { id: 'unstated', title: 'Nike Air Zoom Pegasus 41 Running Shoes', priceMinor: 34900 })
    ]);
    expect(genders.offers.map((offer) => [offer.product.id, offer.claimEligible, offer.reason])).toEqual([
      ['mens', true, undefined],
      ['unstated', false, 'gender_unconfirmed'],
      ['womens', false, 'gender_mismatch']
    ]);
    expect(genders.summary).toMatchObject({
      kind: 'cheaper-elsewhere',
      savingMinor: 4000,
      comparedOfferCount: 1,
      matchedOfferCount: 3
    });
    expect(genders.summary.lowestOffer?.product.id).toBe('mens');

    // A tracker without explicit colour/gender wording keeps the normal claim.
    const generic = evaluateTrackedAlternatives(tracked(), [
      listing('amazon_ae', { id: 'white-mens', title: "Nike Air Zoom Pegasus 41 Men's Running Shoes - White", priceMinor: 37900 })
    ]);
    expect(generic.offers[0]).toMatchObject({ claimEligible: true, priceDeltaMinor: -4000 });
  });

  it('drops accessory/related candidates even when they arrive from a cached match list', () => {
    const watch = tracked({ title: 'Apple Watch Series 10 46mm GPS', brand: 'Apple', currentPriceMinor: 199900 });
    const candidateWatch = listing('amazon_ae', { id: 'watch', title: 'Apple Watch Series 10 46mm GPS', brand: 'Apple', priceMinor: 189900 });
    const candidateBand = listing('amazon_ae', { id: 'band', title: 'Apple Watch Series 10 46mm Sport Band', brand: 'Apple', priceMinor: 12900 });
    const evaluation = evaluateMatchedAlternatives(watch, [candidateBand, candidateWatch]);
    expect(evaluation.offers.map((offer) => offer.product.id)).toEqual(['watch']);
    expect(evaluation.summary).toMatchObject({ kind: 'cheaper-elsewhere', savingMinor: 10000 });
    expect(evaluateMatchedAlternatives(watch, [candidateBand]).summary.kind).toBe('no-match');

    const pencil = tracked({ title: 'Apple Pencil Pro', brand: 'Apple', currentPriceMinor: 49900 });
    const pencilEvaluation = evaluateMatchedAlternatives(pencil, [
      listing('amazon_ae', { id: 'pencil-case', title: 'Apple Pencil Pro Case', brand: 'Apple', priceMinor: 1900 }),
      listing('amazon_ae', { id: 'pencil', title: 'Apple Pencil Pro', brand: 'Apple', priceMinor: 44900 })
    ]);
    expect(pencilEvaluation.offers.map((offer) => offer.product.id)).toEqual(['pencil']);
    expect(pencilEvaluation.summary).toMatchObject({ kind: 'cheaper-elsewhere', savingMinor: 5000 });
  });

  it('computes claims for concise official titles', () => {
    const sony = tracked({ title: 'Sony WH-1000XM5', brand: 'Sony', currentPriceMinor: 129900 });
    const sonyEvaluation = evaluateTrackedAlternatives(sony, [
      listing('amazon_ae', { id: 'sony', title: 'Sony WH-1000XM5 Wireless Noise Canceling Headphones', brand: 'Sony', priceMinor: 119900 })
    ]);
    expect(sonyEvaluation.offers[0]).toMatchObject({ claimEligible: true, priceDeltaMinor: -10000 });
    expect(sonyEvaluation.summary).toMatchObject({ kind: 'cheaper-elsewhere', savingMinor: 10000 });

    const pencil = tracked({ title: 'Apple Pencil Pro', brand: 'Apple', currentPriceMinor: 49900 });
    const pencilEvaluation = evaluateTrackedAlternatives(pencil, [
      listing('amazon_ae', { id: 'pencil', title: 'Apple Pencil Pro', brand: 'Apple', priceMinor: 44900 })
    ]);
    expect(pencilEvaluation.summary).toMatchObject({ kind: 'cheaper-elsewhere', savingMinor: 5000 });

    const balance = tracked({ title: 'New Balance 550', brand: 'New Balance', currentPriceMinor: 39900 });
    const balanceEvaluation = evaluateTrackedAlternatives(balance, [
      listing('amazon_ae', { id: 'balance', title: 'New Balance 550 Sneakers', brand: 'New Balance', priceMinor: 34900 })
    ]);
    expect(balanceEvaluation.summary).toMatchObject({ kind: 'cheaper-elsewhere', savingMinor: 5000 });
  });

  it('does not claim savings against a different model line in a compact title', () => {
    const pencil = tracked({ title: 'Apple Pencil', brand: 'Apple', currentPriceMinor: 29900 });
    expect(evaluateTrackedAlternatives(pencil, [
      listing('amazon_ae', { id: 'pencil-usbc', title: 'Apple Pencil USB-C', brand: 'Apple', priceMinor: 19900 })
    ]).summary.kind).toBe('no-match');

    const dyson = tracked({ title: 'Dyson Supersonic', brand: 'Dyson', currentPriceMinor: 179900 });
    expect(evaluateTrackedAlternatives(dyson, [
      listing('amazon_ae', { id: 'dyson-nural', title: 'Dyson Supersonic Nural Hair Dryer', brand: 'Dyson', priceMinor: 149900 })
    ]).summary.kind).toBe('no-match');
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

  it('counts weighted audience requests as one store and marks it unavailable if any audience failed', () => {
    const ounass = requests.filter((request) => request.siteKey === 'ounass');
    const sources = [
      { request: requests.find((request) => request.siteKey === 'noon')!, status: 'ready' as const },
      { request: ounass[0], status: 'ready' as const },
      { request: ounass[1], status: 'ready' as const },
      { request: ounass[2], status: 'unavailable' as const },
      ...requests.filter((request) => request.siteKey === 'amazon_ae').map((request) => ({ request, status: 'unavailable' as const })),
      { request: requests.find((request) => request.siteKey === 'sun_sand_sports')!, status: 'empty' as const }
    ];
    expect(summarizeTrackedSearchCoverage(requests, sources)).toEqual({
      totalStores: 4,
      checkedStores: 3,
      unavailableStores: ['amazon_ae', 'ounass']
    });
  });

  it('does not count loading or incomplete snapshots as checked or unavailable', () => {
    const sources = requests.map((request) => ({ request, status: 'loading' as const }));
    expect(summarizeTrackedSearchCoverage(requests, sources)).toEqual({
      totalStores: 4,
      checkedStores: 0,
      unavailableStores: []
    });
    // One ready audience request does not hide the two still-loading audiences.
    const ounass = requests.filter((request) => request.siteKey === 'ounass');
    expect(summarizeTrackedSearchCoverage(requests, [{ request: ounass[0], status: 'ready' }])).toEqual({
      totalStores: 4,
      checkedStores: 0,
      unavailableStores: []
    });
    expect(summarizeTrackedSearchCoverage([], [])).toEqual({ totalStores: 0, checkedStores: 0, unavailableStores: [] });
  });
});
