import * as amazonShortLinks from '../amazonShortLinks';
import { findTrackingMatches } from '../duplicates';
import { fetchAndParseProduct } from '../parser';
import { detectSupportedSite } from '../sites';
import { TrackedProduct } from '../types';

jest.mock('../webViewFetcher', () => ({
  fetchPageHtmlViaWebView: jest.fn()
}));

const originalFetch = globalThis.fetch;
const shortLink = 'https://amzn.eu/d/0hxB9ge3';
const directUrl =
  'https://www.amazon.ae/LG-34U640B-B-Professional-Computer-UltraWide/dp/B0GR7QW7MM/ref=pd_vtp_d_sccl_2_2/524-5176028-4171346?pd_rd_w=OQ7o6&content-id=amzn1.sym.c643858b-4de7-4a21-bd93-ea83b89f5deb&psc=1';
const productUrl = 'https://www.amazon.ae/dp/B0GR7QW7MM';
const amazonProductHtml = `
  <html>
    <head><link rel="canonical" href="${productUrl}" /></head>
    <body>
      <span id="productTitle">LG UltraWide Monitor</span>
      <div id="corePriceDisplay_desktop_feature_div">
        <span class="a-price priceToPay"><span class="a-offscreen">AED 1,999.00</span></span>
      </div>
      <div id="availability"><span class="primary-availability-message">In Stock</span></div>
    </body>
  </html>
`;

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
});

it('detects amzn.eu short links as Amazon links', () => {
  expect(detectSupportedSite(shortLink)?.key).toBe('amazon_ae');
  expect(detectSupportedSite('https://www.amzn.eu/d/0hxB9ge3')?.key).toBe('amazon_ae');
  expect(detectSupportedSite('https://lookalike.amzn.eu/d/0hxB9ge3')).toBeUndefined();
});

it('resolves a short link before fetching and keeps the same identity as the direct link', async () => {
  const resolveSpy = jest.spyOn(amazonShortLinks, 'resolveAmazonShortLink').mockResolvedValue({
    ok: true,
    url: productUrl
  });
  const fetchMock = jest.fn(async () => ({
    ok: true,
    status: 200,
    url: `${productUrl}?th=1&psc=1`,
    text: async () => amazonProductHtml
  }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;

  const shortResult = await fetchAndParseProduct(shortLink);
  expect(resolveSpy).toHaveBeenCalledWith(shortLink);
  expect(fetchMock).toHaveBeenCalledWith(`${productUrl}?th=1&psc=1`, expect.any(Object));
  expect(shortResult).toMatchObject({
    ok: true,
    product: {
      siteKey: 'amazon_ae',
      canonicalUrl: productUrl,
      title: 'LG UltraWide Monitor',
      sku: 'B0GR7QW7MM',
      priceMinor: 199900,
      currency: 'AED',
      availability: 'in_stock'
    }
  });

  resolveSpy.mockClear();
  const directResult = await fetchAndParseProduct(directUrl);
  expect(resolveSpy).not.toHaveBeenCalled();
  expect(directResult).toMatchObject({
    ok: true,
    product: { canonicalUrl: productUrl, sku: 'B0GR7QW7MM' }
  });
  if (!shortResult.ok || !directResult.ok) {
    throw new Error('Expected both parses to succeed.');
  }
  const tracked = {
    id: 1,
    siteKey: 'amazon_ae',
    title: directResult.product.title,
    url: directUrl,
    canonicalUrl: directResult.product.canonicalUrl
  } as TrackedProduct;
  expect(findTrackingMatches(shortResult.product, [tracked]).exact).toBe(tracked);
});

it('surfaces a short-link resolution error without fetching the product page', async () => {
  jest.spyOn(amazonShortLinks, 'resolveAmazonShortLink').mockResolvedValue({
    ok: false,
    code: 'unsupported_page',
    message: 'This Amazon short link leads to an Amazon marketplace that Qeemat does not support.'
  });
  const fetchMock = jest.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;

  await expect(fetchAndParseProduct('https://amzn.eu/d/unsupported')).resolves.toEqual({
    ok: false,
    code: 'unsupported_page',
    message: 'This Amazon short link leads to an Amazon marketplace that Qeemat does not support.'
  });
  expect(fetchMock).not.toHaveBeenCalled();
});
