import React from 'react';
import renderer, { act } from 'react-test-renderer';

import { ActivityList } from './ActivityList';
import { AppText } from './AppText';
import type { ActivityEvent, TrackedProduct } from '../domain/types';
import type { WatchedListActivityEvent } from '../domain/watchedActivity';

const now = new Date(2026, 10, 14, 15, 0);

const product: TrackedProduct = {
  id: 1,
  url: 'https://www.noon.com/shoe',
  canonicalUrl: 'https://www.noon.com/shoe',
  siteKey: 'noon',
  title: 'Running shoe',
  currency: 'AED',
  currentPriceMinor: 39900,
  previousPriceMinor: 36000,
  alertMode: 'price_drop',
  checkPreference: 'daily',
  isActive: true,
  lastCheckedAt: '2026-11-14T09:05:00.000Z',
  lastAvailability: 'in_stock',
  lastErrorCode: 'ok',
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-11-14T09:05:00.000Z'
};

function event(id: number, date: Date, overrides: Partial<ActivityEvent> = {}): ActivityEvent {
  return {
    id,
    trackedProductId: 1,
    productTitle: 'Running shoe',
    newPriceMinor: 39900,
    currency: 'AED',
    priceDirection: 'up',
    previousPriceMinor: 36000,
    source: 'manual_batch',
    checkedAt: date.toISOString(),
    ...overrides
  };
}

function texts(tree: renderer.ReactTestRenderer): string {
  return tree.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' | ');
}

describe('ActivityList', () => {
  it('groups events by calendar day with counts and relative labels', () => {
    const events = [
      event(1, new Date(2026, 10, 14, 9, 5)),
      event(2, new Date(2026, 10, 13, 23, 30)),
      event(3, new Date(2026, 10, 10, 12, 0), { trackedProductId: 2 })
    ];
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <ActivityList events={events} productsById={new Map([[1, product]])} onOpenProduct={jest.fn()} now={now} />
      );
    });
    const content = texts(tree!);
    expect(content).toContain('Today');
    expect(content).toContain('1 change');
    expect(content).toContain('Yesterday');
    expect(content).toContain('Tue, 10 Nov');
    expect(tree!.root.findAllByProps({ accessibilityRole: 'header' }).length).toBeGreaterThanOrEqual(3);
    expect(tree!.root.findAllByProps({ accessibilityLabel: 'Today, 1 change' }).length).toBeGreaterThan(0);
  });

  it('renders price changes with an explicit delta, source and time', () => {
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <ActivityList events={[event(1, new Date(2026, 10, 14, 9, 5))]} productsById={new Map([[1, product]])} onOpenProduct={jest.fn()} now={now} />
      );
    });
    const content = texts(tree!);
    expect(content).toContain('AED 360');
    expect(content).toContain('AED 399');
    expect(content).toContain('+AED 39');
    expect(content).toContain('Recheck all');
    expect(content).toContain('9:05 AM');
  });

  it('labels first observation, restock and out-of-stock rows', () => {
    const events = [
      event(1, new Date(2026, 10, 14, 9, 5), { priceDirection: 'first', previousPriceMinor: undefined }),
      event(2, new Date(2026, 10, 13, 9, 5), { availability: 'in_stock', priceDirection: 'first', previousPriceMinor: 14900, newPriceMinor: 14900 }),
      event(3, new Date(2026, 10, 12, 9, 5), { availability: 'out_of_stock', priceDirection: 'first', previousPriceMinor: 14900, newPriceMinor: 14900 })
    ];
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <ActivityList events={events} productsById={new Map([[1, product]])} onOpenProduct={jest.fn()} now={now} />
      );
    });
    const content = texts(tree!);
    expect(content).toContain('Started tracking');
    expect(content).toContain('New');
    expect(content).toContain('Back in stock');
    expect(content).toContain('Out of stock');
  });

  it('marks deleted products and does not make their row tappable', () => {
    let tree: renderer.ReactTestRenderer;
    const open = jest.fn();
    act(() => {
      tree = renderer.create(
        <ActivityList
          events={[event(1, new Date(2026, 10, 14, 9, 5), { trackedProductId: 99 })]}
          productsById={new Map()}
          onOpenProduct={open}
          now={now}
        />
      );
    });
    expect(texts(tree!)).toContain('Product removed');
    expect(tree!.root.findAllByProps({ accessibilityRole: 'button' })).toHaveLength(0);
    expect(open).not.toHaveBeenCalled();
  });

  it('opens the product from a tappable row and exposes a descriptive label', () => {
    let tree: renderer.ReactTestRenderer;
    const open = jest.fn();
    act(() => {
      tree = renderer.create(
        <ActivityList events={[event(1, new Date(2026, 10, 14, 9, 5))]} productsById={new Map([[1, product]])} onOpenProduct={open} now={now} />
      );
    });
    const row = tree!.root.findAllByProps({}).find((node) => typeof node.props.onPress === 'function' && String(node.props.accessibilityLabel ?? '').includes('open product'));
    expect(row?.props.accessibilityLabel).toContain('Running shoe');
    expect(row?.props.accessibilityLabel).toContain('AED 399 was AED 360');
    expect(row?.props.accessibilityLabel).toContain('open product');
    act(() => { row?.props.onPress(); });
    expect(open).toHaveBeenCalledWith(1);
  });

  it('mixes watched-list new-product events into the same day timeline and opens the list', () => {
    const watched: WatchedListActivityEvent = {
      id: 4,
      watchedLinkId: 'zara_uae-demo',
      listLabel: 'Women — Dresses',
      siteKey: 'zara_uae',
      newProductCount: 2,
      firstNewProductTitle: 'Satin Midi Dress',
      firstNewProductImageUrl: 'https://static.zara.net/dress.jpg',
      firstNewProductPriceMinor: 24900,
      firstNewProductCurrency: 'AED',
      source: 'background',
      checkedAt: new Date(2026, 10, 14, 10, 5).toISOString()
    };
    const openList = jest.fn();
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <ActivityList
          events={[event(1, new Date(2026, 10, 14, 9, 5))]}
          watchedEvents={[watched]}
          productsById={new Map([[1, product]])}
          onOpenProduct={jest.fn()}
          onOpenWatchedList={openList}
          now={now}
        />
      );
    });
    const content = texts(tree!);
    expect(content).toContain('Today');
    expect(content).toContain('2 updates');
    expect(content).toContain('2 new products in Women — Dresses');
    expect(content).toContain('Satin Midi Dress');
    expect(content).toContain('AED 249');
    expect(content).toContain('Zara');
    expect(content).toContain('NEW');
    expect(content).toContain('Running shoe');
    expect(tree!.root.findAllByProps({ accessibilityLabel: 'Today, 2 updates' }).length).toBeGreaterThan(0);

    const row = tree!.root.findAllByProps({ testID: 'watched-activity-row-4' })[0];
    expect(row).toBeDefined();
    expect(row.props.accessibilityLabel).toContain('2 new products in Women — Dresses');
    expect(row.props.accessibilityLabel).toContain('open watched list');
    act(() => row.props.onPress());
    expect(openList).toHaveBeenCalledWith('zara_uae-demo');
  });

  it('keeps watched-only activity groups labelled as updates', () => {
    const watched: WatchedListActivityEvent = {
      id: 5,
      watchedLinkId: 'noon-demo',
      listLabel: 'Headphones & Earphones',
      siteKey: 'noon',
      newProductCount: 1,
      firstNewProductTitle: 'Wireless Headphones',
      firstNewProductPriceMinor: undefined,
      source: 'manual_single',
      checkedAt: new Date(2026, 10, 14, 9, 5).toISOString()
    };
    let tree: renderer.ReactTestRenderer;
    act(() => {
      tree = renderer.create(
        <ActivityList events={[]} watchedEvents={[watched]} productsById={new Map()} onOpenProduct={jest.fn()} onOpenWatchedList={jest.fn()} now={now} />
      );
    });
    expect(texts(tree!)).toContain('1 update');
    expect(texts(tree!)).toContain('1 new product in Headphones & Earphones');
    expect(texts(tree!)).toContain('Check now');
  });
});
