import { isAmazonShortLink, resolveAmazonShortLink, UrlHopRequester } from '../amazonShortLinks';

const shortLink = 'https://amzn.eu/d/0hxB9ge3';

describe('isAmazonShortLink', () => {
  it('recognizes amzn.eu links with and without a scheme', () => {
    expect(isAmazonShortLink(shortLink)).toBe(true);
    expect(isAmazonShortLink('amzn.eu/d/0hxB9ge3')).toBe(true);
    expect(isAmazonShortLink('https://www.amzn.eu/d/abc')).toBe(true);
  });

  it('does not classify regular Amazon links or lookalike domains as short links', () => {
    expect(isAmazonShortLink('https://www.amazon.ae/dp/B0GR7QW7MM')).toBe(false);
    expect(isAmazonShortLink('https://amzn.eu.evil.example/d/abc')).toBe(false);
    expect(isAmazonShortLink('not a url')).toBe(false);
  });
});

describe('resolveAmazonShortLink', () => {
  it('resolves the reported short link to the canonical Amazon UAE product URL', async () => {
    const requestHop = jest.fn()
      .mockResolvedValueOnce({
        status: 301,
        location: 'https://www.amazon.ae/dp/B0GR7QW7MM?ref=cm_sw_r_mwn_dp_QKE4SKAD8REDFZVQYRD7_1&social_share=test'
      })
      .mockResolvedValueOnce({ status: 200 });

    await expect(resolveAmazonShortLink(shortLink, { requestHop })).resolves.toEqual({
      ok: true,
      url: 'https://www.amazon.ae/dp/B0GR7QW7MM'
    });
    expect(requestHop).toHaveBeenCalledWith(
      shortLink,
      expect.arrayContaining(['amzn.eu', 'www.amzn.eu', 'www.amazon.ae', 'www.amazon.com']),
      expect.any(Number)
    );
    expect(requestHop).toHaveBeenCalledTimes(2);
  });

  it('follows relative and protocol-relative redirects between allowed hosts', async () => {
    const requestHop = jest.fn()
      .mockResolvedValueOnce({ status: 302, location: '/d/next' })
      .mockResolvedValueOnce({ status: 301, location: '//www.amazon.ae/LG-LG-34U640B/dp/B0GR7QW7MM/ref=x?th=1' })
      .mockResolvedValueOnce({ status: 200 });

    await expect(resolveAmazonShortLink(shortLink, { requestHop })).resolves.toEqual({
      ok: true,
      url: 'https://www.amazon.ae/dp/B0GR7QW7MM'
    });
    expect(requestHop.mock.calls.map(([url]) => url)).toEqual([
      shortLink,
      'https://amzn.eu/d/next',
      'https://www.amazon.ae/LG-LG-34U640B/dp/B0GR7QW7MM/ref=x?th=1'
    ]);
  });

  it('rejects an unsupported Amazon marketplace without requesting it', async () => {
    const requestHop: UrlHopRequester = jest.fn(async () => ({
      status: 302,
      location: 'https://www.amazon.in/dp/B0GR7QW7MM'
    }));

    await expect(resolveAmazonShortLink(shortLink, { requestHop })).resolves.toMatchObject({
      ok: false,
      code: 'unsupported_page',
      message: expect.stringMatching(/marketplace.*does not support/i)
    });
    expect(requestHop).toHaveBeenCalledTimes(1);
  });

  it('rejects redirects to unlisted hosts without requesting them', async () => {
    const requestHop: UrlHopRequester = jest.fn(async () => ({
      status: 301,
      location: 'https://evil.example/dp/B0GR7QW7MM'
    }));

    await expect(resolveAmazonShortLink(shortLink, { requestHop })).resolves.toMatchObject({
      ok: false,
      code: 'unsupported_page',
      message: expect.stringMatching(/does not support/i)
    });
    expect(requestHop).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an insecure HTTP destination', 'http://www.amazon.ae/dp/B0GR7QW7MM'],
    ['credentials in the URL', 'https://user:pass@www.amazon.ae/dp/B0GR7QW7MM'],
    ['a non-default port', 'https://www.amazon.ae:8443/dp/B0GR7QW7MM'],
    ['an unsupported scheme', ['javascript', 'alert(1)'].join(':')]
  ])('rejects %s', async (_description, location) => {
    const requestHop: UrlHopRequester = jest.fn(async () => ({ status: 302, location }));

    await expect(resolveAmazonShortLink(shortLink, { requestHop })).resolves.toMatchObject({
      ok: false,
      code: 'invalid_url'
    });
    expect(requestHop).toHaveBeenCalledTimes(1);
  });

  it('rejects an initial short link that is not HTTPS or contains credentials', async () => {
    const requestHop: UrlHopRequester = jest.fn(async () => ({ status: 200 }));

    await expect(resolveAmazonShortLink('http://amzn.eu/d/abc', { requestHop })).resolves.toMatchObject({
      ok: false,
      code: 'invalid_url'
    });
    await expect(resolveAmazonShortLink('https://user:pass@amzn.eu/d/abc', { requestHop })).resolves.toMatchObject({
      ok: false,
      code: 'invalid_url'
    });
    expect(requestHop).not.toHaveBeenCalled();
  });

  it('rejects a redirect loop', async () => {
    const requestHop = jest.fn()
      .mockResolvedValueOnce({ status: 302, location: 'https://amzn.eu/d/loop' })
      .mockResolvedValueOnce({ status: 302, location: 'https://amzn.eu/d/loop' });

    await expect(resolveAmazonShortLink(shortLink, { requestHop })).resolves.toMatchObject({
      ok: false,
      code: 'network_error',
      message: expect.stringMatching(/loop/i)
    });
    expect(requestHop).toHaveBeenCalledTimes(2);
  });

  it('rejects redirects beyond the hop limit', async () => {
    let hop = 0;
    const requestHop: UrlHopRequester = jest.fn(async () => {
      hop += 1;
      return { status: 302, location: `https://amzn.eu/d/${hop}` };
    });

    await expect(resolveAmazonShortLink(shortLink, { requestHop, maxRedirects: 2 })).resolves.toMatchObject({
      ok: false,
      code: 'network_error',
      message: expect.stringMatching(/too many/i)
    });
    expect(requestHop).toHaveBeenCalledTimes(3);
  });

  it('reports a redirect without a location and a malformed location clearly', async () => {
    const missingLocation: UrlHopRequester = jest.fn(async () => ({ status: 302 }));
    const malformedLocation: UrlHopRequester = jest.fn(async () => ({ status: 302, location: 'https://[invalid' }));

    await expect(resolveAmazonShortLink(shortLink, { requestHop: missingLocation })).resolves.toMatchObject({
      ok: false,
      code: 'network_error',
      message: expect.stringMatching(/redirect/i)
    });
    await expect(resolveAmazonShortLink(shortLink, { requestHop: malformedLocation })).resolves.toMatchObject({
      ok: false,
      code: 'network_error',
      message: expect.stringMatching(/redirect/i)
    });
  });

  it('rejects a resolved destination that is not an Amazon product page', async () => {
    const requestHop = jest.fn()
      .mockResolvedValueOnce({ status: 302, location: 'https://www.amazon.ae/' })
      .mockResolvedValueOnce({ status: 200 });

    await expect(resolveAmazonShortLink(shortLink, { requestHop })).resolves.toMatchObject({
      ok: false,
      code: 'unsupported_page',
      message: expect.stringMatching(/product/i)
    });
  });

  it('reports a timeout while resolving', async () => {
    const requestHop: UrlHopRequester = jest.fn(() => new Promise<never>(() => undefined));

    await expect(resolveAmazonShortLink(shortLink, { requestHop, timeoutMs: 10 })).resolves.toMatchObject({
      ok: false,
      code: 'network_error',
      message: expect.stringMatching(/too long/i)
    });
  });

  it('reports a failed hop request as a network error', async () => {
    const requestHop: UrlHopRequester = jest.fn(async () => {
      throw new Error('socket reset');
    });

    await expect(resolveAmazonShortLink(shortLink, { requestHop })).resolves.toMatchObject({
      ok: false,
      code: 'network_error',
      message: expect.stringMatching(/could not resolve/i)
    });
  });
});
