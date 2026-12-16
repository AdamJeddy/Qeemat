package com.qeemat

import android.Manifest
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

private const val PRICE_ALERT_CHANNEL_ID = "qeemat-price-alerts"
private const val PRICE_ALERT_CHANNEL_NAME = "Price alerts"
private const val UPDATE_CHANNEL_ID = "qeemat-app-updates"
private const val UPDATE_NOTIFICATION_ID = -1001
private const val EXTRA_WATCHED_LIST_ID = "qeematWatchedListId"
private const val WATCHED_LIST_TARGET_EVENT = "qeematWatchedListTarget"

class QeematNotificationsModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), ActivityEventListener {

  private var pendingWatchedListId: String? = null

  init {
    reactContext.addActivityEventListener(this)
  }

  override fun getName(): String = "QeematNotifications"

  @ReactMethod
  fun areEnabled(promise: Promise) {
    try {
      val notificationsEnabled = NotificationManagerCompat.from(reactContext).areNotificationsEnabled()
      val permissionGranted =
          Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
              ContextCompat.checkSelfPermission(
                  reactContext,
                  Manifest.permission.POST_NOTIFICATIONS,
              ) == PackageManager.PERMISSION_GRANTED

      promise.resolve(notificationsEnabled && permissionGranted)
    } catch (error: Exception) {
      promise.reject("QNOTIFY_STATUS_FAILED", error)
    }
  }

  @ReactMethod
  fun notifyPriceAlert(title: String, message: String, notificationId: Double, promise: Promise) {
    sendPriceAlert(title, message, notificationId, null, promise)
  }

  /**
   * Watched-list new-product notification. The tap PendingIntent carries the
   * watched-list id so JS can open that exact list (cold start reads the
   * activity intent; warm taps arrive through onNewIntent/DeviceEventEmitter).
   */
  @ReactMethod
  fun notifyWatchedListAlert(
      title: String,
      message: String,
      notificationId: Double,
      watchedListId: String,
      promise: Promise
  ) {
    sendPriceAlert(title, message, notificationId, watchedListId, promise)
  }

  private fun sendPriceAlert(
      title: String,
      message: String,
      notificationId: Double,
      watchedListId: String?,
      promise: Promise
  ) {
    try {
      if (!areNotificationsAllowed()) {
        promise.resolve(false)
        return
      }

      ensureNotificationChannel()

      val launchIntent =
          reactContext.packageManager.getLaunchIntentForPackage(reactContext.packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            if (watchedListId != null) {
              putExtra(EXTRA_WATCHED_LIST_ID, watchedListId)
            }
          }
      val pendingIntent =
          launchIntent?.let {
            PendingIntent.getActivity(
                reactContext,
                notificationId.toInt(),
                it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
          }

      val notification =
          NotificationCompat.Builder(reactContext, PRICE_ALERT_CHANNEL_ID)
              .setSmallIcon(R.mipmap.ic_launcher)
              .setContentTitle(title)
              .setContentText(message)
              .setStyle(NotificationCompat.BigTextStyle().bigText(message))
              .setAutoCancel(true)
              .setPriority(NotificationCompat.PRIORITY_DEFAULT)
              .setContentIntent(pendingIntent)
              .build()

      NotificationManagerCompat.from(reactContext).notify(notificationId.toInt(), notification)
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QNOTIFY_SEND_FAILED", error)
    }
  }

  /** Cold-start deep link: returns and clears a watched-list id delivered by the launch intent. */
  @ReactMethod
  fun getInitialWatchedListTarget(promise: Promise) {
    val target =
        pendingWatchedListId
            ?: reactContext.currentActivity?.intent?.getStringExtra(EXTRA_WATCHED_LIST_ID)?.takeIf { it.isNotEmpty() }
    pendingWatchedListId = null
    if (target != null) {
      reactContext.currentActivity?.intent?.removeExtra(EXTRA_WATCHED_LIST_ID)
    }
    promise.resolve(target)
  }

  /** Warm-tap fallback: returns and clears a target queued by onNewIntent. */
  @ReactMethod
  fun consumeWatchedListTarget(promise: Promise) {
    val target = pendingWatchedListId
    pendingWatchedListId = null
    promise.resolve(target)
  }

  @ReactMethod
  fun addListener(eventName: String) = Unit

  @ReactMethod
  fun removeListeners(count: Double) = Unit

  override fun onNewIntent(intent: Intent) {
    val id = intent.getStringExtra(EXTRA_WATCHED_LIST_ID)?.takeIf { it.isNotEmpty() } ?: return
    intent.removeExtra(EXTRA_WATCHED_LIST_ID)
    pendingWatchedListId = id
    try {
      reactContext
          .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
          .emit(WATCHED_LIST_TARGET_EVENT, id)
    } catch (_: Exception) {
      // The pending target remains available through consumeWatchedListTarget.
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) = Unit

  override fun invalidate() {
    reactContext.removeActivityEventListener(this)
    pendingWatchedListId = null
    super.invalidate()
  }

  @ReactMethod
  fun notifyAppUpdate(promise: Promise) {
    try {
      if (!areNotificationsAllowed()) {
        promise.resolve(false)
        return
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val manager = reactContext.getSystemService(NotificationManager::class.java)
        if (manager == null) {
          promise.resolve(false)
          return
        }
        manager.createNotificationChannel(NotificationChannel(
            UPDATE_CHANNEL_ID, "App updates", NotificationManager.IMPORTANCE_DEFAULT
        ).apply { description = "Notifications when a new Qeemat version is available." })
        if (manager.getNotificationChannel(UPDATE_CHANNEL_ID)?.importance == NotificationManager.IMPORTANCE_NONE) {
          promise.resolve(false)
          return
        }
      }
      val launchIntent = reactContext.packageManager.getLaunchIntentForPackage(reactContext.packageName)?.apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
      }
      val pendingIntent = launchIntent?.let {
        PendingIntent.getActivity(reactContext, UPDATE_NOTIFICATION_ID, it,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      }
      val notification = NotificationCompat.Builder(reactContext, UPDATE_CHANNEL_ID)
          .setSmallIcon(R.mipmap.ic_launcher)
          .setContentTitle("New Qeemat just dropped 🎉")
          .setContentText("A new version is ready. Open the app to install it.")
          .setAutoCancel(true)
          .setPriority(NotificationCompat.PRIORITY_DEFAULT)
          .setContentIntent(pendingIntent)
          .build()
      NotificationManagerCompat.from(reactContext).notify(UPDATE_NOTIFICATION_ID, notification)
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QNOTIFY_UPDATE_FAILED", error)
    }
  }

  @ReactMethod
  fun openNotificationSettings(promise: Promise) {
    try {
      val intent =
          Intent().apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
              action = Settings.ACTION_APP_NOTIFICATION_SETTINGS
              putExtra(Settings.EXTRA_APP_PACKAGE, reactContext.packageName)
            } else {
              action = Settings.ACTION_APPLICATION_DETAILS_SETTINGS
              data = android.net.Uri.parse("package:${reactContext.packageName}")
            }
          }

      reactContext.startActivity(intent)
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("QNOTIFY_OPEN_SETTINGS_FAILED", error)
    }
  }

  private fun ensureNotificationChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return
    }

    val manager =
        reactContext.getSystemService(NotificationManager::class.java) ?: return
    val channel =
        NotificationChannel(
            PRICE_ALERT_CHANNEL_ID,
            PRICE_ALERT_CHANNEL_NAME,
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply {
          description = "Alerts when Qeemat detects matching price changes."
        }

    manager.createNotificationChannel(channel)
  }

  private fun areNotificationsAllowed(): Boolean {
    val notificationsEnabled = NotificationManagerCompat.from(reactContext).areNotificationsEnabled()
    val permissionGranted =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(
                reactContext,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED

    return notificationsEnabled && permissionGranted
  }
}
