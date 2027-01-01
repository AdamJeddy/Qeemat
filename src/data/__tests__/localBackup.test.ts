jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules } from 'react-native';
import { exportLocalBackup, importLocalBackup } from '../localBackup';

const nativeBackup = NativeModules as typeof NativeModules & {
  QeematBackup?: { exportJson: jest.Mock; importJson: jest.Mock };
};

beforeEach(async () => {
  await AsyncStorage.clear();
  nativeBackup.QeematBackup = {
    exportJson: jest.fn().mockResolvedValue(true),
    importJson: jest.fn().mockResolvedValue(null)
  };
});

afterEach(() => {
  delete nativeBackup.QeematBackup;
});

describe('local Qeemat backups', () => {
  it('exports durable user data while leaving rebuildable caches out', async () => {
    await AsyncStorage.multiSet([
      ['qeemat.local-store.v1', '{"products":[]}'],
      ['qeemat.watched.links.v2.entry.a', '{"id":"a"}'],
      ['qeemat.discovery.preferences.v1', '{"completed":true}'],
      ['qeemat.discovery.source.v2.shoes', '{"products":[]}'],
      ['unrelated.key', 'value']
    ]);

    await expect(exportLocalBackup()).resolves.toBe(true);
    const json = nativeBackup.QeematBackup!.exportJson.mock.calls[0][0] as string;
    const backup = JSON.parse(json) as { format: string; entries: Array<[string, string]> };
    expect(backup.format).toBe('qeemat-local-backup');
    expect(backup.entries.map(([key]) => key)).toEqual([
      'qeemat.discovery.preferences.v1',
      'qeemat.local-store.v1',
      'qeemat.watched.links.v2.entry.a'
    ]);
  });

  it('replaces portable data and removes stale entries without touching caches', async () => {
    await AsyncStorage.multiSet([
      ['qeemat.local-store.v1', 'old'],
      ['qeemat.watched.product-history.v1.1', 'old history'],
      ['qeemat.discovery.source.v2.shoes', 'keep cache']
    ]);
    nativeBackup.QeematBackup!.importJson.mockResolvedValue(JSON.stringify({
      format: 'qeemat-local-backup',
      version: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      entries: [['qeemat.local-store.v1', 'restored'], ['qeemat.watched.links.v1', '[]']]
    }));

    await expect(importLocalBackup()).resolves.toBe(true);
    expect(await AsyncStorage.getItem('qeemat.local-store.v1')).toBe('restored');
    expect(await AsyncStorage.getItem('qeemat.watched.links.v1')).toBe('[]');
    expect(await AsyncStorage.getItem('qeemat.watched.product-history.v1.1')).toBeNull();
    expect(await AsyncStorage.getItem('qeemat.discovery.source.v2.shoes')).toBe('keep cache');
  });

  it('rejects unsupported or malformed files before changing storage', async () => {
    await AsyncStorage.setItem('qeemat.local-store.v1', 'keep');
    nativeBackup.QeematBackup!.importJson.mockResolvedValue('{"format":"other"}');

    await expect(importLocalBackup()).rejects.toThrow('not a supported Qeemat backup');
    expect(await AsyncStorage.getItem('qeemat.local-store.v1')).toBe('keep');
  });

  it('treats cancelling the file picker as no-op', async () => {
    await expect(importLocalBackup()).resolves.toBe(false);
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });
});
