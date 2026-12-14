// @ts-nocheck -- Vite runs this config in Node, outside the app tsconfig.
import path from 'node:path';
import { defineConfig } from 'vite';

const projectRoot = process.cwd();
const webDir = path.join(projectRoot, 'web');

function assetRequirePlugin() {
  return {
    name: 'qeemat-asset-require',
    enforce: 'pre',
    transform(code, id) {
      if (!/\.(?:ts|tsx)$/.test(id) || id.includes('node_modules') || !code.includes('require(')) {
        return null;
      }
      const next = code.replace(
        /require\((['"])([^'"]+\.(?:png|jpe?g|gif|webp|svg))\1\)/g,
        (_match, _quote, relativePath) => `new URL(${JSON.stringify(relativePath)}, import.meta.url).href`
      );
      return next === code ? null : { code: next, map: null };
    }
  };
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host === '0.0.0.0' || host.includes(':')) {
    return true;
  }
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host) || /\.local$/.test(host)) {
    return true;
  }
  return false;
}

function validateProxyTarget(value: string): URL {
  const parsed = new URL(value);
  if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Only plain HTTP(S) URLs without credentials can be previewed.');
  }
  if (isPrivateHost(parsed.hostname)) {
    throw new Error('The preview proxy cannot reach local or private hosts.');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('The preview proxy only allows default HTTP(S) ports.');
  }
  return parsed;
}

function proxyMiddleware(req, res, next) {
  if (!req.url?.startsWith('/__qeemat/proxy')) {
    next();
    return;
  }

  (async () => {
    const requestUrl = new URL(req.url, 'http://localhost');
    const target = requestUrl.searchParams.get('url');
    if (!target) {
      res.statusCode = 400;
      res.appendHeader('content-type', 'text/plain');
      res.end('Missing url parameter.');
      return;
    }

    let current = validateProxyTarget(target);
    let forwardedHeaders: Record<string, string> = {};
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
        forwardedHeaders = {};
      }
    }
    if (!Object.keys(forwardedHeaders).some((name) => name.toLowerCase() === 'user-agent')) {
      forwardedHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    req.on('close', () => controller.abort());
    try {
      let upstream;
      let redirects = 0;
      while (true) {
        upstream = await fetch(current, {
          method: req.method === 'HEAD' ? 'HEAD' : 'GET',
          headers: forwardedHeaders,
          redirect: 'manual',
          signal: controller.signal
        });
        if ([301, 302, 303, 307, 308].includes(upstream.status)) {
          const location = upstream.headers.get('location');
          if (!location || redirects++ >= 8) {
            throw new Error('Too many upstream redirects.');
          }
          current = validateProxyTarget(new URL(location, current).toString());
          continue;
        }
        break;
      }
      const body = Buffer.from(await upstream.arrayBuffer());
      res.statusCode = upstream.status;
      res.setHeader('content-type', upstream.headers.get('content-type') || 'application/octet-stream');
      res.setHeader('x-qeemat-final-url', current.href);
      res.setHeader('cache-control', 'no-store');
      res.end(body);
    } catch (error) {
      res.statusCode = 502;
      res.setHeader('content-type', 'text/plain');
      res.end(`Preview proxy failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      clearTimeout(timeout);
    }
  })().catch((error) => {
    res.statusCode = 500;
    res.end(String(error));
  });
}

function qeematProxyPlugin() {
  return {
    name: 'qeemat-web-preview-proxy',
    configureServer(server) {
      server.middlewares.use(proxyMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(proxyMiddleware);
    }
  };
}

export default defineConfig({
  root: webDir,
  cacheDir: path.join(projectRoot, 'node_modules', '.vite-web'),
  publicDir: false,
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    fs: { allow: [projectRoot] }
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true
  },
  resolve: {
    alias: [
      { find: /^react-native$/, replacement: path.join(webDir, 'shims', 'react-native.ts') },
      { find: /^@react-native-clipboard\/clipboard$/, replacement: path.join(webDir, 'shims', 'clipboard.ts') },
      { find: /^react-native-safe-area-context$/, replacement: path.join(webDir, 'shims', 'safe-area.tsx') },
      { find: /^lucide-react-native$/, replacement: 'lucide-react' },
      { find: /^buffer$/, replacement: path.join(webDir, 'shims', 'buffer.ts') },
      { find: /^react-native-svg$/, replacement: path.join(webDir, 'shims', 'react-native-svg.tsx') }
    ],
    extensions: ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json', '.mjs'],
    dedupe: ['react', 'react-dom']
  },
  define: {
    __DEV__: 'true'
  },
  optimizeDeps: {
    exclude: ['react-native-safe-area-context', '@react-native-clipboard/clipboard']
  },
  esbuild: {
    jsx: 'automatic'
  },
  plugins: [assetRequirePlugin(), qeematProxyPlugin()],
  build: {
    outDir: path.join(projectRoot, 'web-build'),
    emptyOutDir: true
  }
});
