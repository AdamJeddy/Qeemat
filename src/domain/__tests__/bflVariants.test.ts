import { fetchAndParseProduct, parseProductHtml } from '../parser';
import { toVariantSelection } from '../variants';
import { fetchPageHtmlViaWebView } from '../webViewFetcher';

jest.mock('../webViewFetcher', () => ({ fetchPageHtmlViaWebView: jest.fn().mockResolvedValue(null) }));
const url = 'https://www.brandsforless.com/en-ae/running-shoes/2078248/p/';
const page = (sizes: string) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'Running shoes', image: 'https://f.bflcdn.com/shoe.jpg', offers: { url, price: 159, priceCurrency: 'AED', availability: 'https://schema.org/InStock' } })}</script><div id="product-detail"><div class="expiry_details_content_container">EU</div><ul class="size_list position-relative">${sizes}</ul></div>`;
const mobilePage = (sizes: string) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'Running shoes', image: 'https://f.bflcdn.com/shoe.jpg', offers: { url, price: 159, priceCurrency: 'AED', availability: 'https://schema.org/InStock' } })}</script><div id="product-detail"><div class="expiry_details_content_container">EU</div><div class="mobile_size_list"><ul>${sizes}</ul></div><div class="multiSizeTabsContent"><div class="tab-pane active"><div class="mobile_size_list"><ul>${sizes}</ul></div></div><div class="tab-pane"><div class="mobile_size_list"><ul>${sizes}</ul></div></div></div><ul class="size_list"><li class="size_not_available not_clickable"><div class="circle-radio-wrapper"><span class="size_label">47.5</span></div></li></ul></div>`;

describe('current BFL size choices', () => {
  beforeEach(() => { (fetchPageHtmlViaWebView as jest.Mock).mockReset().mockResolvedValue(null); });
  it('uses the native browser before any non-browser HTTP request for BFL', async () => {
    const original = globalThis.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 403, url, text: async () => '' });
    globalThis.fetch = fetchMock;
    (fetchPageHtmlViaWebView as jest.Mock).mockResolvedValueOnce(page('<li class="size_item">42</li>'));
    try {
      expect(await fetchAndParseProduct(url)).toEqual({ ok: true, product: expect.objectContaining({ priceMinor: 15900, variants: expect.any(Array) }) });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally { globalThis.fetch = original; }
  });
  it('does not follow a blocked native browser check with a non-browser request', async () => {
    const original = globalThis.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200, url, text: async () => page('<li class="size_item">42</li>') });
    globalThis.fetch = fetchMock;
    (fetchPageHtmlViaWebView as jest.Mock).mockResolvedValueOnce('<html><title>Just a moment...</title>Cloudflare challenge</html>');
    try {
      expect(await fetchAndParseProduct(url)).toEqual({ ok: false, code: 'blocked', message: 'The website blocked this check.' });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally { globalThis.fetch = original; }
  });
  it('parses the mobile BFL markup returned by the Android WebView instead of dropping the product', async () => {
    const original = globalThis.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ ok: false, status: 403, url, text: async () => 'blocked' });
    globalThis.fetch = fetchMock;
    (fetchPageHtmlViaWebView as jest.Mock).mockResolvedValueOnce(mobilePage('<li class="size_item small_stock">44.5</li>'));
    try {
      const result = await fetchAndParseProduct(url);
      expect(result).toEqual({ ok: true, product: expect.objectContaining({
        title: 'Running shoes',
        priceMinor: 15900,
        variants: expect.arrayContaining([expect.objectContaining({ label: 'EU 44.5', availability: 'in_stock', priceMinor: 15900 })])
      }) });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally { globalThis.fetch = original; }
  });
  it('deduplicates mobile sizing tabs and keeps unavailable mobile sizes', () => {
    const html = mobilePage('<li class="size_item small_stock">44.5</li><li class="size_item size_not_available">47.5</li><li class="size_item size_not_available">47.5</li>');
    const parsed = parseProductHtml('brands_for_less', url, html)!;
    expect(parsed.variants?.map((variant) => ({ label: variant.label, availability: variant.availability, priceMinor: variant.priceMinor }))).toEqual([
      { label: 'EU 44.5', availability: 'in_stock', priceMinor: 15900 },
      { label: 'EU 47.5', availability: 'out_of_stock', priceMinor: undefined }
    ]);
  });
  it('reads desktop-style size labels when the compact size items are absent', () => {
    const html = page('<li class="size_not_available not_clickable"><div class="circle-radio-wrapper"><span class="size_label">44.5</span></div></li><li><div class="circle-radio-wrapper"><span class="size_label">46</span><p>2 left</p></div></li>');
    const parsed = parseProductHtml('brands_for_less', url, html)!;
    expect(parsed.variants?.map((variant) => ({ label: variant.label, availability: variant.availability }))).toEqual([
      { label: 'EU 44.5', availability: 'out_of_stock' },
      { label: 'EU 46', availability: 'in_stock' }
    ]);
  });
  it('does not accept preloaded metadata before BFL size controls have rendered', async () => {
    const original = globalThis.fetch;
    const shell = page('').split('<div id="product-detail">')[0] + '<div id="root"><header>Storefront</header></div>';
    globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, url, text: async () => shell });
    (fetchPageHtmlViaWebView as jest.Mock).mockResolvedValueOnce(page('<li class="size_item">42</li>'));
    try { expect(await fetchAndParseProduct(url)).toEqual({ ok: true, product: expect.objectContaining({ variants: expect.any(Array) }) }); }
    finally { globalThis.fetch = original; }
  });
  it('loads a rendered BFL product when HTTP only returns the storefront shell', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, url, text: async () => '<html><head><meta property="og:title" content="Running shoes"></head><body><div id="root"><header>Storefront</header></div></body></html>' });
    (fetchPageHtmlViaWebView as jest.Mock).mockResolvedValueOnce(page('<li class="size_item">42</li>'));
    try { expect(await fetchAndParseProduct(url)).toEqual({ ok: true, product: expect.objectContaining({ priceMinor: 15900, variants: expect.any(Array) }) }); }
    finally { globalThis.fetch = original; }
  });
  it('does not mistake a normal Turnstile widget for a blocked product page', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, url, text: async () => page('<li class="size_item">42</li>') + '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"></script>' });
    try { expect(await fetchAndParseProduct(url)).toEqual({ ok: true, product: expect.objectContaining({ priceMinor: 15900, variants: expect.any(Array) }) }); }
    finally { globalThis.fetch = original; }
  });
  it('requires a source-proven size and keeps its identity when the list is reordered', () => {
    const first = parseProductHtml('brands_for_less', url, page('<li class="size_item d-inline-block">42</li><li class="size_item d-inline-block">42.5<p class="size_quantity">3 left</p></li>'))!;
    expect(first.variants).toHaveLength(2);
    const chosen = first.variants![1];
    expect(chosen).toEqual(expect.objectContaining({ attributes: [{ name: 'Size (EU)', value: '42.5' }], priceMinor: 15900, availability: 'in_stock' }));
    const selection = toVariantSelection(chosen);
    expect(parseProductHtml('brands_for_less', url, page('<li class="size_item">42.5</li><li class="size_item">42</li>'), selection)).toEqual(expect.objectContaining({ selectedVariant: selection, priceMinor: 15900 }));
    expect(parseProductHtml('brands_for_less', url, page('<li class="size_item">42</li>'), selection)?.selectedVariant).toBeUndefined();
  });
  it('does not guess a page-level choice when a size selector has unrecognized markup', () => {
    expect(parseProductHtml('brands_for_less', url, page('<li class="size_item"><strong>Unknown option</strong></li>'))).toBeUndefined();
  });
});
