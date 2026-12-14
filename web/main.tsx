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
