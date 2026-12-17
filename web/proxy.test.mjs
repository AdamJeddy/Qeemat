import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createProxyMiddleware, isPrivateAddress, isPrivateHost } from './proxy.mjs';

function invoke(middleware, { url, method = 'GET', headers = {} }) {
  return new Promise((resolve) => {
    const responseHeaders = {};
    const res = {
      statusCode: 200,
      writableEnded: false,
      headersSent: false,
      setHeader(name, value) {
        responseHeaders[name.toLowerCase()] = value;
      },
      end(body) {
        this.writableEnded = true;
        resolve({
          status: this.statusCode,
          headers: responseHeaders,
          body: body == null ? '' : String(body)
        });
      }
    };
    middleware({ url, method, headers }, res, () => resolve({ next: true }));
  });
}

test('classifies private and public addresses', () => {
  for (const address of ['127.0.0.1', '10.2.3.4', '172.16.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fc00::1', 'fe80::1', '']) {
    assert.equal(isPrivateAddress(address), true, address);
  }
  for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
    assert.equal(isPrivateAddress(address), false, address);
  }
  assert.equal(isPrivateHost('localhost'), true);
  assert.equal(isPrivateHost('printer.local'), true);
  assert.equal(isPrivateHost('127.0.0.1'), true);
  assert.equal(isPrivateHost('www.noon.com'), false);
});

test('rejects missing targets and non-GET requests', async () => {
  const middleware = createProxyMiddleware({ allowedHosts: ['noon.com'] });
  const missing = await invoke(middleware, { url: '/__qeemat/proxy' });
  assert.equal(missing.status, 400);
  assert.match(missing.body, /Missing url parameter/);

  const post = await invoke(middleware, { url: '/__qeemat/proxy?url=https%3A%2F%2Fwww.noon.com%2F', method: 'POST' });
  assert.equal(post.status, 405);
  assert.match(post.body, /Method not allowed/);
});

test('passes unrelated routes to the next handler', async () => {
  const middleware = createProxyMiddleware({ allowedHosts: ['noon.com'] });
  const result = await invoke(middleware, { url: '/index.html' });
  assert.deepEqual(result, { next: true });
});

test('requires an explicit allowed-host list', () => {
  assert.throws(() => createProxyMiddleware(), /requires an explicit allowed-host list/);
  assert.throws(() => createProxyMiddleware({ allowedHosts: [] }), /requires an explicit allowed-host list/);
});

test('blocks loopback, private and disallowed hosts', async () => {
  const middleware = createProxyMiddleware({ allowedHosts: ['noon.com'] });
  const loopback = await invoke(middleware, { url: '/__qeemat/proxy?url=http%3A%2F%2F127.0.0.1%2F' });
  assert.equal(loopback.status, 502);
  assert.match(loopback.body, /cannot reach local or private hosts/);

  const metadata = await invoke(middleware, { url: '/__qeemat/proxy?url=http%3A%2F%2F169.254.169.254%2Flatest%2Fmeta-data' });
  assert.equal(metadata.status, 502);
  assert.match(metadata.body, /cannot reach local or private hosts/);

  const disallowed = await invoke(middleware, { url: '/__qeemat/proxy?url=https%3A%2F%2Fexample.com%2F' });
  assert.equal(disallowed.status, 502);
  assert.match(disallowed.body, /only allows supported retailer hosts/);

  const plainHttp = await invoke(middleware, { url: '/__qeemat/proxy?url=http%3A%2F%2Fwww.noon.com%2F' });
  assert.equal(plainHttp.status, 502);
  assert.match(plainHttp.body, /only allows HTTPS retailer URLs/);

  const customPort = await invoke(middleware, { url: '/__qeemat/proxy?url=https%3A%2F%2Fwww.noon.com%3A8443%2F' });
  assert.equal(customPort.status, 502);
  assert.match(customPort.body, /only allows default HTTP\(S\) ports/);
});

test('proxy responses are inert plain text', async () => {
  const middleware = createProxyMiddleware({ allowedHosts: ['noon.com'] });
  const result = await invoke(middleware, { url: '/__qeemat/proxy?url=http%3A%2F%2F127.0.0.1%2F' });
  assert.equal(result.headers['content-type'], 'text/plain; charset=utf-8');
  assert.equal(result.headers['x-content-type-options'], 'nosniff');
  assert.match(result.headers['content-security-policy'], /default-src 'none'/);
});
