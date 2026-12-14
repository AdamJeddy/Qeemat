// @ts-nocheck -- Browser-only shims for the React Native runtime.

if (!(globalThis as any).global) {
  (globalThis as any).global = globalThis;
}

const nativeFetch = globalThis.fetch.bind(globalThis);
const PROXY_PATH = '/__qeemat/proxy';

const isHttpUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value, window.location.href);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * React Native's native networking client can reach retailer pages directly.
 * Browsers enforce CORS, so route cross-origin page fetches through the local
 * Vite dev/preview proxy instead. The proxy also returns the final URL after
 * redirects, which product parsing uses for canonical URLs.
 */
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const inputUrl = typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.href
      : input.url;
  const parsed = new URL(inputUrl, window.location.href);

  if (parsed.origin === window.location.origin || !isHttpUrl(parsed.href)) {
    return nativeFetch(input, init);
  }

  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  const forwardedHeaders: Record<string, string> = {};
  headers.forEach((value, key) => {
    forwardedHeaders[key] = value;
  });

  const proxyUrl = new URL(PROXY_PATH, window.location.origin);
  proxyUrl.searchParams.set('url', parsed.href);
  const response = await nativeFetch(proxyUrl.toString(), {
    method: init?.method ?? (input instanceof Request ? input.method : 'GET'),
    headers: { 'x-qeemat-proxy-headers': JSON.stringify(forwardedHeaders) },
    signal: init?.signal
  });
  const finalUrl = response.headers.get('x-qeemat-final-url') || parsed.href;
  const bodyText = await response.text();
  const makeBody = () => ({
    text: async () => bodyText,
    json: async () => JSON.parse(bodyText)
  });

  return {
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    url: finalUrl,
    headers: response.headers,
    redirected: false,
    type: 'basic',
    ...makeBody(),
    arrayBuffer: async () => new TextEncoder().encode(bodyText).buffer,
    blob: async () => new Blob([bodyText]),
    clone() {
      return {
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        url: finalUrl,
        headers: response.headers,
        redirected: false,
        type: 'basic',
        ...makeBody(),
        arrayBuffer: async () => new TextEncoder().encode(bodyText).buffer,
        blob: async () => new Blob([bodyText])
      };
    }
  };
};
