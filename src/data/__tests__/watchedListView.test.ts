jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';

import { getWatchedListViewMode, saveWatchedListViewMode, WATCHED_LIST_VIEW_KEY } from '../watchedListView';

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('defaults watched lists to list view and persists the chosen grid mode', async () => {
  await expect(getWatchedListViewMode()).resolves.toBe('list');
  await saveWatchedListViewMode('grid');
  await expect(getWatchedListViewMode()).resolves.toBe('grid');
  expect(await AsyncStorage.getItem(WATCHED_LIST_VIEW_KEY)).toBe('grid');
  await saveWatchedListViewMode('list');
  await expect(getWatchedListViewMode()).resolves.toBe('list');
});

test('falls back to list view for unknown or unreadable preferences', async () => {
  await AsyncStorage.setItem(WATCHED_LIST_VIEW_KEY, 'mosaic');
  await expect(getWatchedListViewMode()).resolves.toBe('list');
  const getItem = jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('storage unavailable'));
  await expect(getWatchedListViewMode()).resolves.toBe('list');
  getItem.mockRestore();
});
