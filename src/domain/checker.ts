import { isDueForBackgroundCheck, normalizeCheckPreference } from './dates';
import { fetchAndParseProduct } from './parser';
import { CheckStatus, SnapshotSource, TrackedProduct } from './types';
import { recordFailedCheck, recordSuccessfulCheck, listTrackedProducts, getTrackedProduct } from '../data/database';
import { maybeNotifyForCheck } from './notifications';
import { pricesShareBasis } from './priceBasis';

/** Maximum number of due trackers a single background run may start. */
export const BACKGROUND_CHECK_LIMIT = 10;
/** Wall-clock budget for starting new checks in a background due run. A check
 *  already in flight is allowed to finish, so the run can end slightly over
 *  budget; 180s plus the worst-case single check (~95s) stays under the 300s
 *  headless task timeout. */
export const BACKGROUND_RUN_BUDGET_MS = 180_000;
/** Stagger between individual background checks. */
export const BACKGROUND_STAGGER_MS = 15_000;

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
    return BACKGROUND_STAGGER_MS;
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

export type CheckDueProductsOptions = {
  /** Wall-clock budget for starting new checks; defaults to BACKGROUND_RUN_BUDGET_MS. */
  budgetMs?: number;
  /** Injectable clock (epoch ms) used for due selection and budget accounting. */
  now?: () => number;
};

/**
 * Bounded background due run: at most `limit` trackers, Daily first, oldest
 * checked first, and no new check started once the next stagger would exceed
 * the budget. A check already in flight may finish over budget.
 */
export async function checkDueProducts(
  limit = BACKGROUND_CHECK_LIMIT,
  options: CheckDueProductsOptions = {}
): Promise<void> {
  await checkActiveProducts(limit, false, 'background', {
    budgetMs: options.budgetMs ?? BACKGROUND_RUN_BUDGET_MS,
    now: options.now
  });
}

/** Manual "Recheck all" passes `products.length` and is never budgeted. */
export async function checkAllActiveProducts(limit = 8): Promise<void> {
  await checkActiveProducts(limit, true, 'manual_batch');
}

/** Forced background run (runTestOnce diagnostics); stays unbudgeted. */
export async function checkAllActiveProductsFromBackground(limit = 8): Promise<void> {
  await checkActiveProducts(limit, true, 'background');
}

/**
 * True when at least one active, non-archived tracker is due for a background
 * check (including the Daily grace window). The app uses this on launch and
 * foreground to queue a one-off catch-up run when WorkManager missed a run.
 */
export async function hasDueBackgroundChecks(now: number = Date.now()): Promise<boolean> {
  const products = await listTrackedProducts();
  return products.some((product) =>
    product.isActive &&
    !product.isArchived &&
    isDueForBackgroundCheck(product.lastCheckedAt, product.checkPreference, product.siteKey, now)
  );
}

/**
 * Background checks run in bounded batches. Daily trackers come first so a
 * backlog of lower-frequency due trackers cannot consume the batch before
 * them; within the Daily tier and within the remaining trackers, sort by last
 * check time (oldest/never first) so recently checked trackers cannot keep
 * occupying the batch and starve the rest. `updatedAt` is intentionally not
 * used: every successful or failed check stamps it with now, which would keep
 * re-selecting the same trackers.
 */
export function orderBackgroundCheckCandidates(products: TrackedProduct[]): TrackedProduct[] {
  return [...products].sort((left, right) => {
    const leftIsDaily = normalizeCheckPreference(left.checkPreference) === 'daily';
    const rightIsDaily = normalizeCheckPreference(right.checkPreference) === 'daily';
    if (leftIsDaily !== rightIsDaily) {
      return leftIsDaily ? -1 : 1;
    }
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

type ActiveCheckOptions = {
  budgetMs?: number;
  now?: () => number;
};

async function checkActiveProducts(
  limit: number,
  force: boolean,
  source: SnapshotSource,
  options: ActiveCheckOptions = {}
): Promise<void> {
  const now = options.now ?? Date.now;
  const startedAt = now();
  const products = await listTrackedProducts();
  const selectionNow = now();
  const dueProducts = orderBackgroundCheckCandidates(products
    .filter((product) => product.isActive && !product.isArchived)
    .filter((product) => force || isDueForBackgroundCheck(product.lastCheckedAt, product.checkPreference, product.siteKey, selectionNow)))
    .slice(0, limit);

  const staggerMs = staggerDelayMs(source);
  const budgetMs = options.budgetMs;

  for (let i = 0; i < dueProducts.length; i++) {
    if (i > 0) {
      // Stop before waiting out another stagger when that wait alone would
      // push the run past its budget. A check already in flight is never
      // interrupted, so the run may finish a little over budget.
      if (budgetMs !== undefined && now() - startedAt + staggerMs > budgetMs) {
        break;
      }
      await delay(staggerMs);
    }

    await checkProductNow(dueProducts[i], source);
  }
}
