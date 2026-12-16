import {
  BACKGROUND_CHECK_LIMIT,
  BACKGROUND_RUN_BUDGET_MS,
  BACKGROUND_STAGGER_MS,
  checkAllActiveProducts,
  checkAllActiveProductsFromBackground,
  checkDueProducts,
  hasDueBackgroundChecks,
  orderBackgroundCheckCandidates
} from '../checker';
import {
  BACKGROUND_DUE_GRACE_MINUTES,
  isDueForBackgroundCheck,
  isDueForCheck,
  minimumCheckIntervalHours
} from '../dates';
import { fetchAndParseProduct } from '../parser';
import { TrackedProduct } from '../types';
import { listTrackedProducts, recordSuccessfulCheck } from '../../data/database';
import { maybeNotifyForCheck } from '../notifications';

jest.mock('../parser', () => ({
  fetchAndParseProduct: jest.fn()
}));

jest.mock('../../data/database', () => ({
  getTrackedProduct: jest.fn(),
  listTrackedProducts: jest.fn(),
  recordFailedCheck: jest.fn(),
  recordSuccessfulCheck: jest.fn()
}));

jest.mock('../notifications', () => ({
  maybeNotifyForCheck: jest.fn()
}));

const MINUTE = 60_000;
const HOUR = 3_600_000;
const BASE_NOW = new Date('2026-12-16T12:00:00.000Z').getTime();

const baseProduct: TrackedProduct = {
  id: 1,
  url: 'https://www.noon.com/uae-en/example/p/',
  canonicalUrl: 'https://www.noon.com/uae-en/example/p/',
  siteKey: 'noon',
  title: 'Example product',
  currency: 'AED',
  currentPriceMinor: 10000,
  alertMode: 'price_drop',
  checkPreference: 'daily',
  isActive: true,
  lastAvailability: 'in_stock',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-12-16T00:00:00.000Z'
};

function product(id: number, overrides: Partial<TrackedProduct> = {}): TrackedProduct {
  return {
    ...baseProduct,
    id,
    url: `https://www.noon.com/uae-en/example-${id}/p/`,
    canonicalUrl: `https://www.noon.com/uae-en/example-${id}/p/`,
    title: `Example ${id}`,
    ...overrides
  };
}

function iso(msAgo: number, at: number = BASE_NOW): string {
  return new Date(at - msAgo).toISOString();
}

type FetchCall = { url: string; startedAtMs: number };

function mockCommittedChecks(): void {
  (recordSuccessfulCheck as jest.Mock).mockImplementation(async (checked: TrackedProduct) => ({
    status: 'ok',
    previousPriceMinor: checked.currentPriceMinor ?? 0,
    newPriceMinor: checked.currentPriceMinor ?? 0,
    previousProduct: checked
  }));
  (maybeNotifyForCheck as jest.Mock).mockResolvedValue(undefined);
}

/**
 * Mocks fetch + persistence. Each fetch optionally advances the fake clock by
 * the given duration (repeating the last duration) to simulate a slow check.
 */
function mockChecks(durationsMs: number[] = []): FetchCall[] {
  const calls: FetchCall[] = [];
  mockCommittedChecks();
  (fetchAndParseProduct as jest.Mock).mockImplementation(async (url: string) => {
    const callIndex = calls.length;
    calls.push({ url, startedAtMs: Date.now() });
    const duration = durationsMs[Math.min(callIndex, durationsMs.length - 1)] ?? 0;
    if (duration > 0) {
      jest.setSystemTime(Date.now() + duration);
    }
    return {
      ok: true,
      product: {
        siteKey: 'noon',
        canonicalUrl: url,
        title: 'Checked product',
        priceMinor: 10000,
        currency: 'AED',
        availability: 'in_stock'
      }
    };
  });
  return calls;
}

function fetchedIds(calls: FetchCall[]): number[] {
  return calls.map((call) => {
    const match = /example-(\d+)\/p\//.exec(call.url);
    return match ? Number(match[1]) : -1;
  });
}

/**
 * Drives Jest fake timers until the check run settles, advancing one stagger
 * at a time so simulated check durations and waits stay in order.
 */
async function driveTimers<T>(promise: Promise<T>, stepMs: number = BACKGROUND_STAGGER_MS): Promise<T> {
  const pending = Symbol('pending');
  let outcome: T | typeof pending = pending;
  let failure: { error: unknown } | undefined;
  promise.then(
    (value) => { outcome = value; },
    (error) => { failure = { error }; }
  );
  for (let i = 0; i < 1000 && outcome === pending && !failure; i++) {
    if (jest.getTimerCount() > 0) {
      await jest.advanceTimersByTimeAsync(stepMs);
    } else {
      await Promise.resolve();
    }
  }
  if (failure) { throw failure.error; }
  if (outcome === pending) { throw new Error('Background check did not settle.'); }
  return outcome as T;
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers();
  jest.setSystemTime(BASE_NOW);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('background due grace', () => {
  it('treats never-checked trackers as due', () => {
    expect(isDueForBackgroundCheck(undefined, 'daily', 'noon', BASE_NOW)).toBe(true);
  });

  const dueCases: Array<[string, string, TrackedProduct['siteKey'] | undefined, number, boolean]> = [
    ['daily 24h ago', 'daily', undefined, 24 * HOUR, true],
    ['daily 23h50m ago (inside grace)', 'daily', undefined, 23 * HOUR + 50 * MINUTE, true],
    ['daily 23h49m ago (outside grace)', 'daily', undefined, 23 * HOUR + 49 * MINUTE, false],
    ['daily 23h45m ago', 'daily', undefined, 23 * HOUR + 45 * MINUTE, false],
    ['every_3_days 71h55m ago', 'every_3_days', undefined, 71 * HOUR + 55 * MINUTE, false],
    ['every_3_days 72h ago', 'every_3_days', undefined, 72 * HOUR, true],
    ['weekly 167h55m ago', 'weekly', undefined, 167 * HOUR + 55 * MINUTE, false],
    ['weekly 168h ago', 'weekly', undefined, 168 * HOUR, true],
    ['AYM daily 23h50m ago (site-clamped to 72h)', 'daily', 'ay_accessories', 23 * HOUR + 50 * MINUTE, false],
    ['AYM daily 71h55m ago (site-clamped to 72h)', 'daily', 'ay_accessories', 71 * HOUR + 55 * MINUTE, false],
    ['AYM daily 72h ago', 'daily', 'ay_accessories', 72 * HOUR, true]
  ];

  it.each(dueCases)('handles %s', (_label, preference, siteKey, msAgo, expected) => {
    expect(isDueForBackgroundCheck(iso(msAgo), preference, siteKey, BASE_NOW)).toBe(expected);
  });

  it('keeps isDueForCheck strict so UI due state does not inherit the grace window', () => {
    expect(isDueForCheck(iso(23 * HOUR + 50 * MINUTE), 'daily', 'noon')).toBe(false);
    expect(isDueForCheck(iso(24 * HOUR), 'daily', 'noon')).toBe(true);
  });

  it('exposes the 10-minute grace and the AYM 72h clamp for Daily', () => {
    expect(BACKGROUND_DUE_GRACE_MINUTES).toBe(10);
    expect(minimumCheckIntervalHours('daily', 'ay_accessories')).toBe(72);
  });
});

describe('background candidate priority and fairness', () => {
  it('orders Daily trackers before older or never-checked lower-frequency trackers', () => {
    const products = [
      product(1, { checkPreference: 'weekly', lastCheckedAt: iso(200 * HOUR) }),
      product(2, { checkPreference: 'every_3_days', lastCheckedAt: iso(100 * HOUR) }),
      product(3, { checkPreference: 'daily', lastCheckedAt: iso(25 * HOUR) }),
      product(4, { checkPreference: 'daily', lastCheckedAt: iso(30 * HOUR) }),
      product(5, { checkPreference: 'daily', lastCheckedAt: undefined }),
      product(6, { checkPreference: 'every_3_days', lastCheckedAt: iso(95 * HOUR) }),
      product(7, { checkPreference: 'weekly', lastCheckedAt: undefined })
    ];

    expect(orderBackgroundCheckCandidates(products).map((item) => item.id)).toEqual([5, 4, 3, 7, 1, 2, 6]);
  });

  it('breaks Daily ties by last check, then createdAt and id', () => {
    const products = [
      product(4, { lastCheckedAt: undefined, createdAt: '2026-01-01T00:00:00.000Z' }),
      product(2, { lastCheckedAt: undefined, createdAt: '2026-02-01T00:00:00.000Z' }),
      product(3, { lastCheckedAt: undefined, createdAt: '2026-01-01T00:00:00.000Z' }),
      product(1, { lastCheckedAt: iso(25 * HOUR), createdAt: '2025-01-01T00:00:00.000Z' })
    ];

    expect(orderBackgroundCheckCandidates(products).map((item) => item.id)).toEqual([3, 4, 2, 1]);
  });
});

describe('checkDueProducts due selection and priority', () => {
  it('applies Daily grace, strict site/lower-frequency intervals and active filters, with Daily first', async () => {
    const products = [
      product(1, { checkPreference: 'daily', lastCheckedAt: iso(23 * HOUR + 52 * MINUTE) }),
      product(2, { checkPreference: 'daily', lastCheckedAt: iso(23 * HOUR + 45 * MINUTE) }),
      product(3, { checkPreference: 'daily', lastCheckedAt: iso(30 * HOUR) }),
      product(4, { checkPreference: 'every_3_days', lastCheckedAt: iso(200 * HOUR) }),
      product(5, { checkPreference: 'every_3_days', lastCheckedAt: iso(71 * HOUR + 55 * MINUTE) }),
      product(6, { checkPreference: 'every_3_days', lastCheckedAt: undefined }),
      product(7, { checkPreference: 'weekly', lastCheckedAt: iso(170 * HOUR) }),
      product(8, { checkPreference: 'daily', siteKey: 'ay_accessories', lastCheckedAt: iso(23 * HOUR + 50 * MINUTE) }),
      product(9, { checkPreference: 'daily', siteKey: 'ay_accessories', lastCheckedAt: iso(72 * HOUR + MINUTE) }),
      product(10, { checkPreference: 'daily', isActive: false, lastCheckedAt: undefined }),
      product(11, { checkPreference: 'daily', isArchived: true, lastCheckedAt: undefined })
    ];
    (listTrackedProducts as jest.Mock).mockResolvedValue(products);
    const calls = mockChecks();

    await driveTimers(checkDueProducts(undefined));

    // Due Daily: 9 (72h01m, AYM strict), 3 (30h), 1 (23h52m, grace). Not due:
    // 2 (outside grace), 8 (AYM still inside 72h). Due lower-frequency: 6
    // (never), 4 (200h), 7 (170h). 10 and 11 are inactive/archived.
    expect(fetchedIds(calls)).toEqual([9, 3, 1, 6, 4, 7]);
    expect(recordSuccessfulCheck).toHaveBeenCalledTimes(6);
  });

  it('fills remaining capacity with every_3_days trackers only after due Daily trackers', async () => {
    const products = [
      product(1, { checkPreference: 'daily', lastCheckedAt: iso(30 * HOUR) }),
      product(2, { checkPreference: 'daily', lastCheckedAt: iso(24 * HOUR) }),
      product(3, { checkPreference: 'every_3_days', lastCheckedAt: iso(80 * HOUR) }),
      product(4, { checkPreference: 'every_3_days', lastCheckedAt: iso(100 * HOUR) })
    ];
    (listTrackedProducts as jest.Mock).mockResolvedValue(products);
    const calls = mockChecks();

    await driveTimers(checkDueProducts(3));

    expect(fetchedIds(calls)).toEqual([1, 2, 4]);
  });

  it('uses the injected clock for due selection and budget accounting', async () => {
    const injectedNow = BASE_NOW + 30 * 24 * HOUR;
    let tick = 0;
    const products = [
      product(1, { checkPreference: 'daily', lastCheckedAt: iso(23 * HOUR + 50 * MINUTE, injectedNow) }),
      product(2, { checkPreference: 'every_3_days', lastCheckedAt: undefined })
    ];
    (listTrackedProducts as jest.Mock).mockResolvedValue(products);
    mockCommittedChecks();
    const calls: FetchCall[] = [];
    (fetchAndParseProduct as jest.Mock).mockImplementation(async (url: string) => {
      calls.push({ url, startedAtMs: injectedNow + tick });
      tick += 100_000;
      return {
        ok: true,
        product: {
          siteKey: 'noon',
          canonicalUrl: url,
          title: 'Checked product',
          priceMinor: 10000,
          currency: 'AED',
          availability: 'in_stock'
        }
      };
    });

    await driveTimers(checkDueProducts(2, { now: () => injectedNow + tick, budgetMs: 100_000 }));

    // id1 is due only through the injected grace clock and must be picked
    // before id2; after its 100s simulated check, the next stagger would exceed
    // the 100s budget, so id2 is not started.
    expect(fetchedIds(calls)).toEqual([1]);
  });
});

describe('checkDueProducts budget and limit', () => {
  it('exposes the 10-check and 180s budget defaults with a 15s stagger', () => {
    expect(BACKGROUND_CHECK_LIMIT).toBe(10);
    expect(BACKGROUND_RUN_BUDGET_MS).toBe(180_000);
    expect(BACKGROUND_STAGGER_MS).toBe(15_000);
  });

  it('stops before waiting out a stagger that would take the run past the budget', async () => {
    const products = [1, 2, 3, 4].map((id) => product(id, { lastCheckedAt: iso((40 - id) * HOUR) }));
    (listTrackedProducts as jest.Mock).mockResolvedValue(products);
    const calls = mockChecks([25_000]);

    await driveTimers(checkDueProducts(4, { budgetMs: 35_000 }));

    // First check ends at 25s; the next stagger would end at 40s (> 35s), so it
    // is never waited out and no second check starts.
    expect(fetchedIds(calls)).toEqual([1]);
    expect(Date.now() - BASE_NOW).toBe(25_000);
  });

  it('defaults to a 10-tracker limit when checks are fast', async () => {
    const products = Array.from({ length: 12 }, (_, index) =>
      product(index + 1, { lastCheckedAt: iso((50 - index) * HOUR) }));
    (listTrackedProducts as jest.Mock).mockResolvedValue(products);
    const calls = mockChecks();

    await driveTimers(checkDueProducts(undefined));

    expect(fetchedIds(calls)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // 9 staggers = 135s, still inside the 180s budget.
    expect(Date.now() - BASE_NOW).toBe(9 * BACKGROUND_STAGGER_MS);
  });

  it('stops starting new checks at the default 180s budget with 25s checks', async () => {
    const products = [1, 2, 3, 4, 5, 6, 7, 8].map((id) => product(id, { lastCheckedAt: iso((40 - id) * HOUR) }));
    (listTrackedProducts as jest.Mock).mockResolvedValue(products);
    const calls = mockChecks([25_000]);

    await driveTimers(checkDueProducts(undefined));

    // Starts at 0, 40s, 80s, 120s and 160s. The fifth check finishes at 185s
    // (over budget); the next stagger would end at 200s (> 180s), so it stops.
    expect(fetchedIds(calls)).toEqual([1, 2, 3, 4, 5]);
    expect(calls.map((call) => call.startedAtMs - BASE_NOW)).toEqual([0, 40_000, 80_000, 120_000, 160_000]);
    expect(Date.now() - BASE_NOW).toBe(185_000);
  });

  it('does not abort an in-flight check and keeps a worst-case run inside the 300s headless cap', async () => {
    const products = [1, 2, 3, 4, 5, 6].map((id) => product(id, { lastCheckedAt: iso((40 - id) * HOUR) }));
    (listTrackedProducts as jest.Mock).mockResolvedValue(products);
    const calls = mockChecks([45_000, 45_000, 45_000, 95_000, 95_000, 95_000]);

    await driveTimers(checkDueProducts(6));

    // Three 45s checks run at 0s, 60s and 120s. At 165s the next stagger ends
    // exactly at the 180s budget, so a fourth check starts and runs 95s to
    // 275s (< 300s headless timeout). The next stagger would end at 290s.
    expect(fetchedIds(calls)).toEqual([1, 2, 3, 4]);
    expect(calls.map((call) => call.startedAtMs - BASE_NOW)).toEqual([0, 60_000, 120_000, 180_000]);
    expect(Date.now() - BASE_NOW).toBe(275_000);
    expect(Date.now() - BASE_NOW).toBeLessThan(300_000);
  });

  it('lets a single in-flight check finish over a small custom budget without starting another', async () => {
    const products = [1, 2, 3].map((id) => product(id, { lastCheckedAt: iso((40 - id) * HOUR) }));
    (listTrackedProducts as jest.Mock).mockResolvedValue(products);
    const calls = mockChecks([40_000, 40_000, 40_000]);

    await driveTimers(checkDueProducts(3, { budgetMs: 30_000 }));

    expect(fetchedIds(calls)).toEqual([1]);
    expect(Date.now() - BASE_NOW).toBe(40_000);
  });
});

describe('manual and forced batches stay unbudgeted', () => {
  it('manual Recheck all checks not-due trackers past the background budget', async () => {
    const products = [
      product(1, { lastCheckedAt: iso(4 * HOUR) }),
      product(2, { lastCheckedAt: iso(3 * HOUR) }),
      product(3, { lastCheckedAt: iso(2 * HOUR) }),
      product(4, { lastCheckedAt: iso(HOUR) })
    ];
    (listTrackedProducts as jest.Mock).mockResolvedValue(products);
    const calls = mockChecks([60_000, 60_000, 60_000, 60_000]);

    await driveTimers(checkAllActiveProducts(products.length), 1500);

    // All four are checked (force ignores due state), even though the run takes
    // 244.5s of simulated time, well past the 180s background budget.
    expect(fetchedIds(calls)).toEqual([1, 2, 3, 4]);
    expect(Date.now() - BASE_NOW).toBe(4 * 60_000 + 3 * 1500);
    expect(recordSuccessfulCheck).toHaveBeenCalledTimes(4);
    expect(recordSuccessfulCheck).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), expect.anything(), 'manual_batch');
  });

  it('forced background diagnostics remain unbudgeted and ignore due state', async () => {
    const products = Array.from({ length: 5 }, (_, index) =>
      product(index + 1, { lastCheckedAt: iso((5 - index) * HOUR) }));
    (listTrackedProducts as jest.Mock).mockResolvedValue(products);
    const calls = mockChecks([40_000, 40_000, 40_000, 40_000, 40_000]);

    await driveTimers(checkAllActiveProductsFromBackground(5));

    // Four checks would already exceed the 180s due-run budget, yet the forced
    // run checks all five (none are due; force ignores due state).
    expect(fetchedIds(calls)).toEqual([1, 2, 3, 4, 5]);
    expect(Date.now() - BASE_NOW).toBe(5 * 40_000 + 4 * BACKGROUND_STAGGER_MS);
    expect(recordSuccessfulCheck).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), expect.anything(), 'background');
  });
});

describe('hasDueBackgroundChecks', () => {
  it('returns false when only inactive, archived, site-clamped or outside-grace trackers remain', async () => {
    (listTrackedProducts as jest.Mock).mockResolvedValue([
      product(1, { checkPreference: 'daily', lastCheckedAt: iso(23 * HOUR + 45 * MINUTE) }),
      product(2, { checkPreference: 'every_3_days', lastCheckedAt: iso(71 * HOUR + 55 * MINUTE) }),
      product(3, { checkPreference: 'weekly', lastCheckedAt: iso(167 * HOUR + 55 * MINUTE) }),
      product(4, { checkPreference: 'daily', siteKey: 'ay_accessories', lastCheckedAt: iso(23 * HOUR + 50 * MINUTE) }),
      product(5, { checkPreference: 'daily', isActive: false, lastCheckedAt: undefined }),
      product(6, { checkPreference: 'daily', isArchived: true, lastCheckedAt: undefined })
    ]);

    await expect(hasDueBackgroundChecks(BASE_NOW)).resolves.toBe(false);
  });

  it('returns true when an active Daily tracker is inside the grace window', async () => {
    (listTrackedProducts as jest.Mock).mockResolvedValue([
      product(1, { checkPreference: 'every_3_days', lastCheckedAt: iso(71 * HOUR + 55 * MINUTE) }),
      product(2, { checkPreference: 'daily', lastCheckedAt: iso(23 * HOUR + 50 * MINUTE) })
    ]);

    // No explicit `now`: defaults to Date.now(), which fake timers pin to BASE_NOW.
    await expect(hasDueBackgroundChecks()).resolves.toBe(true);
  });

  it('returns true for an active never-checked tracker', async () => {
    (listTrackedProducts as jest.Mock).mockResolvedValue([
      product(1, { checkPreference: 'daily', lastCheckedAt: undefined })
    ]);

    await expect(hasDueBackgroundChecks(BASE_NOW)).resolves.toBe(true);
  });
});
