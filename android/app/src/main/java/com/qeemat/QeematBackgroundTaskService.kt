package com.qeemat

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

class QeematBackgroundTaskService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig {
    val extras = intent?.extras
    val data = if (extras != null) Arguments.fromBundle(extras) else Arguments.createMap()

    return HeadlessJsTaskConfig(
        when (extras?.getString("task")) {
          "update" -> "QeematBackgroundUpdateCheck"
          "discovery" -> "QeematBackgroundDiscoveryRefresh"
          "watched-lists" -> "QeematBackgroundWatchedListRefresh"
          else -> "QeematBackgroundPriceCheck"
        },
        data,
        // 300s cap for headless background tasks. The price due-run is budgeted
        // in JS to 180s for starting new checks (BACKGROUND_RUN_BUDGET_MS) and
        // lets the in-flight check finish (~95s worst case), so it completes
        // inside this timeout. Keep all three values in sync if they change.
        300000,
        true,
    )
  }
}
