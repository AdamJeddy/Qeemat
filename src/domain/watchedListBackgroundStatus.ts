import AsyncStorage from '@react-native-async-storage/async-storage';

import { nowIso } from './dates';

const WATCHED_LIST_BACKGROUND_STATUS_KEY = 'qeemat.watched-list-background-status.v1';

export type WatchedListBackgroundStatus = {
  lastScheduledAt?: string;
  lastStartedAt?: string;
  lastCompletedAt?: string;
  lastSource?: string;
  lastCheckedCount?: number;
  lastNewProductCount?: number;
  lastFailureCount?: number;
  lastError?: string;
};

const EMPTY_STATUS: WatchedListBackgroundStatus = {};

export async function getWatchedListBackgroundStatus(): Promise<WatchedListBackgroundStatus> {
  const raw = await AsyncStorage.getItem(WATCHED_LIST_BACKGROUND_STATUS_KEY);
  if (!raw) { return EMPTY_STATUS; }
  try {
    const parsed = JSON.parse(raw) as Partial<WatchedListBackgroundStatus>;
    return {
      ...(typeof parsed.lastScheduledAt === 'string' ? { lastScheduledAt: parsed.lastScheduledAt } : {}),
      ...(typeof parsed.lastStartedAt === 'string' ? { lastStartedAt: parsed.lastStartedAt } : {}),
      ...(typeof parsed.lastCompletedAt === 'string' ? { lastCompletedAt: parsed.lastCompletedAt } : {}),
      ...(typeof parsed.lastSource === 'string' ? { lastSource: parsed.lastSource } : {}),
      ...(typeof parsed.lastCheckedCount === 'number' && Number.isFinite(parsed.lastCheckedCount) ? { lastCheckedCount: parsed.lastCheckedCount } : {}),
      ...(typeof parsed.lastNewProductCount === 'number' && Number.isFinite(parsed.lastNewProductCount) ? { lastNewProductCount: parsed.lastNewProductCount } : {}),
      ...(typeof parsed.lastFailureCount === 'number' && Number.isFinite(parsed.lastFailureCount) ? { lastFailureCount: parsed.lastFailureCount } : {}),
      ...(typeof parsed.lastError === 'string' ? { lastError: parsed.lastError } : {})
    };
  } catch {
    return EMPTY_STATUS;
  }
}

export async function markWatchedListSchedule(): Promise<WatchedListBackgroundStatus> {
  return update({ lastScheduledAt: nowIso(), lastError: undefined });
}

export async function markWatchedListRunStarted(source: string): Promise<WatchedListBackgroundStatus> {
  return update({ lastStartedAt: nowIso(), lastSource: source, lastError: undefined });
}

export async function markWatchedListRunCompleted(summary: {
  checked: number;
  newProducts: number;
  failed: number;
}): Promise<WatchedListBackgroundStatus> {
  return update({
    lastCompletedAt: nowIso(),
    lastCheckedCount: summary.checked,
    lastNewProductCount: summary.newProducts,
    lastFailureCount: summary.failed,
    lastError: undefined
  });
}

export async function markWatchedListRunFailed(message: string): Promise<WatchedListBackgroundStatus> {
  return update({ lastError: message });
}

async function update(partial: Partial<WatchedListBackgroundStatus>): Promise<WatchedListBackgroundStatus> {
  const existing = await getWatchedListBackgroundStatus();
  const next = { ...existing, ...partial };
  await AsyncStorage.setItem(WATCHED_LIST_BACKGROUND_STATUS_KEY, JSON.stringify(next));
  return next;
}
