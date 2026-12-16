import AsyncStorage from '@react-native-async-storage/async-storage';

import { nowIso } from './dates';

const BACKGROUND_STATUS_KEY = 'qeemat.background-status.v1';

/**
 * Diagnostics for the automatic background runs. There is no user-selected
 * check hour: due-only runs happen about every 3 hours and the app catches up
 * anything due when it is opened. Older stored status records may still carry
 * a `preferredHour` field; it is ignored.
 */
export type BackgroundStatus = {
  lastScheduledAt?: string;
  lastStartedAt?: string;
  lastCompletedAt?: string;
  lastSource?: string;
  lastForceRun?: boolean;
  lastRunError?: string;
};

const DEFAULT_BACKGROUND_STATUS: BackgroundStatus = {};

export async function getBackgroundStatus(): Promise<BackgroundStatus> {
  const raw = await AsyncStorage.getItem(BACKGROUND_STATUS_KEY);
  if (!raw) {
    return DEFAULT_BACKGROUND_STATUS;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<BackgroundStatus> & { preferredHour?: unknown };
    return {
      ...DEFAULT_BACKGROUND_STATUS,
      ...(typeof parsed.lastScheduledAt === 'string' ? { lastScheduledAt: parsed.lastScheduledAt } : {}),
      ...(typeof parsed.lastStartedAt === 'string' ? { lastStartedAt: parsed.lastStartedAt } : {}),
      ...(typeof parsed.lastCompletedAt === 'string' ? { lastCompletedAt: parsed.lastCompletedAt } : {}),
      ...(typeof parsed.lastSource === 'string' ? { lastSource: parsed.lastSource } : {}),
      ...(typeof parsed.lastForceRun === 'boolean' ? { lastForceRun: parsed.lastForceRun } : {}),
      ...(typeof parsed.lastRunError === 'string' ? { lastRunError: parsed.lastRunError } : {})
    };
  } catch {
    return DEFAULT_BACKGROUND_STATUS;
  }
}

export async function markBackgroundSchedule(): Promise<BackgroundStatus> {
  return updateBackgroundStatus({
    lastScheduledAt: nowIso(),
    lastRunError: undefined
  });
}

export async function markBackgroundRunStarted(source: string, force = false): Promise<BackgroundStatus> {
  return updateBackgroundStatus({
    lastStartedAt: nowIso(),
    lastSource: source,
    lastForceRun: force,
    lastRunError: undefined
  });
}

export async function markBackgroundRunCompleted(): Promise<BackgroundStatus> {
  return updateBackgroundStatus({
    lastCompletedAt: nowIso(),
    lastRunError: undefined
  });
}

export async function markBackgroundRunFailed(message: string): Promise<BackgroundStatus> {
  return updateBackgroundStatus({
    lastRunError: message
  });
}

async function updateBackgroundStatus(partial: Partial<BackgroundStatus>): Promise<BackgroundStatus> {
  const existing = await getBackgroundStatus();
  const next = {
    ...existing,
    ...partial
  };
  await AsyncStorage.setItem(BACKGROUND_STATUS_KEY, JSON.stringify(next));
  return next;
}
