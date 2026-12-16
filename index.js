/**
 * @format
 */

import { AppRegistry, NativeModules } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { runDiscoveryBackgroundRefresh } from './src/domain/discoveryBackground';
import { runBackgroundUpdateCheck } from './src/domain/updateBackground';
import { checkAllActiveProductsFromBackground, checkDueProducts } from './src/domain/checker';
import {
  checkWatchedLinksInBackground,
  WATCHED_LINK_BACKGROUND_BUDGET_MS,
  WATCHED_LINK_BACKGROUND_LIMIT
} from './src/domain/watchedLinksChecker';
import {
  markBackgroundRunCompleted,
  markBackgroundRunFailed,
  markBackgroundRunStarted
} from './src/domain/backgroundStatus';
import {
  markWatchedListRunCompleted,
  markWatchedListRunFailed,
  markWatchedListRunStarted
} from './src/domain/watchedListBackgroundStatus';

AppRegistry.registerComponent(appName, () => App);

AppRegistry.registerHeadlessTask('QeematBackgroundPriceCheck', () => async (taskData) => {
  await markBackgroundRunStarted(taskData?.source ?? 'headless', Boolean(taskData?.force));

  try {
    if (taskData?.force) {
      await checkAllActiveProductsFromBackground();
      await markBackgroundRunCompleted();
      return;
    }

    await checkDueProducts();
    await markBackgroundRunCompleted();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Background check failed.';
    await markBackgroundRunFailed(message);
    throw error;
  }
});

AppRegistry.registerHeadlessTask('QeematBackgroundUpdateCheck', () => runBackgroundUpdateCheck);

AppRegistry.registerHeadlessTask('QeematBackgroundDiscoveryRefresh', () => async (taskData) => {
  try {
    await runDiscoveryBackgroundRefresh();
    if (typeof taskData?.completionToken === 'string') { NativeModules.QeematBackgroundCheck?.completeDiscovery?.(taskData.completionToken, true); }
  } catch (error) {
    if (typeof taskData?.completionToken === 'string') { NativeModules.QeematBackgroundCheck?.completeDiscovery?.(taskData.completionToken, false); }
    throw error;
  }
});

// Dedicated watched-list refresh (3-hourly WorkManager job, independent of the
// discovery batch): due lists only, oldest/never-checked first, at most two per
// run inside a 180s start budget. Marking status powers Settings diagnostics.
AppRegistry.registerHeadlessTask('QeematBackgroundWatchedListRefresh', () => async (taskData) => {
  await markWatchedListRunStarted(taskData?.source ?? 'headless');
  try {
    const results = await checkWatchedLinksInBackground({
      limit: WATCHED_LINK_BACKGROUND_LIMIT,
      dueOnly: true,
      budgetMs: WATCHED_LINK_BACKGROUND_BUDGET_MS
    });
    await markWatchedListRunCompleted({
      checked: results.length,
      newProducts: results.reduce((total, result) => total + (result.ok ? result.newProducts.length : 0), 0),
      failed: results.filter((result) => !result.ok).length
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Watched-list background refresh failed.';
    await markWatchedListRunFailed(message);
    throw error;
  }
});
