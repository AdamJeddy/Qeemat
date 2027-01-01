package com.qeemat

import android.app.Activity
import android.content.Intent
import android.net.Uri
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.BufferedReader
import java.io.InputStreamReader
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private const val CREATE_BACKUP_REQUEST = 7311
private const val OPEN_BACKUP_REQUEST = 7312
private const val MAX_BACKUP_BYTES = 20 * 1024 * 1024

class QeematBackupModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), ActivityEventListener {

  private var pendingPromise: Promise? = null
  private var pendingJson: String? = null
  private var pendingRequestCode: Int? = null

  init { reactContext.addActivityEventListener(this) }

  override fun getName(): String = "QeematBackup"

  @ReactMethod
  fun exportJson(json: String, promise: Promise) {
    if (json.toByteArray(Charsets.UTF_8).size > MAX_BACKUP_BYTES) {
      promise.reject("BACKUP_TOO_LARGE", "Backup exceeds the 20 MB limit.")
      return
    }
    if (!beginRequest(CREATE_BACKUP_REQUEST, promise)) return
    pendingJson = json
    val date = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "application/json"
      putExtra(Intent.EXTRA_TITLE, "qeemat-backup-$date.json")
    }
    launch(intent, CREATE_BACKUP_REQUEST)
  }

  @ReactMethod
  fun importJson(promise: Promise) {
    if (!beginRequest(OPEN_BACKUP_REQUEST, promise)) return
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "application/json"
      putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/plain", "text/*", "application/octet-stream"))
    }
    launch(intent, OPEN_BACKUP_REQUEST)
  }

  private fun beginRequest(code: Int, promise: Promise): Boolean {
    if (pendingPromise != null) {
      promise.reject("BACKUP_BUSY", "A backup file operation is already open.")
      return false
    }
    pendingPromise = promise
    pendingRequestCode = code
    return true
  }

  private fun launch(intent: Intent, code: Int) {
    try {
      reactContext.currentActivity?.startActivityForResult(intent, code)
        ?: finishWithError("NO_ACTIVITY", "Qeemat could not open the Android file picker.")
    } catch (error: Exception) {
      finishWithError("PICKER_UNAVAILABLE", error.message ?: "Android could not open the file picker.")
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != pendingRequestCode) return
    val promise = pendingPromise ?: return
    if (resultCode != Activity.RESULT_OK || data?.data == null) {
      clearPending()
      promise.resolve(if (requestCode == OPEN_BACKUP_REQUEST) null else false)
      return
    }
    val uri = data.data!!
    try {
      if (requestCode == CREATE_BACKUP_REQUEST) {
        val json = pendingJson ?: throw IllegalStateException("Backup content was lost.")
        reactContext.contentResolver.openOutputStream(uri, "wt")?.use { output ->
          output.write(json.toByteArray(Charsets.UTF_8))
          output.flush()
        } ?: throw IllegalStateException("Could not write the selected backup file.")
        clearPending()
        promise.resolve(true)
      } else {
        val content = reactContext.contentResolver.openInputStream(uri)?.use { input ->
          val output = java.io.ByteArrayOutputStream()
          val buffer = ByteArray(8192)
          var total = 0
          while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            total += count
            if (total > MAX_BACKUP_BYTES) throw IllegalArgumentException("Backup exceeds the 20 MB limit.")
            output.write(buffer, 0, count)
          }
          String(output.toByteArray(), Charsets.UTF_8)
        } ?: throw IllegalStateException("Could not read the selected backup file.")
        clearPending()
        promise.resolve(content)
      }
    } catch (error: Exception) {
      clearPending()
      promise.reject("BACKUP_FILE_ERROR", error.message ?: "Could not use the selected backup file.", error)
    }
  }

  override fun onNewIntent(intent: Intent) = Unit

  private fun finishWithError(code: String, message: String) {
    val promise = pendingPromise
    clearPending()
    promise?.reject(code, message)
  }

  private fun clearPending() {
    pendingPromise = null
    pendingJson = null
    pendingRequestCode = null
  }

  override fun invalidate() {
    reactContext.removeActivityEventListener(this)
    super.invalidate()
  }
}
