import { listWatchedLinks, saveWatchedLink } from '../data/watchedLinks';
import { fetchDiscoveryHtmlViaWebView } from './discoveryCatalog';
import { notifyLocalAlert } from './notifications';
import {
  WatchedLink,
  WatchedLinkNotification,
  WatchedLinkProduct,
  applyWatchedLinkCheck,
  getWatchedListSource,
  markWatchedLinkFailed,
  notificationForWatchedLink,
  parseWatchedLinkHtml
} from './watchedLinks';
import type { SiteKey } from './types';

export const WATCHED_LINK_HTTP_TIMEOUT_MS = 20_000;
/** One link per scheduled refresh keeps the check inside the Android headless budget. */
export const WATCHED_LINK_BACKGROUND_LIMIT = 1;

type FetchResponse = {
  ok: boolean;
  status?: number;
  text?: () => Promise<string>;
};

type WatchedLinkFetcher = (
  url: string,
  options?: { headers?: Record<string, string>; signal?: AbortSignal }
) => Promise<FetchResponse>;

export type WatchedLinkCheckDependencies = {
  fetchHtml?: (url: string) => Promise<string | null>;
  now?: () => string;
  notifier?: (notification: WatchedLinkNotification) => Promise<boolean>;
  saveLink?: (link: WatchedLink) => Promise<void>;
  listLinks?: () => Promise<WatchedLink[]>;
};

export type WatchedLinkCheckResult =
  | {
      ok: true;
      link: WatchedLink;
      products: WatchedLinkProduct[];
      newProducts: WatchedLinkProduct[];
      firstCheck: boolean;
      notified: boolean;
    }
  | { ok: false; link?: WatchedLink; message: string };

const BROWSER_HEADERS = {
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-AE,en-US;q=0.9,en;q=0.8',
  'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.6422.165 Mobile Safari/537.36'
};

/**
 * Load a watched listing page. For BFL the Android WebView is the primary
 * path because Cloudflare rejects non-browser HTTP clients; plain HTTP is the
 * fallback when the native browser is unavailable (web preview, tests, or a
 * failed WebView attempt). Other watched-list sources go straight to HTTP.
 */
export async function fetchWatchedLinkHtml(
  url: string,
  options: {
    siteKey?: SiteKey;
    webView?: (url: string) => Promise<string | null>;
    fetcher?: WatchedLinkFetcher;
    timeoutMs?: number;
  } = {}
): Promise<string | null> {
  const source = getWatchedListSource(options.siteKey);
  const webViewFirst = !options.siteKey || source?.siteKey === 'brands_for_less';
  if (webViewFirst) {
    const webView = options.webView ?? fetchDiscoveryHtmlViaWebView;
    try {
      const html = await webView(url);
      if (html) {
        return html;
      }
    } catch {
      // Fall through to the HTTP request below.
    }
  }

  const fetcher = options.fetcher ?? (fetch as unknown as WatchedLinkFetcher);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? WATCHED_LINK_HTTP_TIMEOUT_MS);
  try {
    const response = await fetcher(url, { headers: BROWSER_HEADERS, signal: controller.signal });
    if (!response.ok || !response.text) {
      return null;
    }
    return await response.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function messageFor(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export async function checkWatchedLink(
  link: WatchedLink,
  dependencies: WatchedLinkCheckDependencies = {}
): Promise<WatchedLinkCheckResult> {
  const now = dependencies.now ?? (() => new Date().toISOString());
  const saveLink = dependencies.saveLink ?? saveWatchedLink;
  const notify = dependencies.notifier ?? ((notification: WatchedLinkNotification) =>
    notifyLocalAlert(notification.title, notification.message, notification.notificationId));
  const checkedAt = now();

  let html: string | null;
  try {
    const fetchHtml = dependencies.fetchHtml
      ?? ((url: string) => fetchWatchedLinkHtml(url, { siteKey: link.siteKey }));
    html = await fetchHtml(link.url);
  } catch {
    html = null;
  }
  if (!html) {
    const failed = markWatchedLinkFailed(link, checkedAt, 'Could not load the link. Check your connection or try again.');
    await saveLink(failed).catch(() => undefined);
    return { ok: false, link: failed, message: failed.lastError! };
  }

  let products: WatchedLinkProduct[];
  try {
    products = parseWatchedLinkHtml(html, link, checkedAt);
  } catch (error) {
    const message = messageFor(error, 'Could not read products from this link. Try again later.');
    const failed = markWatchedLinkFailed(link, checkedAt, message);
    await saveLink(failed).catch(() => undefined);
    return { ok: false, link: failed, message };
  }

  const outcome = applyWatchedLinkCheck(link, products, checkedAt);
  await saveLink(outcome.link);

  let notified = false;
  if (outcome.newProducts.length) {
    const notification = notificationForWatchedLink(outcome.link, outcome.newProducts);
    if (notification) {
      notified = await notify(notification).catch(() => false);
    }
  }

  return {
    ok: true,
    link: outcome.link,
    products: outcome.link.products,
    newProducts: outcome.newProducts,
    firstCheck: outcome.firstCheck,
    notified
  };
}

/**
 * Foreground "Check now": updates the stored snapshot and lets the screen
 * show new items. It does not send a second system notification while the
 * user is already looking at the result.
 */
export async function checkWatchedLinkNow(
  linkId: string,
  dependencies: WatchedLinkCheckDependencies = {}
): Promise<WatchedLinkCheckResult> {
  const listLinks = dependencies.listLinks ?? listWatchedLinks;
  const links = await listLinks().catch(() => []);
  const link = links.find((entry) => entry.id === linkId);
  if (!link) {
    return { ok: false, message: 'This watched link no longer exists.' };
  }
  return checkWatchedLink(link, {
    ...dependencies,
    notifier: async () => false
  });
}

/**
 * Background refresh: check the oldest link first, bounded to one link by
 * default so the discovery headless task stays inside its native budget.
 */
export async function checkWatchedLinksInBackground(
  options: WatchedLinkCheckDependencies & { limit?: number } = {}
): Promise<WatchedLinkCheckResult[]> {
  const listLinks = options.listLinks ?? listWatchedLinks;
  const links = await listLinks().catch(() => []);
  if (!links.length) {
    return [];
  }
  const limit = Math.max(1, Math.min(options.limit ?? WATCHED_LINK_BACKGROUND_LIMIT, links.length));
  const picked = [...links]
    .sort((left, right) => {
      const leftChecked = left.lastCheckedAt ?? '';
      const rightChecked = right.lastCheckedAt ?? '';
      if (leftChecked !== rightChecked) {
        return leftChecked < rightChecked ? -1 : 1;
      }
      return left.createdAt.localeCompare(right.createdAt);
    })
    .slice(0, limit);

  const results: WatchedLinkCheckResult[] = [];
  for (const link of picked) {
    try {
      results.push(await checkWatchedLink(link, options));
    } catch (error) {
      results.push({ ok: false, link, message: messageFor(error, 'Watched link check failed.') });
    }
  }
  return results;
}
