import {
  normalizeWatchedLinkUrl,
  parseWatchedLinkHtml
} from '../watchedLinks';

// @ts-ignore - Node built-ins are available in the Jest environment.
import * as fs from 'fs';
// @ts-ignore - Node built-ins are available in the Jest environment.
import * as path from 'path';
declare const __dirname: string;

const FIXTURE_DIR = path.resolve(__dirname, 'fixtures', 'watchedLists');
const observedAt = '2026-12-16T10:00:00.000Z';

function fixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURE_DIR, name), 'utf8');
}

function linkFor(rawUrl: string) {
  const validation = normalizeWatchedLinkUrl(rawUrl);
  if (!validation.ok) { throw new Error(`${rawUrl}: ${validation.message}`); }
  return { id: validation.id, url: validation.url, label: validation.label, siteKey: validation.siteKey };
}

describe('watched-list fixtures captured from Android WebView', () => {
  it('parses the Centrepoint JSON-LD listing captured through the WebView', () => {
    const link = linkFor('https://www.centrepointstores.com/ae/en/c/women-shoes');
    const products = parseWatchedLinkHtml(fixture('centrepoint_uae-category.html'), link, observedAt);
    expect(products).toHaveLength(6);
    expect(products[0]).toEqual(expect.objectContaining({
      id: 'centrepoint_uae:https://www.centrepointstores.com/ae/en/buy-carmela-women-panelled-leather-laceup-ankle-sneakers/p/162442BROWN',
      title: 'Carmela Women Panelled Leather Lace-Up Ankle Sneakers',
      brand: 'Carmela',
      priceMinor: 20600,
      currency: 'AED'
    }));
  });

  it('parses H&M listing and search markup captured through the WebView', () => {
    const listing = linkFor('https://ae.hm.com/en/shop-women/shop-product/dresses');
    const dresses = parseWatchedLinkHtml(fixture('hm_uae-category.html'), listing, observedAt);
    expect(dresses).toHaveLength(6);
    expect(dresses[0]).toEqual(expect.objectContaining({
      title: 'Satin cape dress',
      priceMinor: 32900,
      url: 'https://ae.hm.com/en/buy-satin-cape-dress-dark-brown-paisley-pattern'
    }));

    const search = linkFor('https://ae.hm.com/en/search?q=shoes');
    const matches = parseWatchedLinkHtml(fixture('hm_uae-search.html'), search, observedAt);
    expect(matches).toHaveLength(2);
    expect(matches[0]).toEqual(expect.objectContaining({ title: 'Trainers', priceMinor: 19900 }));
  });

  it('parses the Zara listing captured through the WebView', () => {
    const link = linkFor('https://www.zara.com/ae/en/woman-dresses-l1066.html');
    const products = parseWatchedLinkHtml(fixture('zara_uae-category.html'), link, observedAt);
    expect(products).toHaveLength(7);
    expect(products[0]).toEqual(expect.objectContaining({
      title: 'SATIN CUT-OUT MINI DRESS',
      priceMinor: 19900,
      url: 'https://www.zara.com/ae/en/satin-cut-out-mini-dress-p07812332.html'
    }));
  });

  it('parses Sephora rendered category tiles through the rendered-markup fallback', () => {
    const link = linkFor('https://www.sephora.me/ae-en/shop/makeup/C302');
    const products = parseWatchedLinkHtml(fixture('sephora_uae-rendered-category.html'), link, observedAt);
    expect(products).toHaveLength(6);
    expect(products[0]).toEqual(expect.objectContaining({
      id: 'sephora_uae:P10064918',
      title: 'Shiny Lip Duo',
      priceMinor: 16300,
      url: 'https://www.sephora.me/ae-en/p/shiny-lip-duo/P10064918'
    }));
  });

  it('parses the user-provided Centrepoint men new-arrivals and filtered examples', () => {
    const newArrivals = linkFor('https://www.centrepointstores.com/ae/en/c/men-newarrivals');
    const arrivals = parseWatchedLinkHtml(fixture('centrepoint_uae-men-newarrivals.html'), newArrivals, observedAt);
    expect(arrivals).toHaveLength(6);
    expect(arrivals[0]).toEqual(expect.objectContaining({ title: 'Kappa Puffer Jacket with Hood', priceMinor: 13900, currency: 'AED' }));

    const filtered = linkFor('https://www.centrepointstores.com/ae/en/c/men?q=%3Aindex%3Arecent-products&price=,200&range=2,629');
    const filteredProducts = parseWatchedLinkHtml(fixture('centrepoint_uae-men-filtered.html'), filtered, observedAt);
    expect(filteredProducts).toHaveLength(6);
    expect(filteredProducts[0]).toEqual(expect.objectContaining({ title: 'Splash Iconic Leather-Look Jacket with Flap Pockets', priceMinor: 19900 }));
    expect(filteredProducts.every((product) => (product.priceMinor ?? 0) <= 20000)).toBe(true);
  });

  it('parses the user-provided Zara men new-in example with its v1 parameter', () => {
    const link = linkFor('https://www.zara.com/ae/en/man-new-in-l711.html?v1=2627676');
    expect(link.url).toBe('https://www.zara.com/ae/en/man-new-in-l711.html?v1=2627676');
    const products = parseWatchedLinkHtml(fixture('zara_uae-man-new.html'), link, observedAt);
    expect(products).toHaveLength(5);
    expect(products[0]).toEqual(expect.objectContaining({
      title: 'LEATHER EFFECT JACKET WITH COMBINED COLLAR',
      priceMinor: 44900,
      url: 'https://www.zara.com/ae/en/leather-effect-combined-collar-jacket-p03548102.html'
    }));
  });
});
