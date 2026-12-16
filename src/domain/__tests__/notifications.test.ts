jest.mock('react-native', () => ({
  Linking: { openSettings: jest.fn() },
  NativeModules: {
    QeematNotifications: {
      areEnabled: jest.fn().mockResolvedValue(true),
      notifyPriceAlert: jest.fn().mockResolvedValue(true),
      notifyWatchedListAlert: jest.fn().mockResolvedValue(true),
      getInitialWatchedListTarget: jest.fn().mockResolvedValue(null),
      consumeWatchedListTarget: jest.fn().mockResolvedValue(null)
    }
  },
  Platform: { OS: 'android', Version: 34 },
  PermissionsAndroid: {
    PERMISSIONS: { POST_NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS' },
    RESULTS: { GRANTED: 'granted' },
    check: jest.fn().mockResolvedValue(true),
    request: jest.fn()
  }
}));

import { NativeModules } from 'react-native';

import { consumeWatchedListTarget, getInitialWatchedListTarget, maybeNotifyForCheck, notifyLocalAlert, notifyWatchedListAlert } from '../notifications';
import { ParsedProduct, TrackedProduct } from '../types';

const product: TrackedProduct = {
  id: 7,
  url: 'https://www.levelshoes.com/example.html',
  canonicalUrl: 'https://www.levelshoes.com/example.html',
  siteKey: 'level_shoes',
  title: 'Example sneaker',
  currency: 'AED',
  currentPriceMinor: 50000,
  alertMode: 'price_drop',
  checkPreference: 'daily',
  isActive: true,
  variant: {
    id: 'SHOE-43',
    label: 'Size: EU 43',
    attributes: [{ name: 'Size', value: 'EU 43' }]
  },
  createdAt: '2026-07-31T00:00:00.000Z',
  updatedAt: '2026-07-31T00:00:00.000Z'
};

const outOfStock: ParsedProduct = {
  siteKey: 'level_shoes',
  canonicalUrl: product.canonicalUrl,
  title: product.title,
  currency: 'AED',
  availability: 'out_of_stock'
};

describe('variant notifications', () => {
  beforeEach(() => {
    jest.mocked(NativeModules.QeematNotifications.notifyPriceAlert).mockClear();
  });

  it('sends a generic local alert for watched-link new products', async () => {
    await expect(notifyLocalAlert('New BFL product', 'New Arrivals: Shoe 2', -3001)).resolves.toBe(true);
    expect(NativeModules.QeematNotifications.notifyPriceAlert).toHaveBeenCalledWith(
      'New BFL product',
      'New Arrivals: Shoe 2',
      -3001
    );
  });

  it('sends watched-list alerts with the target list id and reads notification taps', async () => {
    await expect(notifyWatchedListAlert('New Zara product', 'Women — Dresses: Satin Midi Dress', -3001, 'zara_uae-demo')).resolves.toBe(true);
    expect(NativeModules.QeematNotifications.notifyWatchedListAlert).toHaveBeenCalledWith(
      'New Zara product',
      'Women — Dresses: Satin Midi Dress',
      -3001,
      'zara_uae-demo'
    );

    jest.mocked(NativeModules.QeematNotifications.getInitialWatchedListTarget).mockResolvedValueOnce('zara_uae-demo');
    await expect(getInitialWatchedListTarget()).resolves.toBe('zara_uae-demo');
    jest.mocked(NativeModules.QeematNotifications.getInitialWatchedListTarget).mockResolvedValueOnce(null);
    await expect(getInitialWatchedListTarget()).resolves.toBeUndefined();

    jest.mocked(NativeModules.QeematNotifications.consumeWatchedListTarget).mockResolvedValueOnce('noon-demo');
    await expect(consumeWatchedListTarget()).resolves.toBe('noon-demo');
    jest.mocked(NativeModules.QeematNotifications.consumeWatchedListTarget).mockResolvedValueOnce(null);
    await expect(consumeWatchedListTarget()).resolves.toBeUndefined();
  });

  it('includes the saved option in an out-of-stock notification', async () => {
    await maybeNotifyForCheck(product, outOfStock, product.currentPriceMinor, undefined, 'in_stock');

    expect(NativeModules.QeematNotifications.notifyPriceAlert).toHaveBeenCalledWith(
      'Out of stock',
      'Example sneaker (Size: EU 43) is currently out of stock.',
      7
    );
  });

  it('notifies when an out-of-stock product returns to stock', async () => {
    const restocked: ParsedProduct = {
      ...outOfStock,
      availability: 'in_stock',
      priceMinor: 45000
    };

    await maybeNotifyForCheck(product, restocked, product.currentPriceMinor, restocked.priceMinor, 'out_of_stock');

    expect(NativeModules.QeematNotifications.notifyPriceAlert).toHaveBeenCalledWith(
      'Back in stock',
      'Example sneaker (Size: EU 43) is available again.',
      7
    );
  });

  it('respects a product setting that turns off back-in-stock alerts', async () => {
    const restocked: ParsedProduct = { ...outOfStock, availability: 'in_stock', priceMinor: 50000 };

    await maybeNotifyForCheck({ ...product, restockAlertEnabled: false }, restocked, product.currentPriceMinor, restocked.priceMinor, 'out_of_stock');

    expect(NativeModules.QeematNotifications.notifyPriceAlert).not.toHaveBeenCalled();
  });

  it('sends one restock alert for a Salomon size first tracked without a price', async () => {
    const tracker = { ...product, siteKey: 'salomon_gcc' as const, currentPriceMinor: undefined, restockAlertEnabled: true };
    const unavailable = { ...outOfStock, siteKey: 'salomon_gcc' as const };
    const restocked = { ...unavailable, availability: 'in_stock' as const, priceMinor: 45000 };
    await maybeNotifyForCheck(tracker, unavailable, undefined, undefined, 'out_of_stock');
    expect(NativeModules.QeematNotifications.notifyPriceAlert).not.toHaveBeenCalled();

    await maybeNotifyForCheck(tracker, restocked, undefined, restocked.priceMinor, 'out_of_stock');
    expect(NativeModules.QeematNotifications.notifyPriceAlert).toHaveBeenCalledWith(
      'Back in stock', 'Example sneaker (Size: EU 43) is available again.', 7
    );
    await maybeNotifyForCheck(tracker, restocked, restocked.priceMinor, restocked.priceMinor, 'in_stock');
    expect(NativeModules.QeematNotifications.notifyPriceAlert).toHaveBeenCalledTimes(1);
  });

  it('does not repeat a target-price alert while a product remains out of stock', async () => {
    await maybeNotifyForCheck(
      { ...product, alertMode: 'target_price', targetPriceMinor: 10000 },
      outOfStock,
      9000,
      9000,
      'out_of_stock'
    );

    expect(NativeModules.QeematNotifications.notifyPriceAlert).not.toHaveBeenCalled();
  });

  it('still sends a price-drop alert after restocking when the restock alert is disabled', async () => {
    const restocked: ParsedProduct = { ...outOfStock, availability: 'in_stock', priceMinor: 49000 };

    await maybeNotifyForCheck(
      { ...product, restockAlertEnabled: false, minimumPriceDropMinor: 1000 },
      restocked,
      50000,
      49000,
      'out_of_stock'
    );

    expect(NativeModules.QeematNotifications.notifyPriceAlert).toHaveBeenCalledWith(
      'Price dropped',
      'Example sneaker (Size: EU 43) changed from AED 500 to AED 490.',
      7
    );
  });

  it('only sends a price-drop alert when the configured minimum is met', async () => {
    const configuredProduct = { ...product, minimumPriceDropMinor: 1000 };
    const dropped: ParsedProduct = { ...outOfStock, availability: 'in_stock', priceMinor: 49500 };

    await maybeNotifyForCheck(configuredProduct, dropped, 50000, 49500, 'in_stock');

    expect(NativeModules.QeematNotifications.notifyPriceAlert).not.toHaveBeenCalled();

    await maybeNotifyForCheck(configuredProduct, dropped, 50000, 49000, 'in_stock');

    expect(NativeModules.QeematNotifications.notifyPriceAlert).toHaveBeenCalledWith(
      'Price dropped',
      'Example sneaker (Size: EU 43) changed from AED 500 to AED 490.',
      7
    );
  });
});
