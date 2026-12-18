import React from 'react';
import { StyleSheet } from 'react-native';
import renderer, { act } from 'react-test-renderer';

import { ProductCard } from './ProductCard';
import { AppText } from './AppText';
import { SwipeGestureContext } from './SwipeableProductRow';
import { TrackedProduct } from '../domain/types';

const base: TrackedProduct = {
  id: 1,
  url: 'https://www.noon.com/shoe',
  canonicalUrl: 'https://www.noon.com/shoe',
  siteKey: 'noon',
  title: 'Running shoe',
  currency: 'AED',
  currentPriceMinor: 9000,
  previousPriceMinor: 9000,
  lastPriceChangeMinor: 10000,
  lastPriceChangeAt: '2026-11-01T00:00:00.000Z',
  alertMode: 'price_drop',
  checkPreference: 'daily',
  isActive: true,
  lastCheckedAt: '2026-11-10T00:00:00.000Z',
  lastAvailability: 'in_stock',
  lastErrorCode: 'ok',
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-11-10T00:00:00.000Z'
};

function cardText(product: TrackedProduct): string {
  let tree: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(<ProductCard product={product} onPress={jest.fn()} />);
  });
  return tree!.root.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ');
}

it('keeps showing the last actual price change after unchanged checks', () => {
  const text = cardText(base);
  expect(text).toContain('AED 10 lower');
});

it('updates the direction when a new price change is recorded', () => {
  const text = cardText({ ...base, currentPriceMinor: 10500, lastPriceChangeMinor: 10000 });
  expect(text).toContain('AED 5 higher');
});

it('hides the price change badge while the product is out of stock', () => {
  const text = cardText({ ...base, lastAvailability: 'out_of_stock' });
  expect(text).not.toContain('lower');
  expect(text).not.toContain('higher');
});

it('shows no direction badge when the product never changed price', () => {
  const text = cardText({ ...base, lastPriceChangeMinor: undefined, lastPriceChangeAt: undefined });
  expect(text).not.toContain('lower');
  expect(text).not.toContain('higher');
});

it('includes the tracked variant in the card accessibility label', () => {
  let tree: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <ProductCard
        product={{ ...base, variant: { id: 'size-m', label: 'Size: M', attributes: [{ name: 'Size', value: 'M' }] } }}
        onPress={jest.fn()}
      />
    );
  });

  const card = tree!.root.findAllByProps({ accessibilityRole: 'button' }).find((node) =>
    typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith('Running shoe')
  );
  expect(card?.props.accessibilityLabel).toContain('Running shoe');
  expect(card?.props.accessibilityLabel).toContain('Size: M');
});
it('gives the card a clean label and the out-of-stock remove action a 44dp target', () => {
  let tree: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(<ProductCard product={{ ...base, lastAvailability: 'out_of_stock' }} onPress={jest.fn()} onRemove={jest.fn()} />);
  });

  const card = tree!.root.findAllByProps({ accessibilityRole: 'button' }).find((node) =>
    typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith('Running shoe')
  );
  expect(card?.props.accessibilityLabel).toContain('Running shoe');
  expect(card?.props.accessibilityLabel).toContain('Out of stock');
  expect(card?.props.accessibilityLabel).toContain('Last checked');

  const remove = tree!.root.findAllByProps({ accessibilityLabel: 'Remove Running shoe from watchlist' })[0];
  expect(remove).toBeDefined();
  expect(remove.props.accessibilityRole).toBe('button');
  expect(StyleSheet.flatten(remove.props.style).minHeight).toBe(44);
  const cardPressable = tree!.root.findAllByProps({ testID: 'product-card-1' })
    .find((node) => typeof node.props.onPress === 'function')!;
  expect(cardPressable.findAllByProps({ accessibilityLabel: 'Remove Running shoe from watchlist' })).toHaveLength(0);
});

it('shows inline checking state and exposes recheck/remove accessibility actions', () => {
  const onRecheck = jest.fn();
  const onRemove = jest.fn();
  let tree: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <ProductCard product={base} onPress={jest.fn()} onRecheck={onRecheck} onRemove={onRemove} checking />
    );
  });

  const card = tree!.root.findAllByProps({ testID: 'product-card-1' })[0];
  expect(card.props.accessibilityState).toEqual({ selected: false, busy: true });
  expect(card.props.accessibilityLabel).toContain('Checking price');
  expect(tree!.root.findAllByProps({ children: 'Checking price…' }).length).toBeGreaterThan(0);
  expect(card.props.accessibilityActions).toEqual([
    { name: 'recheckPrice', label: 'Recheck price' },
    { name: 'removeFromWatchlist', label: 'Remove from watchlist' }
  ]);

  act(() => card.props.onAccessibilityAction({ nativeEvent: { actionName: 'recheckPrice' } }));
  expect(onRecheck).toHaveBeenCalledTimes(1);
  act(() => card.props.onAccessibilityAction({ nativeEvent: { actionName: 'removeFromWatchlist' } }));
  expect(onRemove).toHaveBeenCalledTimes(1);
});

it('renders a 44dp More actions button for product cards', () => {
  const onMore = jest.fn();
  let tree: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(<ProductCard product={base} onPress={jest.fn()} onMore={onMore} />);
  });

  const more = tree!.root.findAllByProps({ accessibilityLabel: 'More actions for Running shoe' })[0];
  expect(more).toBeDefined();
  const moreStyle = StyleSheet.flatten(more.props.style({ pressed: false }));
  expect(moreStyle.width).toBe(44);
  expect(moreStyle.height).toBe(44);
  expect(moreStyle.marginRight ?? 0).toBeGreaterThanOrEqual(0);
  const card = tree!.root.findAllByProps({ testID: 'product-card-1' })
    .find((node) => typeof node.props.onPress === 'function')!;
  expect(card.findAllByProps({ accessibilityLabel: 'More actions for Running shoe' })).toHaveLength(0);
  act(() => { more.props.onPress(); });
  expect(onMore).toHaveBeenCalledTimes(1);
});

it('describes only the enabled swipe actions in the accessibility hint', () => {
  let tree: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(<ProductCard product={base} onPress={jest.fn()} onRemove={jest.fn()} onMore={jest.fn()} />);
  });
  const removeOnly = tree!.root.findAllByProps({ testID: 'product-card-1' })
    .find((node) => typeof node.props.onPress === 'function')!;
  expect(removeOnly.props.accessibilityHint).toContain('Swipe left to remove');
  expect(removeOnly.props.accessibilityHint).not.toContain('Swipe right');

  act(() => {
    tree!.update(<ProductCard product={base} onPress={jest.fn()} onRemove={jest.fn()} onRecheck={jest.fn()} onMore={jest.fn()} />);
  });
  const both = tree!.root.findAllByProps({ testID: 'product-card-1' })
    .find((node) => typeof node.props.onPress === 'function')!;
  expect(both.props.accessibilityHint).toContain('Swipe right to recheck price');
  expect(both.props.accessibilityHint).toContain('swipe left to remove');
});

it('suppresses pointer presses after a swipe but keeps explicit accessibility actions working', () => {
  const onPress = jest.fn();
  const onMore = jest.fn();
  const onRecheck = jest.fn();
  let tree: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <SwipeGestureContext.Provider value={{ shouldSuppressPress: () => true }}>
        <ProductCard product={base} onPress={onPress} onMore={onMore} onRecheck={onRecheck} />
      </SwipeGestureContext.Provider>
    );
  });
  const card = tree!.root.findAllByProps({ testID: 'product-card-1' })
    .find((node) => typeof node.props.onPress === 'function')!;
  act(() => { card.props.onPress(); });
  expect(onPress).not.toHaveBeenCalled();
  act(() => { card.props.onAccessibilityAction({ nativeEvent: { actionName: 'recheckPrice' } }); });
  expect(onRecheck).toHaveBeenCalledTimes(1);
  const more = tree!.root.findAll((node) => node.props.accessibilityLabel === 'More actions for Running shoe' && typeof node.props.onPress === 'function')[0];
  act(() => { more.props.onPress(); });
  expect(onMore).not.toHaveBeenCalled();
});

it('keeps the footer and selection checkmark inside the main card press target', () => {
  const onPress = jest.fn();
  let tree: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(<ProductCard product={base} onPress={onPress} onMore={jest.fn()} />);
  });
  const card = tree!.root.findAllByProps({ testID: 'product-card-1' })
    .find((node) => typeof node.props.onPress === 'function')!;
  expect(card.findAllByType(AppText).map((node) => [node.props.children].flat().join('')).join(' ')).toContain('Last checked:');
  act(() => { card.props.onPress(); });
  expect(onPress).toHaveBeenCalledTimes(1);

  act(() => {
    tree!.update(<ProductCard product={base} onPress={onPress} onMore={jest.fn()} selected />);
  });
  const selectedCard = tree!.root.findAllByProps({ testID: 'product-card-1' })
    .find((node) => typeof node.props.onPress === 'function')!;
  expect(selectedCard.findAllByProps({ testID: 'product-card-selection-mark-1' }).length).toBeGreaterThan(0);
});
