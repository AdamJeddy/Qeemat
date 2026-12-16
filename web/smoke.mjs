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

async function assertFramedLayout(label) {
  const layout = await page.evaluate(() => {
    const root = document.getElementById('root')?.getBoundingClientRect();
    return {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      rootWidth: root?.width ?? 0,
      rootHeight: root?.height ?? 0
    };
  });
  if (layout.scrollHeight > layout.viewportHeight + 1 || layout.scrollWidth > layout.viewportWidth + 1) {
    throw new Error(`${label} overflowed the browser document instead of fitting the app frame: ${JSON.stringify(layout)}`);
  }
  if (layout.rootWidth > Math.min(430, layout.viewportWidth) + 1) {
    throw new Error(`${label} rendered wider than the handset frame: ${JSON.stringify(layout)}`);
  }
}

try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.getByText('Watchlist', { exact: true }).first().waitFor({ timeout: 15000 });
  await assertFramedLayout('Onboarding');
  for (let index = 0; index < 2; index += 1) {
    const skip = page.getByText('Skip', { exact: true });
    if (await skip.count()) {
      await skip.first().click();
      await page.waitForTimeout(150);
    }
  }
  await assertFramedLayout('Tabs shell');

  await page.getByRole('tab', { name: 'Explore' }).click();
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
  await assertFramedLayout('Explore');

  await page.getByText('Settings', { exact: true }).last().click();
  await page.getByText('Delete all local data', { exact: true }).waitFor({ timeout: 10000 });
  console.log('Settings: rendered');
  await page.getByText('Delete all local data', { exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await dialog.waitFor({ timeout: 5000 });
  const dialogFitsFrame = await page.evaluate(() => {
    const root = document.getElementById('root')?.getBoundingClientRect();
    const alert = document.querySelector('[data-qeemat-alert]')?.getBoundingClientRect();
    if (!root || !alert) return true;
    return Math.abs(root.left - alert.left) <= 1 &&
      Math.abs(root.top - alert.top) <= 1 &&
      Math.abs(root.width - alert.width) <= 1 &&
      Math.abs(root.height - alert.height) <= 1;
  });
  if (!dialogFitsFrame) {
    throw new Error('Alert dialog escaped the handset frame.');
  }
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await dialog.waitFor({ state: 'detached', timeout: 5000 });
  console.log('Alert dialog: rendered and dismissed');

  // The large-screen web layout switches in at 700px: left navigation rail,
  // centred form columns, and a multi-column Explore grid.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(500);
  const wide = await page.evaluate(() => {
    const root = document.getElementById('root')?.getBoundingClientRect();
    const tabs = document.querySelector('[data-testid="tabs-screen"]');
    const rail = document.querySelector('[data-testid="tab-bar"]')?.getBoundingClientRect();
    const settings = document.querySelector('[data-testid="settings-scroll"] > div:last-child')?.getBoundingClientRect();
    return {
      root: root ? { left: root.left, width: root.width, height: root.height } : null,
      rail: rail ? { left: rail.left, width: rail.width, height: rail.height } : null,
      settingsWidth: settings?.width ?? 0,
      direction: tabs ? getComputedStyle(tabs).flexDirection : '',
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight
    };
  });
  if (!wide.root || wide.root.width < 1000) {
    throw new Error(`Wide layout did not expand to the window: ${JSON.stringify(wide)}`);
  }
  if (wide.scrollHeight > wide.viewportHeight + 1 || wide.scrollWidth > wide.viewportWidth + 1) {
    throw new Error(`Wide layout overflowed the document: ${JSON.stringify(wide)}`);
  }
  if (wide.direction !== 'row-reverse' || !wide.rail || wide.rail.width > 120 || wide.rail.height < wide.root.height * 0.8 || wide.rail.left > wide.root.left + 2) {
    throw new Error(`Wide layout did not render the left navigation rail: ${JSON.stringify(wide)}`);
  }
  if (wide.settingsWidth > 901) {
    throw new Error(`Settings content did not use the centred wide column: ${JSON.stringify(wide)}`);
  }
  console.log('Wide layout: navigation rail and centred content');

  await page.getByRole('tab', { name: 'Explore' }).click();
  let wideExplore = 'timed out';
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const grid = await page.evaluate(() => {
      const element = document.querySelector('[data-testid="explore-results"]');
      if (!element || !element.children.length) return null;
      const style = getComputedStyle(element);
      return { display: style.display, columns: style.gridTemplateColumns.split(' ').filter(Boolean).length };
    });
    if (grid) {
      wideExplore = `${grid.display} (${grid.columns} columns)`;
      if (grid.display === 'grid' && grid.columns >= 2) break;
    }
    await page.waitForTimeout(500);
  }
  if (!wideExplore.startsWith('grid')) {
    throw new Error(`Wide Explore did not render a multi-column grid: ${wideExplore}`);
  }
  console.log(`Wide Explore: ${wideExplore}`);

  if (pageErrors.length) {
    throw new Error(`Page errors:\n${pageErrors.join('\n')}`);
  }
  console.log(`Qeemat web preview smoke passed at ${url}`);
} finally {
  await browser.close();
}
