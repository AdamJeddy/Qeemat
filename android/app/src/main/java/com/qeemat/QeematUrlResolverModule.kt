package com.qeemat

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

class QeematUrlResolverModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  companion object {
    private const val USER_AGENT =
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) " +
        "Chrome/125.0.6422.165 Mobile Safari/537.36"
  }

  override fun getName(): String = "QeematUrlResolver"

  @ReactMethod
  fun requestHop(url: String, allowedHosts: ReadableArray, timeoutMs: Double, promise: Promise) {
    val hosts = HashSet<String>()
    for (index in 0 until allowedHosts.size()) {
      val host = allowedHosts.getString(index)?.trim()?.lowercase(Locale.ROOT)
      if (!host.isNullOrEmpty()) {
        hosts.add(host)
      }
    }
    val timeout = timeoutMs.toInt().coerceIn(1_000, 30_000)

    Thread {
      var connection: HttpURLConnection? = null
      try {
        val parsed = URL(url)
        val host = parsed.host?.lowercase(Locale.ROOT)
        if (
            parsed.protocol != "https" ||
            host.isNullOrEmpty() ||
            !hosts.contains(host) ||
            parsed.userInfo != null ||
            (parsed.port != -1 && parsed.port != 443)
        ) {
          promise.reject("URL_RESOLVER_UNSAFE_URL", "The link is not a safe HTTPS destination.")
          return@Thread
        }

        connection =
            (parsed.openConnection() as HttpURLConnection).apply {
              instanceFollowRedirects = false
              connectTimeout = timeout
              readTimeout = timeout
              requestMethod = "GET"
              setRequestProperty(
                  "Accept",
                  "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
              setRequestProperty("Accept-Language", "en-AE,en-US;q=0.9,en;q=0.8")
              setRequestProperty("User-Agent", USER_AGENT)
            }
        val status = connection.responseCode
        val location = connection.getHeaderField("Location")
        val result =
            Arguments.createMap().apply {
              putInt("status", status)
              if (!location.isNullOrBlank()) {
                putString("location", location)
              }
            }
        promise.resolve(result)
      } catch (error: Exception) {
        promise.reject("URL_RESOLVER_REQUEST_FAILED", error.message ?: "Could not resolve this link.")
      } finally {
        connection?.disconnect()
      }
    }.start()
  }
}
