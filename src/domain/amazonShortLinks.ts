import { AMAZON_SHORT_LINK_HOSTNAMES, getSiteByKey } from './sites';
import { requestUrlHop, UrlHopResponse } from './urlResolver';

export type AmazonShortLinkErrorCode = 'invalid_url' | 'unsupported_page' | 'network_error';

export type AmazonShortLinkResolution =
  | { ok: true; url: string }
  | { ok: false; code: AmazonShortLinkErrorCode; message: string };

export type UrlHopRequester = (
  url: string,
  allowedHosts: string[],
  timeoutMs: number
) => Promise<UrlHopResponse>;

export type ResolveAmazonShortLinkOptions = {
  requestHop?: UrlHopRequester;
  timeoutMs?: number;
  maxRedirects?: number;
  now?: () => number;
};

type ParsedHttpUrl = {
  protocol: 'http:' | 'https:';
  hostname: string;
  port: string;
  pathname: string;
  search: string;
  hash: string;
  hadCredentials: boolean;
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const PRODUCT_PATH = /\/(?:dp|gp\/product|clp)\/([A-Z0-9]{10})(?:\/|$)/i;
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_REDIRECTS = 5;

const MESSAGES = {
  invalidLink: 'This Amazon short link is not a valid URL.',
  notShortLink: 'This is not an Amazon short link.',
  insecureShortLink: 'Amazon short links must use HTTPS.',
  unsafeShortLink: 'This Amazon short link is not safe to open.',
  unsafeRedirect: 'This Amazon short link redirected to an unsafe destination.',
  untrustedRedirect: 'This Amazon short link redirected to a destination Qeemat does not support.',
  unsupportedMarketplace: 'This Amazon short link leads to an Amazon marketplace that Qeemat does not support.',
  unresolvedProduct: 'This Amazon short link did not resolve to a supported Amazon product page.',
  invalidRedirect: 'This Amazon short link returned an invalid redirect.',
  loop: 'This Amazon short link is stuck in a redirect loop.',
  tooManyRedirects: 'This Amazon short link redirected too many times.',
  timeout: 'The Amazon short link took too long to resolve.',
  network: 'Could not resolve this Amazon short link. Check your connection and try again.'
};

class HopTimeoutError extends Error {}

function failure(code: AmazonShortLinkErrorCode, message: string): AmazonShortLinkResolution {
  return { ok: false, code, message };
}

function normalizeInput(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return trimmed;
  }
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function parseHttpUrl(value: string): ParsedHttpUrl | undefined {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return undefined;
  }
  const match = /^(https?):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(trimmed);
  if (!match) {
    return undefined;
  }

  let authority = match[2];
  let hadCredentials = false;
  const atIndex = authority.lastIndexOf('@');
  if (atIndex >= 0) {
    hadCredentials = true;
    authority = authority.slice(atIndex + 1);
  }
  if (!authority) {
    return undefined;
  }

  let hostname: string;
  let port = '';
  if (authority.startsWith('[')) {
    const closingBracket = authority.indexOf(']');
    if (closingBracket < 0) {
      return undefined;
    }
    hostname = authority.slice(0, closingBracket + 1);
    const remainder = authority.slice(closingBracket + 1);
    if (remainder) {
      if (!remainder.startsWith(':')) {
        return undefined;
      }
      port = remainder.slice(1);
    }
  } else {
    const colonIndex = authority.lastIndexOf(':');
    hostname = colonIndex >= 0 ? authority.slice(0, colonIndex) : authority;
    port = colonIndex >= 0 ? authority.slice(colonIndex + 1) : '';
  }
  if (port && !/^\d+$/.test(port)) {
    return undefined;
  }

  const loweredHost = hostname.toLowerCase();
  if (!loweredHost) {
    return undefined;
  }
  const pathname = match[3] || '/';
  if (!pathname.startsWith('/')) {
    return undefined;
  }
  return {
    protocol: `${match[1].toLowerCase()}:` as 'http:' | 'https:',
    hostname: loweredHost,
    port,
    pathname,
    search: match[4] ?? '',
    hash: match[5] ?? '',
    hadCredentials
  };
}

function normalizePath(path: string): string {
  const resolved: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') {
      if (segment === '' && resolved.length === 0) {
        resolved.push('');
      }
      continue;
    }
    if (segment === '..') {
      if (resolved.length > 1) {
        resolved.pop();
      }
      continue;
    }
    resolved.push(segment);
  }
  let result = resolved.join('/');
  if (!result.startsWith('/')) {
    result = `/${result}`;
  }
  if ((path.endsWith('/') || path.endsWith('/.') || path.endsWith('/..')) && !result.endsWith('/')) {
    result += '/';
  }
  return result;
}

function splitRelativeReference(value: string): { pathname: string; search: string; hash: string } {
  const hashIndex = value.indexOf('#');
  const beforeHash = hashIndex >= 0 ? value.slice(0, hashIndex) : value;
  const hash = hashIndex >= 0 ? value.slice(hashIndex) : '';
  const queryIndex = beforeHash.indexOf('?');
  return {
    pathname: queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash,
    search: queryIndex >= 0 ? beforeHash.slice(queryIndex) : '',
    hash
  };
}

function resolveRedirectLocation(location: string, base: ParsedHttpUrl): ParsedHttpUrl | undefined {
  const value = location.trim();
  if (!value) {
    return undefined;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    return parseHttpUrl(value);
  }
  if (value.startsWith('//')) {
    return parseHttpUrl(`${base.protocol}${value}`);
  }
  const origin = `${base.protocol}//${base.hostname}${base.port ? `:${base.port}` : ''}`;
  if (value.startsWith('/')) {
    return parseHttpUrl(`${origin}${value}`);
  }
  if (value.startsWith('?')) {
    return parseHttpUrl(`${origin}${base.pathname}${value}`);
  }
  if (value.startsWith('#')) {
    return parseHttpUrl(`${origin}${base.pathname}${base.search}${value}`);
  }
  const reference = splitRelativeReference(value);
  const baseDirectory = base.pathname.slice(0, base.pathname.lastIndexOf('/') + 1);
  const pathname = normalizePath(`${baseDirectory}${reference.pathname}`);
  return parseHttpUrl(`${origin}${pathname}${reference.search}${reference.hash}`);
}

function urlKey(url: ParsedHttpUrl): string {
  return `${url.protocol}//${url.hostname}${url.port ? `:${url.port}` : ''}${url.pathname}${url.search}`;
}

function allowedHostnames(): Set<string> {
  const amazonHosts = getSiteByKey('amazon_ae').hostnames;
  return new Set([...AMAZON_SHORT_LINK_HOSTNAMES, ...amazonHosts].map((host) => host.toLowerCase()));
}

function validateHop(url: ParsedHttpUrl, allowedHosts: Set<string>): AmazonShortLinkResolution | undefined {
  if (url.protocol !== 'https:') {
    return failure('invalid_url', MESSAGES.unsafeRedirect);
  }
  if (url.hadCredentials) {
    return failure('invalid_url', MESSAGES.unsafeRedirect);
  }
  if (url.port && url.port !== '443') {
    return failure('invalid_url', MESSAGES.unsafeRedirect);
  }
  if (!allowedHosts.has(url.hostname)) {
    if (/(?:^|\.)amazon\./i.test(url.hostname)) {
      return failure('unsupported_page', MESSAGES.unsupportedMarketplace);
    }
    return failure('unsupported_page', MESSAGES.untrustedRedirect);
  }
  return undefined;
}

async function requestHopWithTimeout(
  requestHop: UrlHopRequester,
  url: string,
  allowedHosts: string[],
  timeoutMs: number
): Promise<UrlHopResponse> {
  if (timeoutMs <= 0) {
    throw new HopTimeoutError('timeout');
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      requestHop(url, allowedHosts, timeoutMs),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new HopTimeoutError('timeout')), timeoutMs);
      })
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export function isAmazonShortLink(urlValue: string): boolean {
  const parsed = parseHttpUrl(normalizeInput(urlValue));
  return Boolean(parsed && AMAZON_SHORT_LINK_HOSTNAMES.includes(parsed.hostname));
}

/**
 * Resolve an amzn.eu share link to a supported Amazon product URL.
 *
 * Each hop is requested through the single-request Android resolver so the
 * destination can be validated before the next request is made. Only HTTPS
 * URLs on amzn.eu or a supported Amazon host are followed.
 */
export async function resolveAmazonShortLink(
  rawUrl: string,
  options: ResolveAmazonShortLinkOptions = {}
): Promise<AmazonShortLinkResolution> {
  const initial = parseHttpUrl(normalizeInput(rawUrl));
  if (!initial) {
    return failure('invalid_url', MESSAGES.invalidLink);
  }
  if (!AMAZON_SHORT_LINK_HOSTNAMES.includes(initial.hostname)) {
    return failure('invalid_url', MESSAGES.notShortLink);
  }
  if (initial.protocol !== 'https:') {
    return failure('invalid_url', MESSAGES.insecureShortLink);
  }
  if (initial.hadCredentials || (initial.port && initial.port !== '443')) {
    return failure('invalid_url', MESSAGES.unsafeShortLink);
  }

  const allowedHosts = allowedHostnames();
  const requestHop = options.requestHop ?? requestUrlHop;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const now = options.now ?? Date.now;
  const deadline = now() + timeoutMs;
  let current = initial;
  let redirects = 0;
  const visited = new Set([urlKey(current)]);

  while (true) {
    const invalidHop = validateHop(current, allowedHosts);
    if (invalidHop) {
      return invalidHop;
    }
    const remaining = deadline - now();
    if (!Number.isFinite(remaining) || remaining <= 0) {
      return failure('network_error', MESSAGES.timeout);
    }

    let hop: UrlHopResponse;
    try {
      hop = await requestHopWithTimeout(requestHop, urlKey(current), Array.from(allowedHosts), remaining);
    } catch (error) {
      if (error instanceof HopTimeoutError) {
        return failure('network_error', MESSAGES.timeout);
      }
      return failure('network_error', MESSAGES.network);
    }
    if (!hop || typeof hop.status !== 'number' || !Number.isFinite(hop.status)) {
      return failure('network_error', MESSAGES.network);
    }
    if (!REDIRECT_STATUSES.has(hop.status)) {
      break;
    }
    if (!hop.location || !hop.location.trim()) {
      return failure('network_error', MESSAGES.invalidRedirect);
    }
    if (redirects >= maxRedirects) {
      return failure('network_error', MESSAGES.tooManyRedirects);
    }
    const location = hop.location.trim();
    if (/^[a-z][a-z0-9+.-]*:/i.test(location) && !/^https?:/i.test(location)) {
      return failure('invalid_url', MESSAGES.unsafeRedirect);
    }
    const next = resolveRedirectLocation(location, current);
    if (!next) {
      return failure('network_error', MESSAGES.invalidRedirect);
    }
    const invalidNext = validateHop(next, allowedHosts);
    if (invalidNext) {
      return invalidNext;
    }
    const nextKey = urlKey(next);
    if (visited.has(nextKey)) {
      return failure('network_error', MESSAGES.loop);
    }
    visited.add(nextKey);
    current = next;
    redirects += 1;
  }

  if (AMAZON_SHORT_LINK_HOSTNAMES.includes(current.hostname)) {
    return failure('unsupported_page', MESSAGES.unresolvedProduct);
  }
  const asin = PRODUCT_PATH.exec(current.pathname)?.[1]?.toUpperCase();
  if (!asin) {
    return failure('unsupported_page', MESSAGES.unresolvedProduct);
  }
  return { ok: true, url: `https://${current.hostname}/dp/${asin}` };
}
