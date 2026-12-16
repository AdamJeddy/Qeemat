import { Linking, NativeEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';

import { formatPrice } from './price';
import { Availability, ParsedProduct, TrackedProduct } from './types';

type NotificationModule = {
  areEnabled?: () => Promise<boolean>;
  notifyPriceAlert?: (title: string, message: string, notificationId: number) => Promise<boolean>;
  notifyWatchedListAlert?: (title: string, message: string, notificationId: number, watchedListId: string) => Promise<boolean>;
  getInitialWatchedListTarget?: () => Promise<string | null>;
  consumeWatchedListTarget?: () => Promise<string | null>;
  addListener?: (eventName: string) => void;
  removeListeners?: (count: number) => void;
  openNotificationSettings?: () => Promise<boolean>;
};

const notificationModule = NativeModules.QeematNotifications as NotificationModule | undefined;

export async function ensureNotificationPermission(promptIfNeeded = true): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }

  const nativeEnabled = await notificationModule?.areEnabled?.().catch(() => false);

  if (Platform.Version < 33) {
    return nativeEnabled ?? true;
  }

  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  const alreadyGranted = await PermissionsAndroid.check(permission);
  if (alreadyGranted) {
    return nativeEnabled ?? true;
  }

  if (!promptIfNeeded) {
    return false;
  }

  const result = await PermissionsAndroid.request(permission);
  if (result !== PermissionsAndroid.RESULTS.GRANTED) {
    return false;
  }

  return (await notificationModule?.areEnabled?.().catch(() => true)) ?? true;
}

export async function openNotificationSettings(): Promise<void> {
  if (Platform.OS === 'android' && notificationModule?.openNotificationSettings) {
    await notificationModule.openNotificationSettings();
    return;
  }

  await Linking.openSettings();
}

/**
 * Send a local Android notification through the existing price-alert channel.
 * Used by watched-link new-product alerts; no server or remote push is involved.
 */
export async function notifyLocalAlert(title: string, message: string, notificationId: number): Promise<boolean> {
  if (Platform.OS !== 'android' || !notificationModule?.notifyPriceAlert) {
    return false;
  }

  if (!(await ensureNotificationPermission(false))) {
    return false;
  }

  return notificationModule.notifyPriceAlert(title, message, notificationId).catch(() => false);
}

/**
 * Send the new-product notification for a watched list. Its PendingIntent
 * carries the watched-list id so tapping it opens that list rather than merely
 * launching the app. Falls back to the plain price-alert call on builds that
 * predate the watched-list native method.
 */
export async function notifyWatchedListAlert(
  title: string,
  message: string,
  notificationId: number,
  watchedListId: string
): Promise<boolean> {
  if (Platform.OS !== 'android' || !notificationModule) {
    return false;
  }

  if (!(await ensureNotificationPermission(false))) {
    return false;
  }

  if (notificationModule.notifyWatchedListAlert) {
    return notificationModule.notifyWatchedListAlert(title, message, notificationId, watchedListId).catch(() => false);
  }
  return notificationModule.notifyPriceAlert?.(title, message, notificationId).catch(() => false) ?? false;
}

const WATCHED_LIST_TARGET_EVENT = 'qeematWatchedListTarget';

/** Cold-start target from a watched-list notification, if the app was opened by one. */
export async function getInitialWatchedListTarget(): Promise<string | undefined> {
  if (Platform.OS !== 'android' || !notificationModule?.getInitialWatchedListTarget) {
    return undefined;
  }
  const target = await notificationModule.getInitialWatchedListTarget().catch(() => null);
  return typeof target === 'string' && target ? target : undefined;
}

/** Read and clear a pending target (warm tap fallback when AppState changes). */
export async function consumeWatchedListTarget(): Promise<string | undefined> {
  if (Platform.OS !== 'android' || !notificationModule?.consumeWatchedListTarget) {
    return undefined;
  }
  const target = await notificationModule.consumeWatchedListTarget().catch(() => null);
  return typeof target === 'string' && target ? target : undefined;
}

/** Subscribe to warm notification taps that arrive while the app is alive. */
export function addWatchedListTargetListener(listener: (watchedListId: string) => void): { remove: () => void } {
  if (Platform.OS !== 'android' || !notificationModule || typeof notificationModule.addListener !== 'function') {
    return { remove: () => undefined };
  }
  const emitter = new NativeEventEmitter(notificationModule as never);
  const subscription = emitter.addListener(WATCHED_LIST_TARGET_EVENT, (target: unknown) => {
    if (typeof target === 'string' && target) {
      listener(target);
    }
  });
  return { remove: () => subscription.remove() };
}

export async function maybeNotifyForCheck(
  product: TrackedProduct,
  parsed: ParsedProduct,
  previousPriceMinor?: number,
  newPriceMinor?: number,
  previousAvailability?: Availability
): Promise<void> {
  if (Platform.OS !== 'android' || !notificationModule?.notifyPriceAlert) {
    return;
  }

  if (!(await ensureNotificationPermission(false))) {
    return;
  }

  // OOS checks retain the last known price, so only alert on the transition.
  if (parsed.availability === 'out_of_stock') {
    if (previousAvailability !== 'out_of_stock') {
      const productLabel = formatProductLabel(product, parsed);
      await notificationModule.notifyPriceAlert(
        'Out of stock',
        `${productLabel} is currently out of stock.`,
        product.id
      ).catch(() => false);
    }
    return;
  }

  if (previousAvailability === 'out_of_stock' && parsed.availability === 'in_stock') {
    if (product.restockAlertEnabled !== false) {
      const productLabel = formatProductLabel(product, parsed);
      await notificationModule.notifyPriceAlert(
        'Back in stock',
        `${productLabel} is available again.`,
        product.id
      ).catch(() => false);
      return;
    }
  }

  const notification = buildNotification(product, parsed, previousPriceMinor, newPriceMinor);
  if (!notification) {
    return;
  }

  await notificationModule.notifyPriceAlert(notification.title, notification.message, product.id).catch(() => false);
}

function buildNotification(
  product: TrackedProduct,
  parsed: ParsedProduct,
  previousPriceMinor?: number,
  newPriceMinor?: number
): { title: string; message: string } | undefined {
  if (newPriceMinor === undefined) {
    return undefined;
  }

  const currency = parsed.currency ?? product.currency;
  const currentPrice = formatPrice(newPriceMinor, currency, parsed.priceBasis ?? product.priceBasis);
  const previousPrice = previousPriceMinor !== undefined ? formatPrice(previousPriceMinor, currency, product.priceBasis) : undefined;
  const productLabel = formatProductLabel(product, parsed);

  if (product.alertMode === 'target_price') {
    if (product.targetPriceMinor === undefined || newPriceMinor > product.targetPriceMinor) {
      return undefined;
    }

    return {
      title: 'Target price reached',
      message: `${productLabel} is now ${currentPrice}.`
    };
  }

  if (previousPriceMinor === undefined || previousPriceMinor === newPriceMinor) {
    return undefined;
  }

  const priceDrop = previousPriceMinor - newPriceMinor;
  if (product.alertMode === 'price_drop' && (priceDrop <= 0 || priceDrop < (product.minimumPriceDropMinor ?? 0))) {
    return undefined;
  }

  return {
    title: newPriceMinor < previousPriceMinor ? 'Price dropped' : 'Price changed',
    message: previousPrice ? `${productLabel} changed from ${previousPrice} to ${currentPrice}.` : `${productLabel} is now ${currentPrice}.`
  };
}

function formatProductLabel(product: TrackedProduct, parsed: ParsedProduct): string {
  const title = product.title || parsed.title;
  return product.variant ? `${title} (${product.variant.label})` : title;
}
