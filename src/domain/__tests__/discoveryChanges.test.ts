import {
  classifyDiscoveryChange,
  DISCOVERY_RECENT_OBSERVATION_LIMIT,
  discoveryChangePresentation,
  discoveryHistoryRows,
  discoveryListingKey,
  discoveryPricesCheckedLabel,
  DiscoveryObservation,
  DiscoverySeenBaseline
} from '../discoveryChanges';

const base: DiscoveryObservation = {
  priceMinor: 10000,
  currency: 'AED',
  availability: 'in_stock',
  observedAt: '2026-11-01T10:00:00.000Z'
};

function observation(overrides: Partial<DiscoveryObservation> = {}): DiscoveryObservation {
  return { ...base, ...overrides };
}

function seen(overrides: Partial<DiscoverySeenBaseline> = {}): DiscoverySeenBaseline {
  return { ...base, seenAt: '2026-11-01T11:00:00.000Z', ...overrides };
}

describe('discoveryListingKey', () => {
  it('matches the persisted history key identity and distinguishes url changes', () => {
    const product = { siteKey: 'noon' as const, id: 'shoe-1', url: 'https://www.noon.com/shoe' };
    expect(discoveryListingKey(product)).toBe(encodeURIComponent(JSON.stringify(['noon', 'shoe-1', 'https://www.noon.com/shoe'])));
    expect(discoveryListingKey(product)).not.toBe(discoveryListingKey({ ...product, url: 'https://www.noon.com/shoe?variant=2' }));
    expect(discoveryListingKey(product)).not.toBe(discoveryListingKey({ ...product, siteKey: 'amazon_ae' }));
  });
});

describe('classifyDiscoveryChange', () => {
  it('is new when the listing has no last-seen baseline', () => {
    const change = classifyDiscoveryChange(observation());
    expect(change).toEqual({ status: 'new', currency: 'AED' });
  });

  it('reports a lower price with a negative delta and the baseline it used', () => {
    const baseline = seen({ seenAt: '2026-11-01T11:00:00.000Z' });
    const change = classifyDiscoveryChange(observation({ priceMinor: 8000, observedAt: '2026-11-02T10:00:00.000Z' }), baseline);
    expect(change.status).toBe('down');
    expect(change.deltaMinor).toBe(-2000);
    expect(change.baseline).toEqual(baseline);
    expect(change.reason).toBeUndefined();
  });

  it('reports a higher price with a positive delta', () => {
    const change = classifyDiscoveryChange(observation({ priceMinor: 12500, observedAt: '2026-11-02T10:00:00.000Z' }), seen());
    expect(change.status).toBe('up');
    expect(change.deltaMinor).toBe(2500);
  });

  it('reports unchanged for a newer or identical observation at the same price', () => {
    expect(classifyDiscoveryChange(observation({ observedAt: '2026-11-02T10:00:00.000Z' }), seen())).toMatchObject({ status: 'unchanged', deltaMinor: 0 });
    expect(classifyDiscoveryChange(observation(), seen())).toMatchObject({ status: 'unchanged', deltaMinor: 0 });
  });

  it('is stale when the current observation is older than the last-seen observation', () => {
    const baseline = seen({ priceMinor: 9000, observedAt: '2026-11-05T10:00:00.000Z', seenAt: '2026-11-05T11:00:00.000Z' });
    const change = classifyDiscoveryChange(observation({ priceMinor: 12000, observedAt: '2026-11-02T10:00:00.000Z' }), baseline);
    expect(change).toMatchObject({ status: 'stale', reason: 'observation-time', baseline });
    expect(change.deltaMinor).toBeUndefined();
  });

  it('is stale when the same observation timestamp reports a different price', () => {
    const change = classifyDiscoveryChange(observation({ priceMinor: 12000 }), seen());
    expect(change).toMatchObject({ status: 'stale', reason: 'observation-time' });
    expect(change.deltaMinor).toBeUndefined();
  });

  it.each([
    ['current out of stock', { priceMinor: 8000, observedAt: '2026-11-02T10:00:00.000Z', availability: 'out_of_stock' as const }, seen(), 'out-of-stock'],
    ['last seen out of stock', { priceMinor: 8000, observedAt: '2026-11-02T10:00:00.000Z' }, seen({ availability: 'out_of_stock' }), 'out-of-stock'],
    ['current price range', { priceMinor: 8000, observedAt: '2026-11-02T10:00:00.000Z', hasPriceRange: true }, seen(), 'price-range'],
    ['last seen price range', { priceMinor: 8000, observedAt: '2026-11-02T10:00:00.000Z' }, seen({ hasPriceRange: true }), 'price-range'],
    ['missing current price', { priceMinor: undefined, observedAt: '2026-11-02T10:00:00.000Z' }, seen(), 'price-unavailable'],
    ['missing last-seen price', { priceMinor: 8000, observedAt: '2026-11-02T10:00:00.000Z' }, seen({ priceMinor: undefined }), 'price-unavailable'],
    ['changed currency', { priceMinor: 8000, observedAt: '2026-11-02T10:00:00.000Z', currency: 'USD' }, seen(), 'currency'],
    ['changed price basis', { priceMinor: 8000, observedAt: '2026-11-02T10:00:00.000Z', priceBasis: 'kg' as const }, seen(), 'price-basis']
  ])('is not-comparable for %s', (_label, current, baseline, reason) => {
    const change = classifyDiscoveryChange(observation(current), baseline);
    expect(change.status).toBe('not-comparable');
    expect(change.reason).toBe(reason);
    expect(change.deltaMinor).toBeUndefined();
  });

  it('does not show a direction for an out-of-stock or range change even when prices differ', () => {
    expect(classifyDiscoveryChange(observation({ priceMinor: 5000, observedAt: '2026-11-02T10:00:00.000Z', availability: 'out_of_stock' }), seen()).status).toBe('not-comparable');
    expect(classifyDiscoveryChange(observation({ priceMinor: 5000, observedAt: '2026-11-02T10:00:00.000Z', hasPriceRange: true }), seen()).status).toBe('not-comparable');
  });

  it('compares a single in-stock price with unknown availability when the price is defined', () => {
    const change = classifyDiscoveryChange(
      observation({ priceMinor: 8000, availability: 'unknown', observedAt: '2026-11-02T10:00:00.000Z' }),
      seen({ availability: 'unknown' })
    );
    expect(change).toMatchObject({ status: 'down', deltaMinor: -2000 });
  });

  it('handles malformed observation timestamps without claiming a direction', () => {
    const change = classifyDiscoveryChange(observation({ observedAt: 'not-a-date' }), seen());
    expect(change).toMatchObject({ status: 'stale', reason: 'observation-time' });
  });
});

describe('discoveryChangePresentation', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T12:00:00.000Z'));
  });
  afterEach(() => jest.restoreAllMocks());

  const current = observation({ priceMinor: 8000, observedAt: '2026-11-03T10:00:00.000Z' });
  const baseline = seen({ priceMinor: 10000, observedAt: '2026-11-01T10:00:00.000Z', seenAt: '2026-11-02T10:00:00.000Z' });

  it('returns nothing before a change has been classified', () => {
    expect(discoveryChangePresentation(current, undefined)).toBeUndefined();
  });

  it('words a drop with when it was last seen and checked', () => {
    const presentation = discoveryChangePresentation(current, classifyDiscoveryChange(current, baseline));
    expect(presentation).toMatchObject({
      direction: 'down',
      badgeText: 'AED 20 lower since you last saw it',
      rowText: 'Last seen yesterday at AED 100 · checked 2h ago',
      compareText: 'Last seen yesterday at AED 100',
      accessibilityText: 'AED 20 lower since you last saw it, Last seen yesterday at AED 100, checked 2h ago'
    });
  });

  it('words a rise and unchanged price without inventing a direction', () => {
    const higher = observation({ priceMinor: 12500, observedAt: '2026-11-03T10:00:00.000Z' });
    expect(discoveryChangePresentation(higher, classifyDiscoveryChange(higher, baseline))).toMatchObject({
      direction: 'up',
      badgeText: 'AED 25 higher since you last saw it'
    });

    const same = observation({ priceMinor: 10000, observedAt: '2026-11-03T10:00:00.000Z' });
    const presentation = discoveryChangePresentation(same, classifyDiscoveryChange(same, baseline));
    expect(presentation?.direction).toBeUndefined();
    expect(presentation?.rowText).toBe('Same price as when you last saw it (yesterday) · checked 2h ago');
    expect(presentation?.compareText).toBe('Same price as when you last saw it (yesterday)');
  });

  it('explains a stale cached observation instead of showing a direction', () => {
    const stale = observation({ priceMinor: 12000, observedAt: '2026-11-01T09:00:00.000Z' });
    const presentation = discoveryChangePresentation(stale, classifyDiscoveryChange(stale, baseline));
    expect(presentation?.direction).toBeUndefined();
    expect(presentation?.rowText).toBe('Price shown is older than your last visit (yesterday) · refresh to compare · checked 2d ago');
  });

  it('says first time rather than inventing a direction for a new sighting', () => {
    const presentation = discoveryChangePresentation(current, classifyDiscoveryChange(current));
    expect(presentation).toEqual({ compareText: 'First time seeing this price' });
  });

  it('does not claim a first-time price for out-of-stock, no-price or range listings', () => {
    expect(discoveryChangePresentation(
      observation({ priceMinor: undefined, availability: 'out_of_stock', observedAt: '2026-11-03T10:00:00.000Z' }),
      classifyDiscoveryChange(observation({ priceMinor: undefined, availability: 'out_of_stock', observedAt: '2026-11-03T10:00:00.000Z' }))
    )).toEqual({ compareText: 'First time seeing this listing · out of stock' });
    expect(discoveryChangePresentation(
      observation({ priceMinor: undefined, observedAt: '2026-11-03T10:00:00.000Z' }),
      classifyDiscoveryChange(observation({ priceMinor: undefined, observedAt: '2026-11-03T10:00:00.000Z' }))
    )).toEqual({ compareText: 'First time seeing this listing · price unavailable' });
    expect(discoveryChangePresentation(
      observation({ hasPriceRange: true, observedAt: '2026-11-03T10:00:00.000Z' }),
      classifyDiscoveryChange(observation({ hasPriceRange: true, observedAt: '2026-11-03T10:00:00.000Z' }))
    )).toEqual({ compareText: 'First time seeing this listing · price varies by variant' });
  });

  it('does not announce a restock when current availability is still unknown', () => {
    const observed = observation({ priceMinor: 8000, availability: 'unknown', observedAt: '2026-11-03T10:00:00.000Z' });
    const lastSeen = seen({ priceMinor: 10000, availability: 'out_of_stock', observedAt: '2026-11-01T10:00:00.000Z', seenAt: '2026-11-02T10:00:00.000Z' });
    const presentation = discoveryChangePresentation(observed, classifyDiscoveryChange(observed, lastSeen));
    expect(presentation?.compareText).toBe('Out of stock when you last saw it (yesterday) · current availability not confirmed');
    expect(presentation?.rowText).toBe('Out of stock when you last saw it (yesterday) · current availability not confirmed · checked 2h ago');
    expect(presentation?.accessibilityText).not.toMatch(/Back in stock|lower|higher/i);
  });

  it('handles out-of-stock, range, currency and basis states without any lower/higher wording', () => {
    const cases: [DiscoveryObservation, DiscoverySeenBaseline, string][] = [
      [observation({ priceMinor: 8000, availability: 'out_of_stock', observedAt: '2026-11-03T10:00:00.000Z' }), baseline, 'Out of stock now · last seen yesterday at AED 100'],
      [observation({ priceMinor: 8000, observedAt: '2026-11-03T10:00:00.000Z' }), seen({ priceMinor: 10000, availability: 'out_of_stock', observedAt: '2026-11-01T10:00:00.000Z', seenAt: '2026-11-02T10:00:00.000Z' }), 'Back in stock since you last saw it (out of stock yesterday)'],
      [observation({ priceMinor: 8000, hasPriceRange: true, observedAt: '2026-11-03T10:00:00.000Z' }), baseline, 'Not compared: price varies by variant · last seen yesterday'],
      [observation({ priceMinor: 8000, currency: 'USD', observedAt: '2026-11-03T10:00:00.000Z' }), baseline, 'Not compared: currency changed since you last saw it (yesterday)'],
      [observation({ priceMinor: 8000, priceBasis: 'kg', observedAt: '2026-11-03T10:00:00.000Z' }), baseline, 'Not compared: price basis changed since you last saw it (yesterday)'],
      [observation({ priceMinor: undefined, observedAt: '2026-11-03T10:00:00.000Z' }), baseline, 'Not compared: current price unavailable · last seen yesterday'],
      [observation({ priceMinor: 8000, observedAt: '2026-11-03T10:00:00.000Z' }), seen({ priceMinor: undefined, observedAt: '2026-11-01T10:00:00.000Z', seenAt: '2026-11-02T10:00:00.000Z' }), 'Not compared: last-seen price unavailable (yesterday)']
    ];
    for (const [item, seenBaseline, expected] of cases) {
      const presentation = discoveryChangePresentation(item, classifyDiscoveryChange(item, seenBaseline));
      expect(presentation?.direction).toBeUndefined();
      expect(presentation?.badgeText).toBeUndefined();
      expect(presentation?.rowText).toBe(`${expected} · checked 2h ago`);
      expect(presentation?.compareText).toBe(expected);
      expect(presentation?.accessibilityText).not.toMatch(/lower|higher/);
    }
  });
});

describe('discoveryHistoryRows', () => {
  const history: DiscoveryObservation[] = [
    observation({ priceMinor: 10000, observedAt: '2026-11-01T10:00:00.000Z' }),
    observation({ priceMinor: 9000, observedAt: '2026-11-02T10:00:00.000Z' }),
    observation({ priceMinor: 9000, observedAt: '2026-11-03T10:00:00.000Z' }),
    observation({ priceMinor: 9500, observedAt: '2026-11-04T10:00:00.000Z' }),
    observation({ priceMinor: 9500, availability: 'out_of_stock', observedAt: '2026-11-05T10:00:00.000Z' })
  ];

  it('returns newest first with deltas between consecutive local observations', () => {
    const rows = discoveryHistoryRows(history);
    expect(rows.map((row) => row.observedAt)).toEqual([
      '2026-11-05T10:00:00.000Z',
      '2026-11-04T10:00:00.000Z',
      '2026-11-03T10:00:00.000Z',
      '2026-11-02T10:00:00.000Z',
      '2026-11-01T10:00:00.000Z'
    ]);
    expect(rows.map((row) => row.deltaText)).toEqual(['Not compared', 'AED 5 higher', 'No price change', 'AED 10 lower', 'First observation']);
    expect(rows[1]).toMatchObject({ direction: 'up', deltaMinor: 500 });
    expect(rows[3]).toMatchObject({ direction: 'down', deltaMinor: -1000 });
    expect(rows[0].direction).toBeUndefined();
    expect(rows[4].deltaMinor).toBeUndefined();
  });

  it('keeps the newest limited rows while still comparing the oldest shown row with its predecessor', () => {
    const rows = discoveryHistoryRows(history, 3);
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.observedAt)).toEqual([
      '2026-11-05T10:00:00.000Z',
      '2026-11-04T10:00:00.000Z',
      '2026-11-03T10:00:00.000Z'
    ]);
    expect(rows[2].deltaText).toBe('No price change');
  });

  it('does not claim a direction across a range, currency or basis change', () => {
    const rows = discoveryHistoryRows([
      observation({ priceMinor: 10000, observedAt: '2026-11-01T10:00:00.000Z' }),
      observation({ priceMinor: 8000, hasPriceRange: true, observedAt: '2026-11-02T10:00:00.000Z' }),
      observation({ priceMinor: 7000, observedAt: '2026-11-03T10:00:00.000Z' }),
      observation({ priceMinor: 6000, currency: 'USD', observedAt: '2026-11-04T10:00:00.000Z' }),
      observation({ priceMinor: 5000, priceBasis: 'kg', observedAt: '2026-11-05T10:00:00.000Z' })
    ]);
    expect(rows.map((row) => row.deltaText)).toEqual(['Not compared', 'Not compared', 'Not compared', 'Not compared', 'First observation']);
    expect(rows.every((row) => row.direction === undefined)).toBe(true);
  });

  it('retains the range flag so history can label a range observation as From', () => {
    const rows = discoveryHistoryRows([observation({ priceMinor: 24900, hasPriceRange: true, observedAt: '2026-11-01T10:00:00.000Z' })]);
    expect(rows[0]).toEqual(expect.objectContaining({ hasPriceRange: true, deltaText: 'First observation' }));
  });

  it('defaults to the recent observation limit', () => {
    const many = Array.from({ length: 9 }, (_, index) => observation({
      priceMinor: 10000 - index * 100,
      observedAt: `2026-11-0${index + 1}T10:00:00.000Z`
    }));
    const rows = discoveryHistoryRows(many);
    expect(rows).toHaveLength(DISCOVERY_RECENT_OBSERVATION_LIMIT);
    expect(rows[0].observedAt).toBe('2026-11-09T10:00:00.000Z');
    expect(rows[DISCOVERY_RECENT_OBSERVATION_LIMIT - 1].observedAt).toBe('2026-11-05T10:00:00.000Z');
  });
});

describe('discoveryPricesCheckedLabel', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-03T12:00:00.000Z'));
  });
  afterEach(() => jest.restoreAllMocks());

  it('names the shared check time when every offer was observed together', () => {
    expect(discoveryPricesCheckedLabel([
      { observedAt: '2026-11-03T10:00:00.000Z' },
      { observedAt: '2026-11-03T10:00:00.000Z' }
    ])).toBe('Prices checked 2h ago');
  });

  it('names both ends when offers were observed at different times', () => {
    expect(discoveryPricesCheckedLabel([
      { observedAt: '2026-11-03T10:00:00.000Z' },
      { observedAt: '2026-11-01T10:00:00.000Z' },
      { observedAt: '2026-11-02T10:00:00.000Z' }
    ])).toBe('Prices checked 2d ago to 2h ago');
    expect(discoveryPricesCheckedLabel([{ observedAt: '2026-11-02T11:00:00.000Z' }, { observedAt: '2026-11-03T10:00:00.000Z' }])).toBe('Prices checked yesterday to 2h ago');
  });

  it('does not pretend to know when the check happened for malformed data', () => {
    expect(discoveryPricesCheckedLabel([])).toBe('Prices checked at an unknown time');
    expect(discoveryPricesCheckedLabel([{ observedAt: 'nope' }])).toBe('Prices checked at an unknown time');
  });
});
