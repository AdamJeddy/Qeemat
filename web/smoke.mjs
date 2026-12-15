#!/usr/bin/env node
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const url = process.env.QEEMAT_WEB_URL ?? 'http://127.0.0.1:5173/';
const browserCandidates = [
  process.env.QEEMAT_BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/microsoft-edge'
].filter(Boolean);

const executablePath = browserCandidates.find((candidate) => fs.existsSync(candidate));
if (!executablePath) {
  console.error('No Chrome or Edge executable found. Set QEEMAT_BROWSER_PATH to one.');
  process.exit(1);
}

const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({ viewport: { width: 430, height: 900 } });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.stack || error.message));
page.on('dialog', (dialog) => dialog.accept().catch(() => undefined));

try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.getByText('Watchlist', { exact: true }).first().waitFor({ timeout: 15000 });
  for (let index = 0; index < 2; index += 1) {
    const skip = page.getByText('Skip', { exact: true });
    if (await skip.count()) {
      await skip.first().click();
      await page.waitForTimeout(150);
    }
  }

  await page.getByText('Explore', { exact: true }).click();
  let exploreState = 'timed out';
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await page.getByRole('button', { name: /^Compare prices for / }).count()) {
      exploreState = 'products rendered';
      break;
    }
    const text = await page.locator('body').innerText();
    if (/collections could not refresh|Could not reach the stores/i.test(text)) {
      exploreState = 'explicit offline state';
      break;
    }
    await page.waitForTimeout(500);
  }
  if (exploreState === 'timed out') {
    throw new Error('Explore neither rendered products nor an explicit offline state within 20 seconds.');
  }
  console.log(`Explore: ${exploreState}`);

  await page.getByText('Settings', { exact: true }).last().click();
  await page.getByText('Delete all local data', { exact: true }).waitFor({ timeout: 10000 });
  console.log('Settings: rendered');
  await page.getByText('Delete all local data', { exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await dialog.waitFor({ timeout: 5000 });
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await dialog.waitFor({ state: 'detached', timeout: 5000 });
  console.log('Alert dialog: rendered and dismissed');

  if (pageErrors.length) {
    throw new Error(`Page errors:\n${pageErrors.join('\n')}`);
  }
  console.log(`Qeemat web preview smoke passed at ${url}`);
} finally {
  await browser.close();
}
