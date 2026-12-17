import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

/**
 * Shared same-origin retailer fetch proxy for the Vite preview servers and the
 * standalone web server (`npm run web:serve`).
 *
 * It exists because browsers cannot fetch retailer pages directly (CORS). It
 * only forwards public HTTP(S) URLs, validates resolved addresses at connection
 * time, follows redirects with the same checks, and returns inert plain text so
 * proxied HTML can never execute on the app origin.
 */

function isPrivateAddress(address) {
  if (!address) {
    return true;
  }
  const normalized = address.toLowerCase();
  const version = net.isIP(normalized);
  if (version === 4) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
      return true;
    }
    const [first, second, third] = parts;
    if (first === 0 || first === 10 || first === 127) return true;
    if (first === 100 && second >= 64 && second <= 127) return true;
    if (first === 169 && second === 254) return true;
    if (first === 172 && second >= 16 && second <= 31) return true;
    if (first === 192 && second === 168) return true;
    if (first === 192 && second === 0 && (third === 0 || third === 2)) return true;
    if (first === 192 && second === 88 && third === 99) return true;
    if (first === 198 && (second === 18 || second === 19)) return true;
    if (first === 198 && second === 51 && third === 100) return true;
    if (first === 203 && second === 0 && third === 113) return true;
    if (first >= 224) return true;
    return false;
  }
  if (version === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateAddress(normalized.slice(7));
    }
    if (normalized.startsWith('fe80:') || normalized.startsWith('fec0:')) return true;
    if (/^f[cd][0-9a-f]{2}:/.test(normalized) || normalized.startsWith('ff')) return true;
    return false;
  }
  return true;
}

function isPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local')) {
    return true;
  }
  if (net.isIP(host)) {
    return isPrivateAddress(host);
  }
  return false;
}

function normalizeHost(hostname) {
  return hostname.toLowerCase().replace(/^\[|\]$/g, '');
}

function matchedAllowedHost(hostname, allowedHosts) {
  const host = normalizeHost(hostname);
  for (const allowed of allowedHosts) {
    if (host === allowed || host.endsWith(`.${allowed}`)) {
      return allowed;
    }
  }
  return undefined;
}

function publicLookup(hostname, options, callback) {
  const family = typeof options === 'number' ? options : options?.family ?? 0;
  const wantsAll = typeof options === 'object' && options !== null && options.all === true;
  dns.lookup(hostname, { family, all: true, verbatim: true }, (error, addresses) => {
    if (error) {
      callback(error);
      return;
    }
    if (!Array.isArray(addresses) || addresses.length === 0) {
      callback(new Error('The preview proxy could not resolve the destination.'));
      return;
    }
    if (addresses.some((entry) => isPrivateAddress(entry.address))) {
      callback(new Error('The preview proxy cannot reach local or private hosts.'));
      return;
    }
    const chosen = addresses.find((entry) => entry.family === 4) || addresses[0];
    if (wantsAll) {
      callback(null, [chosen]);
    } else {
      callback(null, chosen.address, chosen.family);
    }
  });
}

function requestUpstream(target, method, headers, signal) {
  return new Promise((resolve, reject) => {
    const outgoing = https.request(
      {
        protocol: 'https:',
        hostname: target.hostname,
        port: 443,
        path: `${target.pathname}${target.search}`,
        method,
        headers: { ...headers, 'accept-encoding': 'identity' },
        lookup: publicLookup,
        signal
      },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          let body = Buffer.concat(chunks);
          const encoding = String(response.headers['content-encoding'] ?? '').toLowerCase();
          try {
            if (encoding === 'gzip') body = zlib.gunzipSync(body);
            else if (encoding === 'deflate') body = zlib.inflateSync(body);
            else if (encoding === 'br') body = zlib.brotliDecompressSync(body);
          } catch (error) {
            reject(error);
            return;
          }
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body });
        });
        response.on('error', reject);
      }
    );
    outgoing.on('error', reject);
    outgoing.end();
  });
}

function setProxyResponseHeaders(res) {
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('content-security-policy', "sandbox; default-src 'none'");
}

function isRedirect(status) {
  return [301, 302, 303, 307, 308].includes(status);
}

function encodedLocation(location) {
  return Array.isArray(location) ? location[0] : location;
}

function validateProxyTarget(value, allowedHosts) {
  const parsed = new URL(value);
  if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Only plain HTTP(S) URLs without credentials can be previewed.');
  }
  if (isPrivateHost(parsed.hostname)) {
    throw new Error('The preview proxy cannot reach local or private hosts.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('The preview proxy only allows HTTPS retailer URLs.');
  }
  const allowedHost = matchedAllowedHost(parsed.hostname, allowedHosts);
  if (!allowedHost) {
    throw new Error('The preview proxy only allows supported retailer hosts.');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('The preview proxy only allows default HTTP(S) ports.');
  }
  // Rebuild the request URL on the constant HTTPS origin of the matched
  // allowlisted host; only the parsed path and query come from the request.
  return new URL(`${parsed.pathname}${parsed.search}`, `https://${allowedHost}`);
}

function proxyTargetFromLocation(location, current, allowedHosts) {
  const value = encodedLocation(location);
  if (typeof value !== 'string' || !value) {
    throw new Error('The destination returned a redirect without a location.');
  }
  return validateProxyTarget(new URL(value, current).toString(), allowedHosts);
}

/**
 * @param {{ allowedHosts: string[] | Set<string> }} options
 *   Required explicit allowlist: only those hosts (and their subdomains) can
 *   be fetched or reached via redirects. Both the Vite dev/preview server and
 *   the standalone server derive it from the configured retailer hostnames.
 */
export function createProxyMiddleware(options) {
  const allowedHosts = new Set([...(options?.allowedHosts ?? [])].map(normalizeHost).filter(Boolean));
  if (allowedHosts.size === 0) {
    throw new Error('The preview proxy requires an explicit allowed-host list.');
  }

  return function proxyMiddleware(req, res, next) {
    if (!req.url?.startsWith('/__qeemat/proxy')) {
      if (next) {
        next();
      } else {
        res.statusCode = 404;
        res.end('Not found.');
      }
      return;
    }

    (async () => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.statusCode = 405;
        setProxyResponseHeaders(res);
        res.end('Method not allowed.');
        return;
      }
      const requestUrl = new URL(req.url, 'http://localhost');
      const target = requestUrl.searchParams.get('url');
      if (!target) {
        res.statusCode = 400;
        setProxyResponseHeaders(res);
        res.end('Missing url parameter.');
        return;
      }

      let current = validateProxyTarget(target, allowedHosts);
      const forwardedHeaders = {};
      const rawHeaders = req.headers['x-qeemat-proxy-headers'];
      if (typeof rawHeaders === 'string') {
        try {
          const parsedHeaders = JSON.parse(rawHeaders);
          for (const [name, value] of Object.entries(parsedHeaders ?? {})) {
            if (typeof value === 'string' && !/^(host|connection|content-length|accept-encoding)$/i.test(name)) {
              forwardedHeaders[name] = value;
            }
          }
        } catch {
          // Ignore malformed header forwarding hints.
        }
      }
      if (!Object.keys(forwardedHeaders).some((name) => name.toLowerCase() === 'user-agent')) {
        forwardedHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      res.on('close', () => {
        if (!res.writableEnded) {
          controller.abort();
        }
      });
      try {
        let upstream;
        let redirects = 0;
        while (true) {
          upstream = await requestUpstream(current, req.method, forwardedHeaders, controller.signal);
          if (isRedirect(upstream.status)) {
            if (redirects++ >= 8) {
              throw new Error('Too many upstream redirects.');
            }
            current = proxyTargetFromLocation(upstream.headers.location, current, allowedHosts);
            continue;
          }
          break;
        }
        res.statusCode = upstream.status;
        setProxyResponseHeaders(res);
        res.setHeader('x-qeemat-final-url', current.href);
        res.setHeader('cache-control', 'no-store');
        res.end(upstream.body);
      } catch (error) {
        res.statusCode = 502;
        setProxyResponseHeaders(res);
        res.end(`Preview proxy failed: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        clearTimeout(timeout);
      }
    })().catch((error) => {
      res.statusCode = 502;
      setProxyResponseHeaders(res);
      res.end(`Preview proxy failed: ${error instanceof Error ? error.message : String(error)}`);
    });
  };
}

export { isPrivateAddress, isPrivateHost };
