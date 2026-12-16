import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8');
const origin = 'https://qeemat.example';

function html(body, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function loadWorker() {
  const caches = new Map();
  const handlers = new Map();
  let network = async () => html('Installed home');
  const key = (request) => new URL(request.url ?? request, origin).href;
  async function open(name) {
    if (!caches.has(name)) caches.set(name, new Map());
    const entries = caches.get(name);
    return {
      addAll: async (urls) => {
        for (const url of urls) entries.set(key(url), await network(url));
      },
      match: async (request) => entries.get(key(request))?.clone(),
      put: async (request, response) => { entries.set(key(request), response.clone()); }
    };
  }
  runInNewContext(source, {
    self: {
      location: { origin },
      addEventListener: (event, handler) => handlers.set(event, handler),
      skipWaiting: async () => {},
      clients: { claim: async () => {} }
    },
    caches: {
      open,
      match: async (request) => {
        for (const entries of caches.values()) {
          const match = entries.get(key(request));
          if (match) return match.clone();
        }
        return undefined;
      },
      keys: async () => [...caches.keys()],
      delete: async (name) => caches.delete(name)
    },
    fetch: (request) => network(request),
    Response,
    URL
  });
  function lifecycle(event) {
    let task;
    handlers.get(event)({ waitUntil: (promise) => { task = promise; } });
    return task;
  }
  return {
    open,
    cacheNames: () => [...caches.keys()],
    install: () => lifecycle('install'),
    activate: () => lifecycle('activate'),
    setNetwork: (fetch) => { network = fetch; },
    request(path, mode = 'navigate') {
      let task;
      const request = { method: 'GET', mode, url: key(path) };
      handlers.get('fetch')({ request, respondWith: (promise) => { task = promise; } });
      return task;
    }
  };
}

const offline = async () => { throw new TypeError('Offline'); };

test('a 503 does not replace the working offline home after a successful refresh', async () => {
  const worker = loadWorker();
  await worker.install();

  worker.setNetwork(offline);
  assert.equal(await (await worker.request('/')).text(), 'Installed home');

  worker.setNetwork(async () => html('Updated home'));
  assert.equal(await (await worker.request('/')).text(), 'Updated home');
  worker.setNetwork(async () => html('Service unavailable', 503));
  assert.equal((await worker.request('/')).status, 503);

  worker.setNetwork(offline);
  assert.equal(await (await worker.request('/')).text(), 'Updated home');
});

test('other pages, non-HTML responses and redirects do not replace the offline home', async () => {
  const worker = loadWorker();
  await worker.install();

  worker.setNetwork(async () => html('Other page'));
  assert.equal(await (await worker.request('/somewhere')).text(), 'Other page');
  assert.equal(await (await worker.request('/?alternate=true')).text(), 'Other page');
  worker.setNetwork(async () => Response.json({ error: 'Unexpected payload' }));
  assert.deepEqual(await (await worker.request('/')).json(), { error: 'Unexpected payload' });
  worker.setNetwork(async () => Object.defineProperty(html('Redirect target'), 'redirected', { value: true }));
  assert.equal(await (await worker.request('/')).text(), 'Redirect target');

  worker.setNetwork(offline);
  assert.equal(await (await worker.request('/')).text(), 'Installed home');
});

test('activation removes only obsolete Qeemat shell caches and uses the current cache', async () => {
  const worker = loadWorker();
  const shared = await worker.open('another-app-v1');
  await shared.put('/', html('Other app home'));
  await worker.open('qeemat-shell-v1');
  await worker.install();
  await worker.activate();

  assert.ok(!worker.cacheNames().includes('qeemat-shell-v1'));
  assert.ok(worker.cacheNames().includes('another-app-v1'));
  assert.equal(await (await shared.match('/')).text(), 'Other app home');
  worker.setNetwork(offline);
  assert.equal(await (await worker.request('/')).text(), 'Installed home');
});

test('hashed assets work offline and the live proxy is never intercepted', async () => {
  const worker = loadWorker();
  await worker.install();
  worker.setNetwork(async () => new Response('App bundle'));
  assert.equal(await (await worker.request('/assets/app.js', 'script')).text(), 'App bundle');
  worker.setNetwork(offline);
  assert.equal(await (await worker.request('/assets/app.js', 'script')).text(), 'App bundle');
  assert.equal(worker.request('/__qeemat/proxy?url=example', 'cors'), undefined);
  assert.equal(worker.request('https://other.example/assets/app.js', 'cors'), undefined);
});
