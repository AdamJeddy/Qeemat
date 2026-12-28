import { listWatchedLinks, saveWatchedLink, saveWatchedLinkCheck } from '../data/watchedLinks';
import { recordWatchedListActivity } from '../data/watchedActivity';
import { recordWatchedProductHistory } from '../data/watchedProductHistory';
import { fetchDiscoveryHtmlViaWebView } from './discoveryCatalog';
import { notifyWatchedListAlert } from './notifications';
import {
  WatchedLink,
  WatchedLinkNotification,
  WatchedLinkCheckError,
  WatchedLinkProduct,
  applyWatchedLinkCheck,
  areWatchedLinkNotificationsEnabled,
  getWatchedListSource,
  isWatchedListChallengeHtml,
  markWatchedLinkFailed,
  notificationForWatchedLink,
  parseWatchedLinkHtml,
  watchedListRequestUrl,
} from './watchedLinks';
import type { WatchedListActivityEvent } from './watchedActivity';
import type { SiteKey, SnapshotSource } from './types';
import { WATCHED_LIST_SCAN_MAX_PAGES, WATCHED_LIST_SCAN_MAX_PRODUCTS } from './watchedListPagination';
import { watchedListFirstPageUrl, watchedListPaginationActive } from './watchedListScan';
import { bflListingCount, isBflBrandUrl } from './watchedListSources/brandsForLess';

export const WATCHED_LINK_HTTP_TIMEOUT_MS = 20_000;
export const WATCHED_LINK_BACKGROUND_LIMIT = 6;
const RETAILER_PAUSE_MS = 1000;
export const WATCHED_LINK_REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Stop starting new list checks after this much wall clock; an in-flight one may finish. */
export const WATCHED_LINK_BACKGROUND_BUDGET_MS = 180_000;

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
  onRateLimited?: () => void;
  fetchHtml?: (url: string) => Promise<string | null>;
  now?: () => string;
  notifier?: (notification: WatchedLinkNotification) => Promise<boolean>;
  saveLink?: (link: WatchedLink) => Promise<void>;
  listLinks?: () => Promise<WatchedLink[]>;
  recordActivity?: (event: Omit<WatchedListActivityEvent, 'id'>) => Promise<unknown>;
  activitySource?: SnapshotSource;
  /** Optional page fetcher for API pagination tests; receives the storefront URL and 1-based page. */
  fetchPageHtml?: (url: string, page: number) => Promise<string | null>;
  /** Optional history writer; defaults to the local watched-product history store. */
  recordHistory?: (linkId: string, products: WatchedLinkProduct[], checkedAt: string) => Promise<unknown>;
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
 * Load a watched listing page. `webview_first` sources try the native browser
 * before HTTP (BFL and protected storefronts); `http_first` and `api` sources
 * go straight to HTTP. `mode` lets the checker orchestrate a WebView retry
 * after an HTTP page failed to parse.
 */
export async function fetchWatchedLinkHtml(
  url: string,
  options: {
    siteKey?: SiteKey;
    webView?: (url: string) => Promise<string | null>;
    fetcher?: WatchedLinkFetcher;
    onRateLimited?: () => void;
    timeoutMs?: number;
    mode?: 'webview' | 'http';
    /** Use `url` verbatim (already resolved provider page URL) instead of mapping it again. */
    rawUrl?: boolean;
  } = {}
): Promise<string | null> {
  const source = getWatchedListSource(options.siteKey);
  const requestUrl = options.siteKey && !options.rawUrl ? watchedListRequestUrl(url, options.siteKey) : url;
  const webViewFirst = options.mode === 'webview' || (options.mode !== 'http' && (!options.siteKey || source?.fetchMode === 'webview_first'));
  if (webViewFirst) {
    const webView = options.webView ?? fetchDiscoveryHtmlViaWebView;
    try {
      const html = !options.webView && isBflBrandUrl(requestUrl)
        ? await fetchDiscoveryHtmlViaWebView(requestUrl, undefined, true)
        : await webView(requestUrl);
      if (html) {
        return html;
      }
    } catch (error) {
      if (isBflBrandUrl(requestUrl)) {
        const code = (error as { code?: string } | null)?.code;
        if (code === 'WEBVIEW_TIMEOUT' || code === 'WEBVIEW_BLOCKED') {
          throw bflFetchError(code === 'WEBVIEW_TIMEOUT');
        }
      }
      // Fall through to the HTTP request below.
    }
  }
  if (options.mode === 'webview') {
    return null;
  }

  const fetcher = options.fetcher ?? (fetch as unknown as WatchedLinkFetcher);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? WATCHED_LINK_HTTP_TIMEOUT_MS);
  try {
    const headers = source?.provider === 'html' || !source
      ? BROWSER_HEADERS
      : { ...BROWSER_HEADERS, Accept: 'application/json,text/plain,*/*' };
    const response = await fetcher(requestUrl, { headers, signal: controller.signal });
    if (response.status === 403 && isBflBrandUrl(requestUrl)) {
      throw bflFetchError(false);
    }
    if (response.status === 429) {
      options.onRateLimited?.();
      return null;
    }
    if (!response.ok || !response.text) {
      return null;
    }
    return await response.text();
  } catch (error) {
    if (error instanceof WatchedLinkCheckError) { throw error; }
    if (controller.signal.aborted && isBflBrandUrl(requestUrl)) { throw bflFetchError(true); }
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function bflFetchError(timeout: boolean): WatchedLinkCheckError {
  return new WatchedLinkCheckError(timeout
    ? 'The BFL brand page timed out. Check your connection and try again.'
    : 'Brands For Less blocked this check or requested verification. Try again later.');
}

function messageFor(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export async function checkWatchedLink(
  link: WatchedLink,
  dependencies: WatchedLinkCheckDependencies = {}
): Promise<WatchedLinkCheckResult> {
  const now = dependencies.now ?? (() => new Date().toISOString());
  let limited = false;
  const onRateLimited = dependencies.onRateLimited && (() => {
    limited = true;
    dependencies.onRateLimited?.();
  });
  const saveLink = dependencies.saveLink ?? saveWatchedLink;
  const notify = dependencies.notifier ?? ((notification: WatchedLinkNotification) =>
    notification.watchedListId
      ? notifyWatchedListAlert(notification.title, notification.message, notification.notificationId, notification.watchedListId)
      : Promise.resolve(false));
  const checkedAt = now();
  const source = getWatchedListSource(link.siteKey);
  const sourcePagination = source?.pagination;
  // An injected first-page fetcher without a page fetcher is a single-page
  // test/simulation harness; real checks always go through fetchWatchedLinkHtml.
  const paginationActive = watchedListPaginationActive(link.url, link.siteKey) && !(dependencies.fetchHtml && !dependencies.fetchPageHtml);
  const firstPageUrl = watchedListFirstPageUrl(link.url, link.siteKey);

  let products: WatchedLinkProduct[] | undefined;
  let listingTotal: number | undefined;
  let failureMessage = 'Could not load the link. Check your connection or try again.';
  if (dependencies.fetchHtml) {
    let html: string | null = null;
    try {
      html = await dependencies.fetchHtml(firstPageUrl);
    } catch {
      html = null;
    }
    if (html) {
      try {
        products = parseWatchedLinkHtml(html, link, checkedAt);
        if (isBflBrandUrl(link.url)) { listingTotal = bflListingCount(html); }
      } catch (error) {
        failureMessage = messageFor(error, 'Could not read products from this link. Try again later.');
      }
    }
  } else {
    // webview_first: one adaptive attempt (native browser, then HTTP).
    // api listings: HTTP JSON endpoint first, then the native WebView when the
    // host rejects/limits HTTP (Cloudflare 429 on Decathlon/Salomon); WebView
    // JSON responses arrive wrapped in <pre> and are unwrapped by the parser.
    // Everything else: HTTP, then a native WebView retry when the HTTP body
    // could not be parsed (challenge/JS page).
    const strategies: Array<'http' | 'webview' | undefined> = source?.fetchMode === 'webview_first'
      ? [undefined]
      : ['http', 'webview'];
    for (const strategy of strategies) {
      let html: string | null = null;
      try {
        html = await fetchWatchedLinkHtml(firstPageUrl, { siteKey: link.siteKey, mode: strategy, rawUrl: true, onRateLimited });
      } catch (error) {
        failureMessage = messageFor(error, failureMessage);
        html = null;
      }
      if (limited) { break; }
      if (!html) {
        continue;
      }
      try {
        products = parseWatchedLinkHtml(html, link, checkedAt);
        if (isBflBrandUrl(link.url)) { listingTotal = bflListingCount(html); }
        break;
      } catch (error) {
        failureMessage = messageFor(error, 'Could not read products from this link. Try again later.');
      }
    }
  }
  let scanPages = 1;
  let scanTruncated = false;
  if (products) {
    if (products.length > WATCHED_LIST_SCAN_MAX_PRODUCTS) {
      products = products.slice(0, WATCHED_LIST_SCAN_MAX_PRODUCTS);
      scanTruncated = true;
    }
    if (paginationActive && sourcePagination && products.length > 0) {
      const maxPages = Math.max(1, Math.min(sourcePagination.maxPages, WATCHED_LIST_SCAN_MAX_PAGES));
      let endedNaturally = false;
      for (let page = 2; page <= maxPages && products.length < WATCHED_LIST_SCAN_MAX_PRODUCTS; page += 1) {
        if (listingTotal === products.length) {
          endedNaturally = true;
          break;
        }
        let pageProducts: WatchedLinkProduct[] | undefined;
        let lastParseError: unknown;
        if (dependencies.fetchPageHtml) {
          let pageHtml: unknown;
          try {
            pageHtml = await dependencies.fetchPageHtml(link.url, page);
          } catch {
            pageHtml = null;
          }
          if (typeof pageHtml !== 'string') {
            products = undefined;
            failureMessage = `Could not read page ${page} of this ${source?.shortName ?? 'store'} listing. Try again later.`;
            break;
          }
          try {
            pageProducts = parseWatchedLinkHtml(pageHtml, link, checkedAt);
          } catch (error) {
            if (!isWatchedListChallengeHtml(pageHtml) && sourcePagination.isEmptyPageHtml?.(pageHtml)) {
              pageProducts = [];
            } else {
              products = undefined;
              failureMessage = messageFor(error, `Could not read page ${page} of this listing. Try again later.`);
              break;
            }
          }
        } else {
          const pageUrl = watchedListRequestUrl(link.url, link.siteKey, page);
          const strategies: Array<'http' | 'webview' | undefined> = source?.fetchMode === 'webview_first'
            ? [undefined]
            : ['http', 'webview'];
          for (const strategy of strategies) {
            let pageHtml: string | null = null;
            try {
              pageHtml = await fetchWatchedLinkHtml(pageUrl, { siteKey: link.siteKey, mode: strategy, rawUrl: true, onRateLimited });
            } catch (error) {
              lastParseError = error;
              pageHtml = null;
            }
            if (limited) { break; }
            if (pageHtml === null) {
              continue;
            }
            try {
              pageProducts = parseWatchedLinkHtml(pageHtml, link, checkedAt);
              lastParseError = undefined;
              break;
            } catch (error) {
              lastParseError = error;
              if (!isWatchedListChallengeHtml(pageHtml) && sourcePagination.isEmptyPageHtml?.(pageHtml)) {
                pageProducts = [];
                lastParseError = undefined;
                break;
              }
            }
          }
          if (pageProducts === undefined) {
            products = undefined;
            failureMessage = lastParseError
              ? messageFor(lastParseError, `Could not read page ${page} of this listing. Try again later.`)
              : `Could not read page ${page} of this ${source?.shortName ?? 'store'} listing. Try again later.`;
            break;
          }
        }
        if (!pageProducts.length) {
          endedNaturally = true;
          break;
        }
        const seen: Set<string> = new Set(products.map((product) => product.id));
        const additions: WatchedLinkProduct[] = pageProducts.filter((product) => !seen.has(product.id));
        if (!additions.length) {
          endedNaturally = true;
          break;
        }
        scanPages = page;
        products = [...products, ...additions].slice(0, WATCHED_LIST_SCAN_MAX_PRODUCTS);
      }
      if (products && products.length >= WATCHED_LIST_SCAN_MAX_PRODUCTS) {
        scanTruncated = true;
      } else if (products && !endedNaturally && listingTotal !== products.length && maxPages > 1 && scanPages >= maxPages) {
        // The last allowed page still contributed products; more pages may exist.
        scanTruncated = true;
      }
    }
  }
  if (!products) {
    const message = limited ? 'Store rate limit reached. Try again later.' : failureMessage;
    const failed = markWatchedLinkFailed(link, checkedAt, message);
    await saveLink(failed).catch(() => undefined);
    return { ok: false, link: failed, message };
  }

  const outcome = applyWatchedLinkCheck(link, products, checkedAt, { pagesScanned: scanPages, truncated: scanTruncated });
  if (dependencies.saveLink) {
    await saveLink(outcome.link);
    try {
      const recordHistory = dependencies.recordHistory ?? recordWatchedProductHistory;
      await recordHistory(outcome.link.id, outcome.link.products, outcome.link.lastCheckedAt ?? checkedAt);
    } catch {
      // Price history is best-effort; a history write failure must never fail the check.
    }
  } else {
    const saved = await saveWatchedLinkCheck(outcome.link, dependencies.recordHistory);
    if (!saved) {
      // The list was removed/cleared while this check was in flight. Do not
      // write history, Activity or notifications for a list that no longer exists.
      return {
        ok: true,
        link: outcome.link,
        products: outcome.link.products,
        newProducts: outcome.newProducts,
        firstCheck: outcome.firstCheck,
        notified: false
      };
    }
  }

  // Activity records each new-product discovery (never baseline or no-new
  // checks) independently of whether the per-list notification is muted.
  if (!outcome.firstCheck && outcome.newProducts.length) {
    const first = outcome.newProducts[0];
    const recordActivity = dependencies.recordActivity ?? recordWatchedListActivity;
    try {
      await recordActivity({
        watchedLinkId: outcome.link.id,
        listLabel: outcome.link.label,
        siteKey: outcome.link.siteKey,
        newProductCount: outcome.newProducts.length,
        firstNewProductTitle: first.title,
        firstNewProductImageUrl: first.imageUrl,
        firstNewProductPriceMinor: first.priceMinor,
        firstNewProductCurrency: first.currency,
        source: dependencies.activitySource ?? 'background',
        checkedAt: outcome.link.lastCheckedAt ?? checkedAt
      });
    } catch {
      // Activity is best-effort; a storage failure must never fail the check.
    }
  }

  let notified = false;
  if (outcome.newProducts.length && areWatchedLinkNotificationsEnabled(outcome.link)) {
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
  const links = await listLinks();
  const link = links.find((entry) => entry.id === linkId);
  if (!link) {
    return { ok: false, message: 'This watched link no longer exists.' };
  }
  return checkWatchedLink(link, {
    ...dependencies,
    notifier: async () => false,
    activitySource: dependencies.activitySource ?? 'manual_single'
  });
}

/**
 * Foreground "Check all lists": sequentially checks every saved watched list,
 * suppresses OS notifications (the user is already in the app), records new
 * items/flags and reports honest per-list failures. New-product Activity events
 * are source `manual_batch`.
 */
export type WatchedLinksBatchResult = {
  total: number;
  checked: number;
  failed: number;
  newProducts: number;
  results: WatchedLinkCheckResult[];
};

export async function checkAllWatchedLinksInForeground(
  options: WatchedLinkCheckDependencies & { onProgress?: (done: number, total: number) => void } = {}
): Promise<WatchedLinksBatchResult> {
  const { onProgress, ...dependencies } = options;
  const listLinks = dependencies.listLinks ?? listWatchedLinks;
  const links = await listLinks();
  const results: WatchedLinkCheckResult[] = [];
  let newProducts = 0;
  onProgress?.(0, links.length);
  for (let index = 0; index < links.length; index += 1) {
    onProgress?.(index, links.length);
    try {
      const result = await checkWatchedLink(links[index], {
        ...dependencies,
        notifier: async () => false,
        activitySource: dependencies.activitySource ?? 'manual_batch'
      });
      results.push(result);
      if (result.ok) {
        newProducts += result.newProducts.length;
      }
    } catch (error) {
      results.push({ ok: false, link: links[index], message: messageFor(error, 'Watched link check failed.') });
    }
  }
  onProgress?.(links.length, links.length);
  return {
    total: links.length,
    checked: results.length,
    failed: results.filter((result) => !result.ok).length,
    newProducts,
    results
  };
}

function isWatchedLinkDue(link: WatchedLink, nowMs: number, minAgeMs = WATCHED_LINK_REFRESH_INTERVAL_MS): boolean {
  if (!link.lastCheckedAt) {
    return true;
  }
  const checkedAt = Date.parse(link.lastCheckedAt);
  return !Number.isFinite(checkedAt) || nowMs - checkedAt >= minAgeMs;
}

/** Whether a dedicated background run would check any list right now. */
export async function hasDueWatchedListChecks(
  nowMs: number = Date.now(),
  options: { listLinks?: () => Promise<WatchedLink[]>; minAgeMs?: number } = {}
): Promise<boolean> {
  const links = await (options.listLinks ?? listWatchedLinks)().catch(() => [] as WatchedLink[]);
  return links.some((link) => isWatchedLinkDue(link, nowMs, options.minAgeMs));
}

export function watchedListCoverage(links: WatchedLink[], nowMs = Date.now()) {
  const cutoff = nowMs - 24 * 60 * 60 * 1000;
  let successful = 0;
  let overdue = 0;
  for (const link of links) {
    const success = Date.parse(link.lastSuccessAt ?? '');
    if (success >= cutoff && success <= nowMs) {
      successful += 1;
    } else if (Date.parse(link.createdAt) < cutoff) {
      overdue += 1;
    }
  }
  return { successful, overdue, total: links.length };
}

/** Oldest attempts first so repeated failures cannot monopolize the queue. */
export async function checkWatchedLinksInBackground(
  options: WatchedLinkCheckDependencies & {
    limit?: number;
    dueOnly?: boolean;
    minAgeMs?: number;
    nowMs?: number;
    budgetMs?: number;
    sleep?: (ms: number) => Promise<void>;
    clock?: () => number;
  } = {}
): Promise<WatchedLinkCheckResult[]> {
  const listLinks = options.listLinks ?? listWatchedLinks;
  const links = await listLinks();
  if (!links.length) {
    return [];
  }
  const nowMs = options.nowMs ?? Date.now();
  const minAgeMs = options.minAgeMs ?? WATCHED_LINK_REFRESH_INTERVAL_MS;
  const eligible = options.dueOnly ? links.filter((link) => isWatchedLinkDue(link, nowMs, minAgeMs)) : links;
  if (!eligible.length) {
    return [];
  }
  const limit = Math.max(1, Math.min(options.limit ?? WATCHED_LINK_BACKGROUND_LIMIT, WATCHED_LINK_BACKGROUND_LIMIT));
  const sorted = [...eligible]
    .sort((left, right) => {
      const leftChecked = left.lastCheckedAt ?? '';
      const rightChecked = right.lastCheckedAt ?? '';
      if (leftChecked !== rightChecked) {
        return leftChecked < rightChecked ? -1 : 1;
      }
      return left.createdAt.localeCompare(right.createdAt);
    });
  const blocked = new Set<SiteKey>();
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)));
  let previousSite: SiteKey | undefined;
  const clock = options.clock ?? Date.now;
  const budgetMs = options.budgetMs ?? WATCHED_LINK_BACKGROUND_BUDGET_MS;
  const startedAt = clock();
  const results: WatchedLinkCheckResult[] = [];
  for (const link of sorted) {
    if (results.length >= limit) { break; }
    if (blocked.has(link.siteKey)) { continue; }
    if (previousSite === link.siteKey) {
      if (clock() - startedAt + RETAILER_PAUSE_MS >= budgetMs) { break; }
      await sleep(RETAILER_PAUSE_MS);
    }
    // Always finish an in-flight check, but do not start another once the
    // budget is spent; the next scheduled run picks remaining due lists.
    if (results.length > 0 && clock() - startedAt >= budgetMs) {
      break;
    }
    try {
      previousSite = link.siteKey;
      results.push(await checkWatchedLink(link, {
        ...options,
        onRateLimited: () => blocked.add(link.siteKey)
      }));
    } catch (error) {
      results.push({ ok: false, link, message: messageFor(error, 'Watched link check failed.') });
    }
  }
  return results;
}
