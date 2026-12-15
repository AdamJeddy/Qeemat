// @ts-nocheck -- The browser harness uses DOM and Vite-only APIs.
import './polyfills';
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from '../App';
import './styles.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Qeemat web preview requires a #root element.');
}

createRoot(container).render(<App />);

// The service worker is only used by a production build served over HTTPS
// (or localhost preview); it caches the static app shell so the installed PWA
// can open offline. The Vite dev server keeps its normal HMR behaviour.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
