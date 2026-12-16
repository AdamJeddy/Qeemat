jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getBackgroundStatus, markBackgroundSchedule } from '../backgroundStatus';

const STATUS_KEY = 'qeemat.background-status.v1';

describe('background status', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('ignores the removed preferred-hour/interval fields from older status records', async () => {
    await AsyncStorage.setItem(STATUS_KEY, JSON.stringify({
      preferredHour: 9,
      intervalHours: 6,
      lastCompletedAt: '2026-12-16T15:02:32.335Z',
      lastSource: 'work-manager'
    }));

    const status = await getBackgroundStatus();
    expect(status).toEqual({
      lastCompletedAt: '2026-12-16T15:02:32.335Z',
      lastSource: 'work-manager'
    });
    expect(status).not.toHaveProperty('preferredHour');
  });

  it('records a schedule without storing a target hour', async () => {
    await AsyncStorage.setItem(STATUS_KEY, JSON.stringify({ preferredHour: 9, lastCompletedAt: '2026-12-15T00:00:00.000Z' }));
    const next = await markBackgroundSchedule();
    expect(next.lastScheduledAt).toEqual(expect.any(String));
    expect(next).not.toHaveProperty('preferredHour');
    expect(next.lastCompletedAt).toBe('2026-12-15T00:00:00.000Z');
    const stored = JSON.parse((await AsyncStorage.getItem(STATUS_KEY)) ?? '{}');
    expect(stored.preferredHour).toBeUndefined();
  });
});
