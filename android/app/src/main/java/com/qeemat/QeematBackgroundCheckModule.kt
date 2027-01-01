package com.qeemat

import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.concurrent.TimeUnit

private const val PERIODIC_WORK_NAME = "qeemat-price-check-periodic"
private const val ONE_TIME_WORK_NAME = "qeemat-price-check-now"
private const val WATCHED_LISTS_PERIODIC_WORK_NAME = "qeemat-watched-lists-periodic"
private const val WATCHED_LISTS_ONE_TIME_WORK_NAME = "qeemat-watched-lists-now"

class QeematBackgroundCheckModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "QeematBackgroundCheck"

  override fun getConstants(): Map<String, Any> =
      mapOf("appVersion" to BuildConfig.VERSION_NAME, "playStoreBuild" to BuildConfig.PLAY_STORE_BUILD)

  @ReactMethod
  fun schedule(promise: Promise) {
    try {
      // There is no preferred check hour: run due-only batches every 3 hours
      // (8 runs/day) so Daily trackers get first priority in each batch even
      // if WorkManager delays or skips an individual run. The first periodic
      // fallback starts 15 minutes after scheduling; opening the app already
      // catches up anything due immediately. CONNECTED avoids burning due
      // checks as failed fetches while the device is offline.
      val request =
          PeriodicWorkRequestBuilder<QeematBackgroundWorker>(3, TimeUnit.HOURS)
              .setInputData(Data.Builder().putBoolean("force", false).build())
              .setInitialDelay(15, TimeUnit.MINUTES)
              .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
              .addTag(PERIODIC_WORK_NAME)
              .build()

      WorkManager.getInstance(reactContext)
          .enqueueUniquePeriodicWork(
              PERIODIC_WORK_NAME,
              ExistingPeriodicWorkPolicy.UPDATE,
              request,
          )

      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QBG_SCHEDULE_FAILED", error)
    }
  }

  @ReactMethod
  fun scheduleUpdates(promise: Promise) {
    try {
      if (BuildConfig.PLAY_STORE_BUILD) {
        WorkManager.getInstance(reactContext).cancelUniqueWork("qeemat-update-check-periodic")
        promise.resolve(false)
        return
      }
      val request = PeriodicWorkRequestBuilder<QeematBackgroundWorker>(48, TimeUnit.HOURS)
          .setInitialDelay(48, TimeUnit.HOURS)
          .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
          .setInputData(Data.Builder().putString("task", "update").build())
          .build()
      WorkManager.getInstance(reactContext).enqueueUniquePeriodicWork(
          "qeemat-update-check-periodic", ExistingPeriodicWorkPolicy.KEEP, request)
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QBG_UPDATE_SCHEDULE_FAILED", error)
    }
  }

  /**
   * Dedicated watched-list refresh every 2 hours (independent of discovery).
   * JS checks due lists oldest-first, up to 6 per run
   * with a 180s start budget; refresh frequency is best effort. The first fallback
   * starts 15 minutes after scheduling; opening the app queues a due-only
   * one-off catch-up.
   */
  @ReactMethod
  fun scheduleWatchedLists(promise: Promise) {
    try {
      val request =
          PeriodicWorkRequestBuilder<QeematBackgroundWorker>(2, TimeUnit.HOURS)
              .setInputData(Data.Builder().putString("task", "watched-lists").build())
              .setInitialDelay(15, TimeUnit.MINUTES)
              .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
              .addTag(WATCHED_LISTS_PERIODIC_WORK_NAME)
              .build()
      WorkManager.getInstance(reactContext)
          .enqueueUniquePeriodicWork(
              WATCHED_LISTS_PERIODIC_WORK_NAME,
              ExistingPeriodicWorkPolicy.UPDATE,
              request,
          )
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QBG_WATCHED_LISTS_SCHEDULE_FAILED", error)
    }
  }

  @ReactMethod
  fun runWatchedListsOnce(promise: Promise) {
    try {
      val request =
          OneTimeWorkRequestBuilder<QeematBackgroundWorker>()
              .setInputData(Data.Builder().putString("task", "watched-lists").build())
              .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
              .addTag(WATCHED_LISTS_ONE_TIME_WORK_NAME)
              .build()
      WorkManager.getInstance(reactContext)
          .enqueueUniqueWork(
              WATCHED_LISTS_ONE_TIME_WORK_NAME,
              ExistingWorkPolicy.REPLACE,
              request,
          )
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QBG_WATCHED_LISTS_RUN_ONCE_FAILED", error)
    }
  }

  @ReactMethod
  fun waitForDiscoveryTimeout(milliseconds: Double, promise: Promise) {
    Handler(Looper.getMainLooper()).postDelayed({ promise.resolve(true) }, milliseconds.toLong().coerceIn(1, 60000))
  }

  @ReactMethod
  fun completeDiscovery(token: String, success: Boolean) {
    QeematDiscoveryWorker.complete(token, success)
  }

  @ReactMethod
  fun scheduleDiscovery(promise: Promise) {
    try {
      val request = PeriodicWorkRequestBuilder<QeematDiscoveryWorker>(6, TimeUnit.HOURS)
          .setInitialDelay(1, TimeUnit.MINUTES)
          .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
          .setInputData(Data.Builder().putString("task", "discovery").build())
          .build()
      val manager = WorkManager.getInstance(reactContext)
      // Clean up schedules from earlier development builds.
      manager.cancelUniqueWork("qeemat-discovery-refresh-periodic-v3")
      manager.cancelUniqueWork("qeemat-discovery-refresh-periodic-v7")
      manager.enqueueUniquePeriodicWork(
          "qeemat-discovery-refresh", ExistingPeriodicWorkPolicy.KEEP, request)
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QBG_DISCOVERY_SCHEDULE_FAILED", error)
    }
  }

  @ReactMethod
  fun runOnce(promise: Promise) {
    try {
      // Due-only: "Queue background check once" and the app-open catch-up run
      // the bounded, Daily-prioritized checkDueProducts() path. Forced
      // full-batch diagnostics stay in runTestOnce.
      val request =
          OneTimeWorkRequestBuilder<QeematBackgroundWorker>()
              .setInputData(Data.Builder().putBoolean("force", false).build())
              .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
              .addTag(ONE_TIME_WORK_NAME)
              .build()

      WorkManager.getInstance(reactContext)
          .enqueueUniqueWork(
              ONE_TIME_WORK_NAME,
              ExistingWorkPolicy.REPLACE,
              request,
          )

      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QBG_RUN_ONCE_FAILED", error)
    }
  }

  @ReactMethod
  fun runTestOnce(delayMinutes: Double, promise: Promise) {
    try {
      val minutes = delayMinutes.toLong().coerceIn(1, 60)
      // Diagnostics only: force=true checks active trackers even when not due.
      val request =
          OneTimeWorkRequestBuilder<QeematBackgroundWorker>()
              .setInitialDelay(minutes, TimeUnit.MINUTES)
              .setInputData(Data.Builder().putBoolean("force", true).build())
              .addTag("qeemat-price-check-test")
              .build()

      WorkManager.getInstance(reactContext)
          .enqueueUniqueWork(
              "qeemat-price-check-test",
              ExistingWorkPolicy.REPLACE,
              request,
          )

      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QBG_TEST_FAILED", error)
    }
  }

  @ReactMethod
  fun cancel(promise: Promise) {
    try {
      WorkManager.getInstance(reactContext).cancelUniqueWork(PERIODIC_WORK_NAME)
      WorkManager.getInstance(reactContext).cancelUniqueWork(ONE_TIME_WORK_NAME)
      WorkManager.getInstance(reactContext).cancelUniqueWork(WATCHED_LISTS_PERIODIC_WORK_NAME)
      WorkManager.getInstance(reactContext).cancelUniqueWork(WATCHED_LISTS_ONE_TIME_WORK_NAME)
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QBG_CANCEL_FAILED", error)
    }
  }

  @ReactMethod
  fun isBatteryOptimizationExempt(promise: Promise) {
    try {
      val powerManager = reactContext.getSystemService(PowerManager::class.java)
      promise.resolve(powerManager.isIgnoringBatteryOptimizations(reactContext.packageName))
    } catch (error: Exception) {
      promise.reject("QBG_BATTERY_CHECK_FAILED", error)
    }
  }

  @ReactMethod
  fun requestBatteryOptimizationExemption(promise: Promise) {
    try {
      val powerManager = reactContext.getSystemService(PowerManager::class.java)
      if (powerManager.isIgnoringBatteryOptimizations(reactContext.packageName)) {
        promise.resolve(true)
        return
      }

      // Play builds let the user manage battery settings on the app's system page.
      if (BuildConfig.PLAY_STORE_BUILD) {
        promise.resolve(false)
        return
      }

      val intent = android.content.Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
        data = android.net.Uri.parse("package:${reactContext.packageName}")
        addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      reactContext.startActivity(intent)
      promise.resolve(false)
    } catch (error: Exception) {
      promise.reject("QBG_BATTERY_REQUEST_FAILED", error)
    }
  }

  @ReactMethod
  fun openAppSystemSettings(promise: Promise) {
    try {
      val intent = android.content.Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
        data = android.net.Uri.parse("package:${reactContext.packageName}")
        addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      reactContext.startActivity(intent)
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QBG_APP_SETTINGS_FAILED", error)
    }
  }
}
