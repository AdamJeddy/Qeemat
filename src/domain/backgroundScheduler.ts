import { NativeModules, Platform } from 'react-native';

type BackgroundCheckModule = {
  schedule?: () => Promise<boolean>;
  scheduleDiscovery?: () => Promise<boolean>;
  scheduleWatchedLists?: () => Promise<boolean>;
  waitForDiscoveryTimeout?: (milliseconds: number) => Promise<boolean>;
  scheduleUpdates?: () => Promise<boolean>;
  runOnce?: () => Promise<boolean>;
  runWatchedListsOnce?: () => Promise<boolean>;
  runTestOnce?: (delayMinutes: number) => Promise<boolean>;
  cancel?: () => Promise<boolean>;
  isBatteryOptimizationExempt?: () => Promise<boolean>;
  requestBatteryOptimizationExemption?: () => Promise<boolean>;
  openAppSystemSettings?: () => Promise<boolean>;
};

const backgroundCheck = NativeModules.QeematBackgroundCheck as BackgroundCheckModule | undefined;

export async function scheduleBackgroundChecks(): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.schedule) {
    return false;
  }

  return backgroundCheck.schedule();
}

export async function waitForDiscoveryTimeout(milliseconds: number): Promise<void> {
  if (Platform.OS === 'android' && backgroundCheck?.waitForDiscoveryTimeout) {
    await backgroundCheck.waitForDiscoveryTimeout(milliseconds);
  } else {
    await new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
  }
}

export async function scheduleDiscoveryChecks(): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.scheduleDiscovery) { return false; }
  return backgroundCheck.scheduleDiscovery();
}

export async function scheduleUpdateChecks(): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.scheduleUpdates) { return false; }
  return backgroundCheck.scheduleUpdates();
}

export async function scheduleWatchedListChecks(): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.scheduleWatchedLists) { return false; }
  return backgroundCheck.scheduleWatchedLists();
}

export async function runWatchedListCheckOnce(): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.runWatchedListsOnce) { return false; }
  return backgroundCheck.runWatchedListsOnce();
}

export async function runBackgroundCheckOnce(): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.runOnce) {
    return false;
  }

  return backgroundCheck.runOnce();
}

export async function runBackgroundTestOnce(delayMinutes = 2): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.runTestOnce) {
    return false;
  }

  return backgroundCheck.runTestOnce(delayMinutes);
}

export async function cancelBackgroundChecks(): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.cancel) {
    return false;
  }

  return backgroundCheck.cancel();
}

export async function checkBatteryOptimizationExempt(): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.isBatteryOptimizationExempt) {
    return false;
  }

  return backgroundCheck.isBatteryOptimizationExempt();
}

export async function requestBatteryOptimizationExemption(): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.requestBatteryOptimizationExemption) {
    return false;
  }

  return backgroundCheck.requestBatteryOptimizationExemption();
}

export async function openAppSystemSettings(): Promise<boolean> {
  if (Platform.OS !== 'android' || !backgroundCheck?.openAppSystemSettings) {
    return false;
  }

  return backgroundCheck.openAppSystemSettings();
}
