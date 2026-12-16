import type { SiteKey } from './types';

/**
 * Zara's image CDN rejects OkHttp's default `okhttp/…` User-Agent with 403,
 * which makes React Native's Image component show nothing. A browser UA (plus
 * the storefront referer) returns the real JPEG; the same headers are harmless
 * for every other CDN.
 */
export const BROWSER_IMAGE_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

export const ZARA_IMAGE_HEADERS: Record<string, string> = {
  'User-Agent': BROWSER_IMAGE_USER_AGENT,
  Referer: 'https://www.zara.com/'
};

export type ProductImageSource = {
  uri: string;
  headers?: Record<string, string>;
};

/** Build the React Native Image source for a retailer product image. */
export function productImageSource(uri: string, siteKey?: SiteKey): ProductImageSource {
  if (siteKey === 'zara_uae' || /^https?:\/\/static\.zara\.net\//i.test(uri)) {
    return { uri, headers: ZARA_IMAGE_HEADERS };
  }
  return { uri };
}
