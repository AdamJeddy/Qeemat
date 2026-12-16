import { isDueForCheck } from './dates';
import { fetchAndParseProduct } from './parser';
import { CheckStatus, SnapshotSource, TrackedProduct } from './types';
import { recordFailedCheck, recordSuccessfulCheck, listTrackedProducts, getTrackedProduct } from '../data/database';
import { maybeNotifyForCheck } from './notifications';
import { pricesShareBasis } from './priceBasis';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Returns the minimum delay (ms) between individual product checks
 * for a given bulk-check source. Background checks use a longer
 * stagger to avoid rate limits; manual batch checks use a shorter
 * stagger to stay responsive.
 */
function staggerDelayMs(source: SnapshotSource): number {
  if (source === 'background') {
    return 15000; // 15s between background checks
  }

  return 1500; // 1.5s between manual-batch checks
}

export type CheckOutcome =
  | { kind: 'checked'; status: CheckStatus }
  | { kind: 'failed'; code: CheckStatus }
  | { kind: 'skipped' };

const inFlightChecks = new Map<string, Promise<CheckOutcome>>();

/** Concurrent callers join the existing run; its original source owns the snapshot. */
export function checkProductNow(product: TrackedProduct, source: SnapshotSource): Promise<CheckOutcome> {
  const key = JSON.stringify([product.id, product.createdAt]);
  const existing = inFlightChecks.get(key);
  if (existing) { return existing; }
  const run = runProductCheck(product, source).finally(() => { inFlightChecks.delete(key); });
  inFlightChecks.set(key, run);
  return run;
}

async function runProductCheck(product: TrackedProduct, source: SnapshotSource): Promise<CheckOutcome> {
  const result = await fetchAndParseProduct(product.canonicalUrl || product.url, product.variant);

  if (!result.ok) {
    await recordFailedCheck(product, result.code, source, result.message);
    return { kind: 'failed', code: result.code };
  }

  // The Deal's exact variation endpoint uses an internal catalogue name that
  // is less useful than the human product-page title saved by the user.
  let parsed = product.siteKey === 'the_deal' && product.variant
    ? { ...result.product, title: product.title }
    : result.product;
  if (!pricesShareBasis(product, parsed)) {
    await recordFailedCheck(product, 'unsupported_page', source, 'Could not verify the same pack size or pricing unit. Your previous price is preserved. Review the product before tracking a different basis.');
    return { kind: 'failed', code: 'unsupported_page' };
  }
  parsed = { ...parsed, priceBasis: parsed.priceBasis ?? product.priceBasis };
  const saved = await recordSuccessfulCheck(product, parsed, source);

  if (!saved) { return { kind: 'skipped' }; }
  const previous = saved.previousProduct;
  // The durable transition is complete before attempting this external side effect.
  await maybeNotifyForCheck(previous, parsed, saved.previousPriceMinor, saved.newPriceMinor, previous.lastAvailability).catch(() => undefined);
  return { kind: 'checked', status: saved.status };
}

export async function checkProductById(productId: number): Promise<void> {
  const product = await getTrackedProduct(productId);
  if (!product) {
    return;
  }

  await checkProductNow(product, 'manual_single');
}

export async function checkDueProducts(limit = 8): Promise<void> {
  await checkActiveProducts(limit, false, 'background');
}

export async function checkAllActiveProducts(limit = 8): Promise<void> {
  await checkActiveProducts(limit, true, 'manual_batch');
}

export async function checkAllActiveProductsFromBackground(limit = 8): Promise<void> {
  await checkActiveProducts(limit, true, 'background');
}

/**
 * Background checks run in bounded batches. Sort candidates by their last
 * check time (oldest/never first) so recently checked trackers cannot keep
 * occupying the batch and starve the rest. `updatedAt` is intentionally not
 * used: every successful or failed check stamps it with now, which would keep
 * re-selecting the same trackers.
 */
export function orderBackgroundCheckCandidates(products: TrackedProduct[]): TrackedProduct[] {
  return [...products].sort((left, right) => {
    const leftChecked = left.lastCheckedAt ?? '';
    const rightChecked = right.lastCheckedAt ?? '';
    if (leftChecked !== rightChecked) {
      return leftChecked < rightChecked ? -1 : 1;
    }
    const leftCreated = left.createdAt ?? '';
    const rightCreated = right.createdAt ?? '';
    if (leftCreated !== rightCreated) {
      return leftCreated < rightCreated ? -1 : 1;
    }
    return left.id - right.id;
  });
}

async function checkActiveProducts(limit: number, force: boolean, source: SnapshotSource): Promise<void> {
  const products = await listTrackedProducts();
  const dueProducts = orderBackgroundCheckCandidates(products
    .filter((product) => product.isActive && !product.isArchived)
    .filter((product) => force || isDueForCheck(product.lastCheckedAt, product.checkPreference, product.siteKey)))
    .slice(0, limit);

  const staggerMs = staggerDelayMs(source);

  for (let i = 0; i < dueProducts.length; i++) {
    if (i > 0) {
      await delay(staggerMs);
    }

    await checkProductNow(dueProducts[i], source);
  }
}
