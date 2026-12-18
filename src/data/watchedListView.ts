import AsyncStorage from '@react-native-async-storage/async-storage';

export type WatchedListViewMode = 'list' | 'grid';

export const WATCHED_LIST_VIEW_KEY = 'qeemat.watched.list-view.v1';

export async function getWatchedListViewMode(): Promise<WatchedListViewMode> {
  try {
    const stored = await AsyncStorage.getItem(WATCHED_LIST_VIEW_KEY);
    return stored === 'grid' ? 'grid' : 'list';
  } catch {
    return 'list';
  }
}

export async function saveWatchedListViewMode(mode: WatchedListViewMode): Promise<void> {
  await AsyncStorage.setItem(WATCHED_LIST_VIEW_KEY, mode);
}
