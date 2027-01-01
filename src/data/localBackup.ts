import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules } from 'react-native';

const BACKUP_FORMAT = 'qeemat-local-backup';
const BACKUP_VERSION = 1;
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

const EXACT_KEYS = new Set([
  'qeemat.local-store.v1',
  'qeemat.watched.links.v1',
  'qeemat.watched.links.v2.index',
  'qeemat.watched.activity.v1',
  'qeemat.watched.list-view.v1',
  'qeemat.discovery.preferences.v1',
  'qeemat.discovery.history.index.v1',
  'qeemat.discovery.seen.index.v1',
  'qeemat.discovery.feed-snapshot.v1',
  'qeemat.discovery.watch.v1',
  'qeemat.discovery.background-status.v1',
  'qeemat.discovery.search.sources.v1'
]);
const PREFIXES = [
  'qeemat.watched.links.v2.entry.',
  'qeemat.watched.product-history.v1.',
  'qeemat.discovery.history.v1.',
  'qeemat.discovery.seen.v1.'
];

type BackupPayload = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  entries: Array<[string, string]>;
};

type BackupModule = {
  exportJson(json: string): Promise<boolean>;
  importJson(): Promise<string | null>;
};

function getBackupModule(): BackupModule | undefined {
  return (NativeModules as typeof NativeModules & { QeematBackup?: BackupModule }).QeematBackup;
}

function isIncludedKey(key: string): boolean {
  return EXACT_KEYS.has(key) || PREFIXES.some((prefix) => key.startsWith(prefix));
}

function isPayload(value: unknown): value is BackupPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as Partial<BackupPayload>;
  return payload.format === BACKUP_FORMAT && payload.version === BACKUP_VERSION &&
    typeof payload.createdAt === 'string' && Array.isArray(payload.entries) &&
    payload.entries.every((entry) => Array.isArray(entry) && entry.length === 2 &&
      typeof entry[0] === 'string' && isIncludedKey(entry[0]) && typeof entry[1] === 'string');
}

export async function exportLocalBackup(): Promise<boolean> {
  const backupModule = getBackupModule();
  if (!backupModule) throw new Error('Backup files are only available in the Android app.');
  const keys = (await AsyncStorage.getAllKeys()).filter(isIncludedKey).sort();
  const values = await AsyncStorage.multiGet(keys);
  const entries = values.filter((entry): entry is [string, string] => entry[1] !== null);
  const payload: BackupPayload = { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: new Date().toISOString(), entries };
  const json = JSON.stringify(payload, null, 2);
  if (json.length > MAX_BACKUP_BYTES) throw new Error('This backup is larger than the supported 20 MB limit.');
  return backupModule.exportJson(json);
}

/** Replace the app's portable local data with a validated backup. */
export async function importLocalBackup(): Promise<boolean> {
  const backupModule = getBackupModule();
  if (!backupModule) throw new Error('Backup files are only available in the Android app.');
  const json = await backupModule.importJson();
  if (json === null) return false;
  if (json.length > MAX_BACKUP_BYTES) throw new Error('This backup is larger than the supported 20 MB limit.');
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { throw new Error('That file is not a valid Qeemat backup.'); }
  if (!isPayload(parsed)) throw new Error('That file is not a supported Qeemat backup.');

  const currentKeys = (await AsyncStorage.getAllKeys()).filter(isIncludedKey);
  const incomingKeys = new Set(parsed.entries.map(([key]) => key));
  const removeKeys = currentKeys.filter((key) => !incomingKeys.has(key));
  if (removeKeys.length) await AsyncStorage.multiRemove(removeKeys);
  if (parsed.entries.length) await AsyncStorage.multiSet(parsed.entries);
  return true;
}
