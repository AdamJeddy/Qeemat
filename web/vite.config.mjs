import path from 'node:path';
import { defineConfig } from 'vite';
import { createProxyMiddleware } from './proxy.mjs';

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

function qeematProxyPlugin() {
  // The Vite preview stays permissive for public hosts so the full parser and
  // supported-store registry can be exercised; the standalone web server
  // restricts the same middleware to configured retailer hosts.
  const proxyMiddleware = createProxyMiddleware();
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
  publicDir: path.join(webDir, 'public'),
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
