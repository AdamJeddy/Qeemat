import fs from 'node:fs';
import path from 'node:path';

/**
 * Read the configured retailer hostnames from src/domain/sites.ts so every
 * web proxy (Vite dev/preview and the self-hosted server) uses the same
 * explicit allowlist. Extra hosts can be added with
 * QEEMAT_PROXY_ALLOWED_HOSTS for local testing.
 */
export function readConfiguredRetailerHosts(projectRoot) {
  const sitesSource = fs.readFileSync(path.join(projectRoot, 'src/domain/sites.ts'), 'utf8');
  const hosts = new Set();
  for (const match of sitesSource.matchAll(/hostnames:\s*\[([\s\S]*?)\]/g)) {
    for (const value of match[1].matchAll(/['"]([a-z0-9.-]+)['"]/gi)) {
      hosts.add(value[1].toLowerCase());
    }
  }
  for (const match of sitesSource.matchAll(/AMAZON_SHORT_LINK_HOSTNAMES\s*=\s*\[([\s\S]*?)\]/g)) {
    for (const value of match[1].matchAll(/['"]([a-z0-9.-]+)['"]/gi)) {
      hosts.add(value[1].toLowerCase());
    }
  }
  for (const extra of (process.env.QEEMAT_PROXY_ALLOWED_HOSTS || '').split(',')) {
    const value = extra.trim().toLowerCase();
    if (value) {
      hosts.add(value);
    }
  }
  if (hosts.size === 0) {
    throw new Error('Could not read retailer hostnames from src/domain/sites.ts.');
  }
  return [...hosts];
}
