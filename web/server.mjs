#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createProxyMiddleware } from './proxy.mjs';

const webDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(webDir, '..');
const buildDir = path.join(projectRoot, 'web-build');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 8080);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

/**
 * Read the configured retailer hostnames from src/domain/sites.ts so the
 * standalone proxy is not an open public relay. Extra hosts can be added with
 * QEEMAT_PROXY_ALLOWED_HOSTS; setting QEEMAT_PROXY_ALLOW_ANY_PUBLIC=1 disables
 * the allowlist (only for local development).
 */
function readAllowedHosts() {
  if (process.env.QEEMAT_PROXY_ALLOW_ANY_PUBLIC === '1') {
    return undefined;
  }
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

function sendText(res, status, text, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.setHeader('x-content-type-options', 'nosniff');
  for (const [name, value] of Object.entries(extraHeaders)) {
    res.setHeader(name, value);
  }
  res.end(text);
}

function safeFilePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  if (decoded.includes('\0')) {
    return undefined;
  }
  const relative = decoded.replace(/^\/+/, '');
  let candidate = path.resolve(buildDir, relative || 'index.html');
  if (candidate !== buildDir && !candidate.startsWith(`${buildDir}${path.sep}`)) {
    return undefined;
  }
  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    candidate = path.join(candidate, 'index.html');
  }
  if (!fs.existsSync(candidate)) {
    // Single-page app fallback for extension-less navigation paths.
    if (!path.extname(relative)) {
      candidate = path.join(buildDir, 'index.html');
    } else {
      return undefined;
    }
  }
  return fs.existsSync(candidate) && fs.statSync(candidate).isFile() ? candidate : undefined;
}

function staticHandler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Method not allowed.');
    return;
  }
  let pathname;
  try {
    pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  } catch {
    sendText(res, 400, 'Bad request.');
    return;
  }
  const filePath = safeFilePath(pathname);
  if (!filePath) {
    sendText(res, 404, 'Not found.');
    return;
  }
  let body;
  try {
    body = fs.readFileSync(filePath);
  } catch {
    sendText(res, 500, 'Could not read the web build.');
    return;
  }
  const extension = path.extname(filePath).toLowerCase();
  const isAsset = pathname.startsWith('/assets/');
  const isHtml = extension === '.html';
  const noCache = isHtml || pathname === '/sw.js' || pathname === '/manifest.webmanifest';
  res.statusCode = 200;
  res.setHeader('content-type', MIME_TYPES[extension] || 'application/octet-stream');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  res.setHeader('cache-control', isAsset ? 'public, max-age=31536000, immutable' : noCache ? 'no-cache' : 'public, max-age=3600');
  if (req.method === 'HEAD') {
    res.setHeader('content-length', body.length);
    res.end();
    return;
  }
  res.end(body);
}

function createHandler() {
  const allowedHosts = readAllowedHosts();
  const proxy = createProxyMiddleware({ allowedHosts });
  return (req, res) => {
    try {
      if (req.url?.startsWith('/__qeemat/proxy')) {
        proxy(req, res, () => sendText(res, 404, 'Not found.'));
        return;
      }
      staticHandler(req, res);
    } catch {
      if (!res.headersSent) {
        sendText(res, 500, 'Server error.');
      } else {
        res.end();
      }
    }
  };
}

function localAddresses() {
  const addresses = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        addresses.push(entry.address);
      }
    }
  }
  return addresses;
}

function main() {
  if (!fs.existsSync(path.join(buildDir, 'index.html'))) {
    console.error('web-build/index.html was not found. Run "npm run web:build" first.');
    process.exit(1);
  }
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    console.error(`Invalid PORT: ${process.env.PORT}`);
    process.exit(1);
  }

  const handler = createHandler();
  const certFile = process.env.TLS_CERT_FILE;
  const keyFile = process.env.TLS_KEY_FILE;
  const server = certFile && keyFile
    ? https.createServer({ cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }, handler)
    : http.createServer(handler);
  const scheme = certFile && keyFile ? 'https' : 'http';

  server.listen(port, host, () => {
    console.log(`Qeemat web app: ${scheme}://${host === '0.0.0.0' ? 'localhost' : host}:${port}/`);
    if (host === '0.0.0.0') {
      for (const address of localAddresses()) {
        console.log(`  LAN: ${scheme}://${address}:${port}/`);
      }
      if (scheme === 'http') {
        console.log('  Note: service worker/offline installation needs HTTPS or localhost; online use over LAN HTTP still works.');
      }
    }
    const allowAny = process.env.QEEMAT_PROXY_ALLOW_ANY_PUBLIC === '1';
    console.log(allowAny
      ? 'Proxy: public HTTP(S) hosts allowed (QEEMAT_PROXY_ALLOW_ANY_PUBLIC=1).'
      : 'Proxy: restricted to configured retailer hosts.');
    console.log('Press Ctrl+C to stop.');
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
