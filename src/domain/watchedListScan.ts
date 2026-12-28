import type { SiteKey } from './types';
import { getWatchedListSource, watchedListRequestUrl, watchedListSearchQueryForUrl } from './watchedLinks';
import { stripWatchedListQueryParams } from './watchedListPagination';

/** Query keys that only ever select a result page for supported watched-list stores. */
export const WATCHED_LIST_PAGINATION_QUERY_KEYS = ['page', 'p', 'currentPage', 'start', 'sz', 'fh_start_index'] as const;

/**
 * One source of truth for whether a watched-list URL should scan deeper than
 * page 1. Used by the checker (to decide fetching) and the list UI (to avoid
 * claiming pagination for a first-page-only search/deal/legacy link).
 */
export function watchedListPaginationActive(url: string, siteKey: SiteKey): boolean {
  const source = getWatchedListSource(siteKey);
  const pagination = source?.pagination;
  if (!pagination || pagination.maxPages <= 1) { return false; }
  if (!(pagination.pageUrl || source?.fetchMode === 'api')) { return false; }
  if (pagination.supports && !pagination.supports(url)) { return false; }
  const searchQuery = watchedListSearchQueryForUrl(url, siteKey);
  return !searchQuery || pagination.search === true;
}

/**
 * Canonical first-page request: active sources use their page builder (which
 * also forces the verified page size where needed); inactive/first-page-only
 * links still have pasted page/start/sz params removed so a saved URL that
 * already pointed at page 2 does not silently begin from page 2.
 */
export function watchedListFirstPageUrl(url: string, siteKey: SiteKey): string {
  if (watchedListPaginationActive(url, siteKey)) {
    return watchedListRequestUrl(url, siteKey, 1);
  }
  return stripWatchedListQueryParams(url, WATCHED_LIST_PAGINATION_QUERY_KEYS);
}
