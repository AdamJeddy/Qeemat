jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getWatchedListBackgroundStatus,
  markWatchedListRunCompleted,
  markWatchedListRunFailed,
  markWatchedListRunStarted,
  markWatchedListSchedule
} from '../watchedListBackgroundStatus';

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('tracks the dedicated watched-list schedule, run summary and failures', async () => {
  expect(await getWatchedListBackgroundStatus()).toEqual({});
  const scheduled = await markWatchedListSchedule();
  expect(scheduled.lastScheduledAt).toEqual(expect.any(String));

  await markWatchedListRunStarted('work-manager');
  const completed = await markWatchedListRunCompleted({ checked: 2, newProducts: 3, failed: 1 });
  expect(completed).toEqual(expect.objectContaining({
    lastSource: 'work-manager',
    lastCheckedCount: 2,
    lastNewProductCount: 3,
    lastFailureCount: 1,
    lastStartedAt: expect.any(String),
    lastCompletedAt: expect.any(String),
    lastError: undefined
  }));

  const failed = await markWatchedListRunFailed('offline');
  expect(failed.lastError).toBe('offline');
  expect(failed.lastCheckedCount).toBe(2);
});
