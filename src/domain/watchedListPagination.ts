/**
 * Replace/append query parameters on a normalized watched-list URL without
 * reordering unrelated filters. Existing values for the same keys are removed
 * so a pasted `?page=2` or `?start=24` never produces duplicate parameters.
 */
export function replaceWatchedListQueryParams(
  url: string,
  params: ReadonlyArray<readonly [string, string | number]>
): string {
  const hashIndex = url.indexOf('#');
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
  const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const queryIndex = withoutHash.indexOf('?');
  const path = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
  const query = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : '';
  const replaced = new Set(params.map(([key]) => key));
  const kept = query
    .split('&')
    .filter((pair) => pair.length > 0)
    .filter((pair) => {
      const rawKey = pair.split('=')[0] ?? '';
      let decodedKey = rawKey;
      try {
        decodedKey = decodeURIComponent(rawKey.replace(/\+/g, ' '));
      } catch {
        // Keep the raw key if it is not valid percent-encoding.
      }
      return !replaced.has(decodedKey);
    });
  for (const [key, value] of params) {
    kept.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return `${path}${kept.length ? `?${kept.join('&')}` : ''}${hash}`;
}

/**
 * Remove pagination parameters for page 1 so a pasted `?page=2` / `?p=2` /
 * `?currentPage=1` / `?start=24&sz=48` URL is normalized to the real first page
 * instead of starting a scan from page 2. Other filters are preserved as-is.
 */
export function stripWatchedListQueryParams(url: string, keys: ReadonlyArray<string>): string {
  const hashIndex = url.indexOf('#');
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
  const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const queryIndex = withoutHash.indexOf('?');
  if (queryIndex < 0) { return url; }
  const path = withoutHash.slice(0, queryIndex);
  const removed = new Set(keys);
  const kept = withoutHash
    .slice(queryIndex + 1)
    .split('&')
    .filter((pair) => pair.length > 0)
    .filter((pair) => {
      const rawKey = pair.split('=')[0] ?? '';
      let decodedKey = rawKey;
      try {
        decodedKey = decodeURIComponent(rawKey.replace(/\+/g, ' '));
      } catch {
        // Keep the raw key if it is not valid percent-encoding.
      }
      return !removed.has(decodedKey);
    });
  return `${path}${kept.length ? `?${kept.join('&')}` : ''}${hash}`;
}

/** Page depth for a store whose verified page size needs several pages to reach ~100–150 items. */
export const WATCHED_LIST_SCAN_MAX_PRODUCTS = 150;
/** Hard ceiling even if a source later declares a deeper verified page count. */
export const WATCHED_LIST_SCAN_MAX_PAGES = 4;
