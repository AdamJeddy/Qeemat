jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('../discoveryCatalog', () => ({
  fetchDiscoveryHtmlViaWebView: jest.fn()
}));

import { fetchDiscoveryHtmlViaWebView } from '../discoveryCatalog';
import {
  WatchedLink,
  WatchedLinkNotification,
  normalizeWatchedLinkUrl
} from '../watchedLinks';
import {
  checkWatchedLink,
  checkWatchedLinkNow,
  checkWatchedLinksInBackground,
  fetchWatchedLinkHtml
} from '../watchedLinksChecker';

const exampleUrl = 'https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes';
const t09 = '2026-12-16T09:00:00.000Z';
const t10 = '2026-12-16T10:00:00.000Z';
const t12 = '2026-12-16T12:00:00.000Z';

const mockWebView = fetchDiscoveryHtmlViaWebView as jest.MockedFunction<typeof fetchDiscoveryHtmlViaWebView>;

function card(id: number, title: string): string {
  return `<a class="hover_view_content" href="/en-ae/shoe/${id}/p/"><div class="content_image"><img src="https://f.bflcdn.com/${id}.jpg" alt="${title}"></div><div class="item_description_wrapper"><h5 class="pdp_brand">Puma</h5><h1 class="product_title">${title}</h1><div class="price_slab"><p class="item_price"><span class="price">AED 159</span></p></div></div></a>`;
}

function listing(...ids: number[]): string {
  return `<html><body><div id="product-listing">${ids.map((id) => card(id, `Shoe ${id}`)).join('')}</div></body></html>`;
}

function makeLink(overrides: Partial<WatchedLink> = {}): WatchedLink {
  const validation = normalizeWatchedLinkUrl(exampleUrl);
  if (!validation.ok) { throw new Error('test link should be valid'); }
  return {
    id: validation.id,
    siteKey: validation.siteKey,
    url: validation.url,
    label: validation.label,
    createdAt: t09,
    knownProductIds: [],
    ignoredProductIds: [],
    products: [],
    newProductIds: [],
    ...overrides
  };
}

function baselineLink(id: string, lastCheckedAt: string): WatchedLink {
  return makeLink({
    id,
    url: `${exampleUrl}&variant=${id}`,
    lastCheckedAt,
    lastSuccessAt: lastCheckedAt,
    knownProductIds: ['brands_for_less:1'],
    products: [{
      id: 'brands_for_less:1',
      title: 'Shoe 1',
      url: 'https://www.brandsforless.com/en-ae/shoe/1/p/',
      brand: 'Puma',
      priceMinor: 15900,
      currency: 'AED',
      firstSeenAt: lastCheckedAt
    }]
  });
}

beforeEach(() => {
  mockWebView.mockReset();
});

describe('watched link fetching', () => {
  it('uses the native browser before HTTP', async () => {
    const webView = jest.fn().mockResolvedValue('<html>native</html>');
    const fetcher = jest.fn();
    await expect(fetchWatchedLinkHtml(exampleUrl, { webView, fetcher })).resolves.toBe('<html>native</html>');
    expect(webView).toHaveBeenCalledWith(exampleUrl);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('keeps WebView-first fetching for a BFL siteKey', async () => {
    const webView = jest.fn().mockResolvedValue('<html>native</html>');
    const fetcher = jest.fn();
    await expect(fetchWatchedLinkHtml(exampleUrl, { siteKey: 'brands_for_less', webView, fetcher })).resolves.toBe('<html>native</html>');
    expect(webView).toHaveBeenCalledWith(exampleUrl);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('falls back to HTTP when the native browser is unavailable or fails', async () => {
    const webView = jest.fn().mockRejectedValue(new Error('no webview'));
    const fetcher = jest.fn().mockResolvedValue({ ok: true, text: async () => '<html>http</html>' });
    await expect(fetchWatchedLinkHtml(exampleUrl, { siteKey: 'brands_for_less', webView, fetcher })).resolves.toBe('<html>http</html>');
    expect(fetcher).toHaveBeenCalledWith(exampleUrl, expect.objectContaining({ headers: expect.any(Object), signal: expect.any(Object) }));
  });

  it('goes straight to HTTP for a non-BFL siteKey', async () => {
    const webView = jest.fn().mockResolvedValue('<html>native</html>');
    const fetcher = jest.fn().mockResolvedValue({ ok: true, text: async () => '<html>http</html>' });
    await expect(fetchWatchedLinkHtml(exampleUrl, { siteKey: 'noon', webView, fetcher })).resolves.toBe('<html>http</html>');
    expect(webView).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledWith(exampleUrl, expect.objectContaining({ headers: expect.any(Object), signal: expect.any(Object) }));
  });

  it('returns null when both fetch paths fail', async () => {
    const webView = jest.fn().mockResolvedValue(null);
    const fetcher = jest.fn().mockRejectedValue(new Error('offline'));
    await expect(fetchWatchedLinkHtml(exampleUrl, { webView, fetcher })).resolves.toBeNull();
  });
});

describe('BFL brand listings', () => {
  const url = 'https://www.brandsforless.com/en-ae/brands/tumi/';
  const brand = makeLink({ url });
  const counted = (total: number, ...ids: number[]) => listing(...ids).replace(
    '<div id="product-listing">',
    `<div id="product-listing"><div class="product_counts">${total} Item</div><span class="category_count pt-2">${total} Items</span>`
  );
  const dependencies = () => ({
    saveLink: jest.fn().mockResolvedValue(undefined),
    recordHistory: jest.fn(),
    recordActivity: jest.fn(),
    notifier: jest.fn().mockResolvedValue(true),
    now: () => t12
  });

  it('saves a complete short brand grid without waiting for a nonexistent next page', async () => {
    const normalized = normalizeWatchedLinkUrl(url);
    expect(normalized).toMatchObject({ ok: true, url });
    mockWebView.mockResolvedValueOnce(counted(1, 1));
    const deps = dependencies();
    const result = await checkWatchedLink(brand, deps);
    expect(mockWebView).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true, firstCheck: true, link: { scanPages: 1, scanTruncated: false } });
    expect(deps.recordActivity).not.toHaveBeenCalled();
    if (!result.ok) { throw new Error(result.message); }
    mockWebView.mockResolvedValueOnce(counted(2, 1)).mockResolvedValueOnce(counted(2, 2));
    const next = await checkWatchedLink(result.link, deps);
    expect(next).toMatchObject({ ok: true, newProducts: [{ id: 'brands_for_less:2' }], link: { scanPages: 2 } });
    expect(deps.recordActivity).toHaveBeenCalledTimes(1);
    expect(mockWebView).toHaveBeenCalledTimes(3);
  });

  it('distinguishes a verified empty grid from an unfinished or blocked one', async () => {
    mockWebView.mockResolvedValueOnce(counted(0));
    expect(await checkWatchedLink(brand, dependencies())).toMatchObject({ ok: true, products: [] });
    for (const html of [
      '<aside>0 items</aside>' + listing(),
      counted(3).replace('3 Item', '0 Item'),
      counted(0) + '<title>Just a moment</title>',
      listing().replace('</div>', '<script>0 items</script></div>')
    ]) {
      mockWebView.mockResolvedValueOnce(html);
      expect(await checkWatchedLink(brand, dependencies())).toMatchObject({ ok: false });
    }
  });

  it.each([['WEBVIEW_TIMEOUT', 'timed out'], ['WEBVIEW_BLOCKED', 'blocked']])(
    'reports %s and keeps the previous successful snapshot',
    async (code, reason) => {
      const previous = { ...baselineLink('brand', t09), url };
      mockWebView.mockRejectedValueOnce({ code });
      const result = await checkWatchedLink(previous, dependencies());
      expect(result).toMatchObject({
        ok: false, message: expect.stringContaining(reason),
        link: { lastSuccessAt: t09, products: previous.products }
      });
    }
  );
});

describe('watched link checks', () => {
  it('uses the default BFL WebView-first fetch when no fetcher is injected', async () => {
    mockWebView.mockResolvedValue(listing(1));
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(makeLink(), {
      saveLink: async (link) => { saves.push(link); },
      now: () => t10
    });
    expect(result).toEqual(expect.objectContaining({ ok: true, firstCheck: true }));
    expect(mockWebView).toHaveBeenCalledWith(exampleUrl);
    expect(saves[0].products).toEqual([
      expect.objectContaining({ id: 'brands_for_less:1', firstSeenAt: t10 })
    ]);
  });

  it('passes the link siteKey when defaulting to fetchWatchedLinkHtml', async () => {
    mockWebView.mockResolvedValue('<html>this WebView response should not be used</html>');
    const originalFetch = globalThis.fetch;
    const noonValidation = normalizeWatchedLinkUrl('https://www.noon.com/uae-en/noon-deals-ae/');
    if (!noonValidation.ok) { throw new Error('noon test link should be valid'); }
    const noonHtml = '<html><body><script>window.x=[{offer_code:"abc", sku:"N12345", name:"Noon Shoe", brand:"Puma", sale_price:159, pdp_url:"/noon-shoe/N12345/p/", image_url:"https://f.nooncdn.com/x.jpg", is_buyable:!0}];</script></body></html>';
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, text: async () => noonHtml });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const saves: WatchedLink[] = [];
    try {
      const result = await checkWatchedLink(makeLink({
        id: noonValidation.id,
        siteKey: noonValidation.siteKey,
        url: noonValidation.url,
        label: noonValidation.label
      }), {
        saveLink: async (link) => { saves.push(link); },
        now: () => t10,
        notifier: jest.fn().mockResolvedValue(true)
      });
      expect(result.ok).toBe(true);
      expect(mockWebView).not.toHaveBeenCalled();
    // Noon search is now paginated: page 2 returns the same mock HTML, so the
    // duplicate-only page ends the scan without adding products.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(noonValidation.url, expect.objectContaining({ headers: expect.any(Object), signal: expect.any(Object) }));
      expect(saves[0].products).toEqual([
        expect.objectContaining({ id: 'noon:N12345', title: 'Noon Shoe', priceMinor: 15900, firstSeenAt: t10 })
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('establishes a baseline without notifying, then flags only newly listed products', async () => {
    const saves: WatchedLink[] = [];
    const notifier = jest.fn().mockResolvedValue(true);
    const fetchHtml = jest.fn().mockResolvedValueOnce(listing(1)).mockResolvedValueOnce(listing(1, 2));
    const dependencies = {
      fetchHtml,
      saveLink: async (link: WatchedLink) => { saves.push(link); },
      now: () => t10,
      notifier
    };

    const first = await checkWatchedLink(makeLink(), dependencies);
    expect(first).toEqual(expect.objectContaining({ ok: true, firstCheck: true, newProducts: [], notified: false }));
    expect(notifier).not.toHaveBeenCalled();
    expect(saves[saves.length - 1]).toEqual(expect.objectContaining({
      knownProductIds: ['brands_for_less:1'],
      newProductIds: []
    }));
    expect(saves[saves.length - 1].products).toEqual([
      expect.objectContaining({ id: 'brands_for_less:1', firstSeenAt: t10 })
    ]);
    expect(first.ok && first.products).toEqual(saves[saves.length - 1].products);

    dependencies.now = () => t12;
    const second = await checkWatchedLink(saves[saves.length - 1], dependencies);
    expect(second).toEqual(expect.objectContaining({
      ok: true,
      firstCheck: false,
      notified: true,
      newProducts: [expect.objectContaining({ id: 'brands_for_less:2', title: 'Shoe 2', firstSeenAt: t12 })]
    }));
    expect(saves[saves.length - 1]).toEqual(expect.objectContaining({
      knownProductIds: ['brands_for_less:1', 'brands_for_less:2'],
      newProductIds: ['brands_for_less:2'],
      newDetectedAt: t12
    }));
    expect(saves[saves.length - 1].products).toEqual([
      expect.objectContaining({ id: 'brands_for_less:1', firstSeenAt: t10 }),
      expect.objectContaining({ id: 'brands_for_less:2', firstSeenAt: t12 })
    ]);
    expect(notifier).toHaveBeenCalledWith({
      title: 'New BFL product',
      message: expect.stringContaining('Shoe 2'),
      notificationId: expect.any(Number),
      watchedListId: expect.any(String)
    } satisfies WatchedLinkNotification);
  });

  it('keeps the previous snapshot and reports a load failure', async () => {
    const previous = baselineLink('bfl-one', t10);
    const saves: WatchedLink[] = [];
    const result = await checkWatchedLink(previous, {
      fetchHtml: jest.fn().mockResolvedValue(null),
      saveLink: async (link) => { saves.push(link); },
      now: () => t12
    });
    expect(result).toEqual(expect.objectContaining({
      ok: false,
      message: 'Could not load the link. Check your connection or try again.',
      link: expect.objectContaining({
        lastSuccessAt: t10,
        lastCheckedAt: t12,
        lastError: 'Could not load the link. Check your connection or try again.',
        products: previous.products,
        knownProductIds: previous.knownProductIds
      })
    }));
    expect(saves).toHaveLength(1);
  });

  it('reports a Cloudflare challenge without overwriting the baseline', async () => {
    const previous = baselineLink('bfl-one', t10);
    const result = await checkWatchedLink(previous, {
      fetchHtml: jest.fn().mockResolvedValue('<html><title>Just a moment...</title>Cloudflare</html>'),
      saveLink: async () => undefined,
      now: () => t12
    });
    expect(result).toEqual(expect.objectContaining({
      ok: false,
      message: expect.stringContaining('Cloudflare challenge'),
      link: expect.objectContaining({
        knownProductIds: ['brands_for_less:1'],
        lastSuccessAt: t10
      })
    }));
  });

  it('checks now without sending a duplicate OS notification while the screen is open', async () => {
    const previous = baselineLink('bfl-one', t10);
    const saves: WatchedLink[] = [];
    const notifier = jest.fn().mockResolvedValue(true);
    const result = await checkWatchedLinkNow('bfl-one', {
      listLinks: async () => [previous],
      fetchHtml: jest.fn().mockResolvedValue(listing(1, 2)),
      saveLink: async (link) => { saves.push(link); },
      now: () => t12,
      notifier
    });
    expect(result).toEqual(expect.objectContaining({ ok: true, notified: false, firstCheck: false }));
    expect(result.ok && result.newProducts.map((product) => product.id)).toEqual(['brands_for_less:2']);
    expect(result.ok && result.newProducts[0].firstSeenAt).toBe(t12);
    expect(notifier).not.toHaveBeenCalled();
    expect((await checkWatchedLinkNow('missing', { listLinks: async () => [] })).ok).toBe(false);
  });

  it('checks the oldest link first in the background and respects the limit', async () => {
    const older = baselineLink('bfl-older', '2026-12-16T08:00:00.000Z');
    const newer = baselineLink('bfl-newer', t10);
    const fetchHtml = jest.fn().mockResolvedValue(listing(1, 2));
    const notifier = jest.fn().mockResolvedValue(true);
    const saves: WatchedLink[] = [];
    const results = await checkWatchedLinksInBackground({
      listLinks: async () => [newer, older],
      fetchHtml,
      saveLink: async (link) => { saves.push(link); },
      now: () => t12,
      notifier,
      limit: 1
    });
    expect(results).toHaveLength(1);
    expect(results[0]).toEqual(expect.objectContaining({ ok: true, link: expect.objectContaining({ id: 'bfl-older' }) }));
    expect(fetchHtml).toHaveBeenCalledTimes(1);
    expect(fetchHtml).toHaveBeenCalledWith(older.url);
    expect(notifier).toHaveBeenCalledTimes(1);
    expect(notifier).toHaveBeenCalledWith(expect.objectContaining({ title: 'New BFL product' }));
  });

  it('records per-product price history after a successful check but never on failure', async () => {
    const recordHistory = jest.fn().mockResolvedValue(undefined);
    const result = await checkWatchedLink(makeLink(), {
      fetchHtml: jest.fn().mockResolvedValue(listing(1, 2)),
      saveLink: async () => undefined,
      now: () => t10,
      recordHistory
    });
    expect(result.ok).toBe(true);
    expect(recordHistory).toHaveBeenCalledTimes(1);
    expect(recordHistory).toHaveBeenCalledWith(
      expect.any(String),
      expect.arrayContaining([
        expect.objectContaining({ id: 'brands_for_less:1', priceMinor: 15900 }),
        expect.objectContaining({ id: 'brands_for_less:2', priceMinor: 15900 })
      ]),
      t10
    );

    const failed = await checkWatchedLink(makeLink(), {
      fetchHtml: async () => null,
      saveLink: async () => undefined,
      now: () => t12,
      recordHistory
    });
    expect(failed.ok).toBe(false);
    expect(recordHistory).toHaveBeenCalledTimes(1);
  });
});
