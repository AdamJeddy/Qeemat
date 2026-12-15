import React from 'react';
import { ActivityIndicator } from 'react-native';
import renderer, { act } from 'react-test-renderer';

import { SearchCompareSheet, SearchCompareSheetProps } from '../SearchCompareSheet';
import { AppText } from '../AppText';
import { PrimaryButton } from '../PrimaryButton';
import { formatSnapshotTime } from '../../domain/dates';
import {
  classifyDiscoveryChange,
  DiscoveryChange,
  DiscoveryObservation,
  DiscoverySeenBaseline,
  discoveryListingKey
} from '../../domain/discoveryChanges';
import { DiscoveryOffer, DiscoveryProduct, DiscoveryProductGroup, TrackedProduct } from '../../domain/types';

const noonProduct: DiscoveryProduct = {
  id: 'noon:nike-af1',
  siteKey: 'noon',
  category: 'footwear',
  brand: 'Nike',
  title: 'Nike Air Force 1 07 Shoes',
  url: 'https://www.noon.com/uae-en/nike-air-force-1-07',
  imageUrl: 'https://example.com/nike-af1.png',
  priceMinor: 19900,
  previousPriceMinor: 24900,
  currency: 'AED',
  availability: 'in_stock',
  observedAt: '2026-11-14T08:00:00.000Z'
};

const amazonProduct: DiscoveryProduct = {
  id: 'amazon_ae:nike-af1',
  siteKey: 'amazon_ae',
  category: 'footwear',
  brand: 'Nike',
  title: 'Nike Air Force 1 07 Shoes',
  url: 'https://www.amazon.ae/dp/B000000001',
  priceMinor: 24900,
  currency: 'AED',
  availability: 'in_stock',
  observedAt: '2026-11-14T08:00:00.000Z'
};

const namshiProduct: DiscoveryProduct = {
  id: 'namshi:nike-af1',
  siteKey: 'namshi',
  category: 'footwear',
  brand: 'Nike',
  title: 'Nike Air Force 1 07 Shoes',
  url: 'https://www.namshi.com/nike-air-force-1-07',
  priceMinor: 21900,
  currency: 'AED',
  availability: 'in_stock',
  observedAt: '2026-11-14T08:00:00.000Z'
};

const trackedProduct: TrackedProduct = {
  id: 7,
  url: 'https://www.amazon.ae/dp/B000000001',
  canonicalUrl: 'https://www.amazon.ae/dp/B000000001',
  siteKey: 'amazon_ae',
  title: 'Nike Air Force 1 07 Shoes',
  currency: 'AED',
  currentPriceMinor: 24900,
  alertMode: 'price_drop',
  checkPreference: 'daily',
  isActive: true,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-11-14T08:00:00.000Z'
};

function offersFor(products: DiscoveryProduct[], comparable = true): DiscoveryOffer[] {
  return products.map((product, order) => ({ product, order, comparable, priceDeltaMinor: (product.priceMinor ?? 0) - 19900 }));
}

function makeGroup(overrides: Partial<DiscoveryProductGroup> = {}): DiscoveryProductGroup {
  const offers = offersFor([noonProduct, amazonProduct, namshiProduct]);
  return {
    id: 'nike-air-force-1-07-shoes',
    title: 'Nike Air Force 1 07 Shoes',
    brand: 'Nike',
    category: 'footwear',
    categories: ['footwear'],
    imageUrl: 'https://example.com/nike-af1.png',
    currency: 'AED',
    offers,
    bestOffer: offers[0],
    comparableOfferCount: 3,
    priceSpreadMinor: 5000,
    observedAt: '2026-11-14T08:00:00.000Z',
    ...overrides
  };
}

function seenBaseline(product: DiscoveryProduct, overrides: Partial<DiscoverySeenBaseline> = {}): DiscoverySeenBaseline {
  return {
    priceMinor: product.priceMinor,
    currency: product.currency,
    priceBasis: product.priceBasis,
    hasPriceRange: product.hasPriceRange,
    availability: product.availability,
    observedAt: product.observedAt,
    seenAt: '2026-11-14T07:00:00.000Z',
    ...overrides
  };
}

function changesFor(products: { product: DiscoveryProduct; baseline?: Partial<DiscoverySeenBaseline> }[]): Record<string, DiscoveryChange> {
  return Object.fromEntries(products.map(({ product, baseline }) => [
    discoveryListingKey(product),
    classifyDiscoveryChange(product, seenBaseline(product, baseline))
  ]));
}

function renderSheet(overrides: Partial<SearchCompareSheetProps> = {}) {
  const handlers = {
    onClose: jest.fn(),
    onTrack: jest.fn(),
    onOpenOffer: jest.fn(),
    onDismiss: jest.fn(),
    onMoreLikeThis: jest.fn(),
    onOpenTracker: jest.fn()
  };
  let tree: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(<SearchCompareSheet visible group={makeGroup()} {...handlers} {...overrides} />);
  });
  return { tree: tree!, handlers };
}

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-14T10:00:00.000Z'));
});
afterEach(() => jest.restoreAllMocks());

function sheetText(tree: renderer.ReactTestRenderer): string {
  return tree.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
}

describe('SearchCompareSheet', () => {
  it('claims the lowest price, best store and saving for a comparable group', () => {
    const { tree } = renderSheet();
    const text = sheetText(tree);

    expect(text).toContain('Compare prices');
    expect(text).toContain('Nike · Footwear');
    expect(text).toContain('Nike Air Force 1 07 Shoes');
    expect(text).toContain('AED 199');
    expect(text).toContain('Lowest at Noon');
    expect(text).toContain('Save AED 50 across 3 stores');
    expect(text).toContain('Prices checked');
    act(() => tree.unmount());
  });

  it('says prices are not directly comparable instead of claiming a lowest price', () => {
    const group = makeGroup({
      bestOffer: undefined,
      comparableOfferCount: 0,
      priceSpreadMinor: undefined,
      offers: offersFor([noonProduct, amazonProduct])
    });
    const { tree } = renderSheet({ group });
    const text = sheetText(tree);

    expect(text).toContain('These prices are not directly comparable');
    expect(text).not.toContain('Lowest at');
    expect(text).not.toContain('Save ');
    act(() => tree.unmount());
  });

  it('annotates the tracked product and opens the tracker', () => {
    const { tree, handlers } = renderSheet({ group: makeGroup({ trackedProduct }) });
    const text = sheetText(tree);

    expect(text).toContain('You track this at Amazon');
    act(() => tree.root.findAllByType(PrimaryButton).find((button) => button.props.label === 'Open tracker')!.props.onPress());
    expect(handlers.onOpenTracker).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('lists store prices lowest first', () => {
    const { tree } = renderSheet();
    const labels = tree.root
      .findAll((node) => typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith('Track ') && node.props.accessibilityLabel.endsWith(' price'))
      .map((node) => node.props.accessibilityLabel as string);
    expect([...new Set(labels)]).toEqual(['Track Noon price', 'Track Namshi price', 'Track Amazon price']);
  });

  it('shows the saving against the watched price when another store is cheaper', () => {
    const { tree } = renderSheet({ group: makeGroup({ trackedProduct }) });
    const text = sheetText(tree);
    expect(text).toContain('You track this at Amazon · AED 249');
    expect(text).toContain('AED 50 cheaper at Noon than your watched price');
  });

  it('summarizes the lowest price since the user last saw it without a previous-check claim', () => {
    const changes = changesFor([{
      product: noonProduct,
      baseline: { priceMinor: 21900, observedAt: '2026-11-13T08:00:00.000Z' }
    }]);
    const { tree } = renderSheet({ group: makeGroup({ previousBestPriceMinor: 21900 }), changes });
    const text = sheetText(tree);

    expect(text).toContain('AED 20 lower since you last saw it');
    expect(text).toContain('Last seen 3h ago at AED 219');
    expect(text).not.toContain('than the last check');
    expect(text).not.toContain('Lowest unchanged since the last check');
    act(() => tree.unmount());
  });

  it('lists a row per store with availability, since-last-seen context and no false direction', () => {
    const rangeProduct: DiscoveryProduct = {
      ...noonProduct,
      id: 'noon:range',
      title: 'Nike Air Force 1 07 Shoes',
      priceMinor: 24900,
      previousPriceMinor: 29900,
      hasPriceRange: true
    };
    const outOfStockProduct: DiscoveryProduct = {
      ...amazonProduct,
      id: 'amazon_ae:oos',
      priceMinor: 27900,
      availability: 'out_of_stock'
    };
    const unknownAvailabilityProduct: DiscoveryProduct = {
      ...namshiProduct,
      id: 'hm_uae:unknown',
      siteKey: 'hm_uae',
      priceMinor: 22900,
      availability: 'unknown'
    };
    const inStockProduct: DiscoveryProduct = { ...namshiProduct, id: 'namshi:cheapest', priceMinor: 21900 };
    const offers: DiscoveryOffer[] = [
      { product: inStockProduct, order: 0, comparable: true, priceDeltaMinor: 0 },
      { product: rangeProduct, order: 1, comparable: false },
      { product: outOfStockProduct, order: 2, comparable: false },
      { product: unknownAvailabilityProduct, order: 3, comparable: true, priceDeltaMinor: 1000 }
    ];
    const changes = changesFor([
      { product: inStockProduct, baseline: { priceMinor: 23900, observedAt: '2026-11-13T08:00:00.000Z' } },
      { product: rangeProduct, baseline: { priceMinor: 29900, observedAt: '2026-11-13T08:00:00.000Z', hasPriceRange: false } },
      { product: outOfStockProduct, baseline: { priceMinor: 29900, observedAt: '2026-11-13T08:00:00.000Z', availability: 'in_stock' } },
      { product: unknownAvailabilityProduct, baseline: { priceMinor: 22900, observedAt: '2026-11-13T08:00:00.000Z' } }
    ]);
    const { tree } = renderSheet({
      group: makeGroup({ offers, bestOffer: offers[0], comparableOfferCount: 2, priceSpreadMinor: 1000 }),
      changes
    });
    const text = sheetText(tree);

    expect(text).toContain('Prices across 4 stores');
    expect(text).toContain('Namshi');
    expect(text).toContain('Noon');
    expect(text).toContain('Amazon');
    expect(text).toContain('H&M');
    expect(text).toContain('From AED 249');
    expect(text).toContain('AED 20 lower since you last saw it');
    expect(text).toContain('Last seen 3h ago at AED 239');
    expect(text).toContain('Out of stock');
    expect(text).toContain('Out of stock now · last seen 3h ago at AED 299');
    expect(text).toContain('Availability not confirmed');
    expect(text).toContain('Same price as when you last saw it (3h ago)');
    expect(text).toContain('Not compared: price varies by variant · last seen 3h ago');
    expect(text).toContain('Prices checked 2h ago');
    expect(text).toContain('Checked 2h ago');
    expect(text).toContain('Not directly comparable · price varies by variant');
    expect(text).toContain('Not directly comparable · out of stock');
    expect(text).not.toContain('was AED');
    expect(text).not.toContain('AED 50 lower');
    act(() => tree.unmount());
  });

  it('shows recent local observations with dates, prices, availability and local deltas', () => {
    const history: DiscoveryObservation[] = [
      { ...noonProduct, priceMinor: 24900, observedAt: '2026-11-10T08:00:00.000Z' },
      { ...noonProduct, priceMinor: 23900, observedAt: '2026-11-11T08:00:00.000Z' },
      { ...noonProduct, priceMinor: 23900, observedAt: '2026-11-12T08:00:00.000Z' },
      { ...noonProduct, priceMinor: 21900, observedAt: '2026-11-13T08:00:00.000Z' },
      { ...noonProduct, priceMinor: 19900, observedAt: '2026-11-14T08:00:00.000Z' }
    ];
    const { tree } = renderSheet({ histories: { [discoveryListingKey(noonProduct)]: history } });
    const text = sheetText(tree);

    expect(text).toContain('Recent local observations');
    expect(text).toContain('Local checks only; deltas compare consecutive local checks, not full retailer history.');
    expect(text).toContain(formatSnapshotTime('2026-11-14T08:00:00.000Z'));
    expect(text).toContain('AED 20 lower');
    expect(text).toContain('No price change');
    expect(text).toContain('AED 10 lower');
    expect(text).toContain('First observation');
    expect(text).toContain('In stock');
    expect(text).not.toContain('Showing latest');
    act(() => tree.unmount());
  });

  it('limits recent observations and still compares the oldest shown row with its predecessor', () => {
    const prices = [10000, 11000, 12000, 13000, 9000, 8000, 7000];
    const history: DiscoveryObservation[] = prices.map((priceMinor, index) => ({
      ...noonProduct,
      priceMinor,
      observedAt: `2026-11-0${index + 1}T08:00:00.000Z`
    }));
    const { tree } = renderSheet({ histories: { [discoveryListingKey(noonProduct)]: history } });
    const text = sheetText(tree);

    expect(text).toContain('Showing latest 5 of 7 local checks; deltas compare consecutive local checks, not full retailer history.');
    expect(text).toContain(formatSnapshotTime('2026-11-03T08:00:00.000Z'));
    expect(text).not.toContain(formatSnapshotTime('2026-11-02T08:00:00.000Z'));
    expect(text).not.toContain('First observation');
    // 3 Nov (AED 120) is compared with 2 Nov (AED 110), even though 2 Nov is not displayed.
    expect(text).toContain('AED 10 higher');
    act(() => tree.unmount());
  });

  it('never claims a direction from out-of-stock or range observations in local history', () => {
    const history: DiscoveryObservation[] = [
      { ...noonProduct, priceMinor: 24900, observedAt: '2026-11-10T08:00:00.000Z' },
      { ...noonProduct, priceMinor: 19900, observedAt: '2026-11-11T08:00:00.000Z', availability: 'out_of_stock' },
      { ...noonProduct, priceMinor: 17900, observedAt: '2026-11-12T08:00:00.000Z' },
      { ...noonProduct, priceMinor: 14900, observedAt: '2026-11-13T08:00:00.000Z', hasPriceRange: true },
      { ...noonProduct, priceMinor: 13900, observedAt: '2026-11-14T08:00:00.000Z' }
    ];
    const { tree } = renderSheet({ histories: { [discoveryListingKey(noonProduct)]: history } });
    const text = sheetText(tree);

    expect(text).toContain('Recent local observations');
    expect(text).toContain('Out of stock');
    expect(text).toContain('Not compared');
    expect(text).not.toContain('lower');
    expect(text).not.toContain('higher');
    act(() => tree.unmount());
  });

  it('says first time rather than inventing a direction when no baseline exists', () => {
    const changes = { [discoveryListingKey(noonProduct)]: classifyDiscoveryChange(noonProduct) };
    const { tree } = renderSheet({ changes });
    const text = sheetText(tree);

    expect(text).toContain('First time seeing this price');
    expect(text).not.toContain('lower');
    expect(text).not.toContain('higher');
    act(() => tree.unmount());
  });

  it('does not call an out-of-stock first sighting a price', () => {
    const outOfStock: DiscoveryProduct = { ...noonProduct, priceMinor: undefined, availability: 'out_of_stock' };
    const offers = offersFor([outOfStock], false);
    const changes = { [discoveryListingKey(outOfStock)]: classifyDiscoveryChange(outOfStock) };
    const { tree } = renderSheet({
      group: makeGroup({ offers, bestOffer: undefined, comparableOfferCount: 0, priceSpreadMinor: undefined }),
      changes
    });
    const text = sheetText(tree);
    expect(text).toContain('First time seeing this listing · out of stock');
    expect(text).not.toContain('First time seeing this price');
    act(() => tree.unmount());
  });

  it('labels range observations in local history with From', () => {
    const history: DiscoveryObservation[] = [
      { ...noonProduct, priceMinor: 24900, hasPriceRange: true, observedAt: '2026-11-13T08:00:00.000Z' }
    ];
    const { tree } = renderSheet({ histories: { [discoveryListingKey(noonProduct)]: history } });
    const text = sheetText(tree);
    expect(text).toContain('From AED 249');
    expect(text).not.toContain('From AED 199');
    act(() => tree.unmount());
  });

  it('names both ends of the check window when offers were observed at different times', () => {
    const newest: DiscoveryProduct = { ...noonProduct, observedAt: '2026-11-14T08:00:00.000Z' };
    const middle: DiscoveryProduct = { ...amazonProduct, observedAt: '2026-11-14T07:00:00.000Z' };
    const oldest: DiscoveryProduct = { ...namshiProduct, observedAt: '2026-11-13T08:00:00.000Z' };
    const offers = offersFor([newest, middle, oldest]);
    const { tree } = renderSheet({ group: makeGroup({ offers, bestOffer: offers[0] }) });
    const text = sheetText(tree);

    expect(text).toContain('Prices checked yesterday to 2h ago');
    expect(text).not.toContain('Prices checked 2h ago');
    act(() => tree.unmount());
  });

  it('tracks the offer on the row that was pressed and shows the tracked/spinner states', () => {
    const group = makeGroup({ trackedProduct });
    const primary = renderSheet({ group, trackingOfferId: noonProduct.id });
    expect(primary.tree.root.findAllByType(ActivityIndicator)).toHaveLength(1);
    expect(sheetText(primary.tree)).toContain('Tracked');

    const secondary = renderSheet({ group });
    const trackNoon = secondary.tree.root.findAll(
      (node) => node.props.accessibilityLabel === 'Track Noon price' && typeof node.props.onPress === 'function'
    )[0];
    act(() => trackNoon.props.onPress());
    expect(secondary.handlers.onTrack).toHaveBeenCalledWith(group.offers[0]);

    const openAmazon = secondary.tree.root.findAll(
      (node) => node.props.accessibilityLabel === 'Open Amazon offer' && typeof node.props.onPress === 'function'
    )[0];
    act(() => openAmazon.props.onPress());
    expect(secondary.handlers.onOpenOffer).toHaveBeenCalledWith(group.offers[1]);

    act(() => primary.tree.unmount());
    act(() => secondary.tree.unmount());
  });

  it('closes, tracks the lowest price, dismisses and requests more like this', () => {
    const group = makeGroup();
    const { tree, handlers } = renderSheet({ group });
    const buttons = () => tree.root.findAllByType(PrimaryButton);

    act(() => tree.root.findAll((node) => node.props.accessibilityLabel === 'Close compare prices' && typeof node.props.onPress === 'function')[0].props.onPress());
    expect(handlers.onClose).toHaveBeenCalledTimes(1);

    act(() => buttons().find((button) => button.props.label === 'Track lowest price')!.props.onPress());
    expect(handlers.onTrack).toHaveBeenCalledWith(group.bestOffer);

    act(() => buttons().find((button) => button.props.label === 'Not interested')!.props.onPress());
    expect(handlers.onDismiss).toHaveBeenCalledTimes(1);

    act(() => buttons().find((button) => button.props.label === 'More like this')!.props.onPress());
    expect(handlers.onMoreLikeThis).toHaveBeenCalledWith('Nike');
    act(() => tree.unmount());
  });
});
