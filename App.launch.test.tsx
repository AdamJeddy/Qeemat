import React from 'react';
import renderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-clipboard/clipboard', () => ({ setString: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: require('react-native').View, SafeAreaView: require('react-native').View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('./src/domain/onboarding', () => ({ getOnboardingState: jest.fn().mockResolvedValue({ completed: true }), markOnboardingCompleted: jest.fn() }));
jest.mock('./src/components/UpdateNotice', () => ({ UpdateNotice: () => null }));
jest.mock('./src/domain/discoveryCatalog', () => ({ loadDiscoveryCatalog: jest.fn().mockResolvedValue({ products: [], stale: false, failedCollectionIds: [] }) }));
jest.mock('./src/domain/notifications', () => ({
  ...jest.requireActual('./src/domain/notifications'),
  getInitialWatchedListTarget: jest.fn(),
  consumeWatchedListTarget: jest.fn(),
  addWatchedListTargetListener: jest.fn(() => ({ remove: () => undefined }))
}));

import App from './App';
import { AppText } from './src/components/AppText';
import { addWatchedLink } from './src/data/watchedLinks';
import {
  addWatchedListTargetListener,
  consumeWatchedListTarget,
  getInitialWatchedListTarget
} from './src/domain/notifications';

const mockGetInitialTarget = jest.mocked(getInitialWatchedListTarget);
const mockConsumeTarget = jest.mocked(consumeWatchedListTarget);
const mockAddTargetListener = jest.mocked(addWatchedListTargetListener);
const watchedUrl = 'https://www.brandsforless.com/en-ae/new-arrivals/?max=300&min=125&size=men+shoe-size+eu+445&sub_cat=men+shoes+sports-shoes';

beforeEach(async () => {
  await AsyncStorage.clear();
  mockGetInitialTarget.mockReset();
  mockGetInitialTarget.mockResolvedValue(undefined);
  mockConsumeTarget.mockReset();
  mockConsumeTarget.mockResolvedValue(undefined);
  mockAddTargetListener.mockReset();
  mockAddTargetListener.mockImplementation(() => ({ remove: () => undefined }));
});

afterEach(() => {
  mockGetInitialTarget.mockReset();
  mockConsumeTarget.mockReset();
  mockAddTargetListener.mockClear();
});

test('opens on the watchlist when onboarding is complete', async () => {
  let tree: renderer.ReactTestRenderer;
  await act(async () => { tree = renderer.create(<App />); await new Promise<void>(resolve => setImmediate(resolve)); });
  const labels = tree!.root.findAllByType(AppText).map(node => node.props.children);
  expect(labels).toContain('Track a product or a list');
  expect(labels).not.toContain('Discover it. Track the price.');
  await act(async () => tree!.unmount());
});

test('opens the watched list targeted by a notification cold-start extra', async () => {
  const added = await addWatchedLink(watchedUrl);
  if (!added.ok) { throw new Error(added.message); }
  mockGetInitialTarget.mockResolvedValueOnce(added.link.id);
  let tree: renderer.ReactTestRenderer;
  await act(async () => { tree = renderer.create(<App />); await new Promise<void>(resolve => setImmediate(resolve)); });
  await act(async () => { await new Promise<void>(resolve => setImmediate(resolve)); });
  expect(tree!.root.findAllByProps({ testID: 'watched-list-screen' }).length).toBeGreaterThan(0);
  expect(tree!.root.findAllByProps({ accessibilityLabel: 'Remove watched list' }).length).toBeGreaterThan(0);
  await act(async () => tree!.unmount());
});

test('opens the watched list when a warm notification tap event arrives', async () => {
  const added = await addWatchedLink(watchedUrl);
  if (!added.ok) { throw new Error(added.message); }
  let emitTarget: ((watchedListId: string) => void) | undefined;
  mockGetInitialTarget.mockResolvedValueOnce(undefined);
  mockConsumeTarget.mockResolvedValue(undefined);
  mockAddTargetListener.mockImplementationOnce((listener) => {
    emitTarget = listener;
    return { remove: () => undefined };
  });
  let tree: renderer.ReactTestRenderer;
  await act(async () => { tree = renderer.create(<App />); await new Promise<void>(resolve => setImmediate(resolve)); });
  await act(async () => { await new Promise<void>(resolve => setImmediate(resolve)); });
  expect(emitTarget).toBeDefined();
  await act(async () => {
    emitTarget?.(added.link.id);
    await new Promise<void>(resolve => setImmediate(resolve));
  });
  expect(tree!.root.findAllByProps({ testID: 'watched-list-screen' }).length).toBeGreaterThan(0);
  await act(async () => tree!.unmount());
});
