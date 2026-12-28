package com.qeemat

import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import org.json.JSONTokener

class QeematWebViewFetcherModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  companion object {
    private const val TAG = "QeematWebViewFetcher"
    private const val TOTAL_TIMEOUT_MS = 45_000L
    private const val USER_AGENT =
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) " +
      "Chrome/125.0.6422.165 Mobile Safari/537.36"
  }

  override fun getName(): String = "QeematWebViewFetcher"

  @ReactMethod
  fun fetchPageHtml(url: String, promise: Promise) {
    val handler = Handler(Looper.getMainLooper())
    var resolved = false
    var activeWebView: WebView? = null
    val requestedUri = android.net.Uri.parse(url)
    val isHm = requestedUri.host == "ae.hm.com"
    val waitForHmProduct = isHm && requestedUri.path.orEmpty().contains("/buy-")
    val waitForHmListing = isHm && !waitForHmProduct && (requestedUri.path.orEmpty().contains("/shop-") || requestedUri.path.orEmpty().contains("/search"))
    val isZara = requestedUri.host.orEmpty().removePrefix("www.") == "zara.com"
    val waitForZaraSearch = isZara && requestedUri.path.orEmpty().contains("/search")
    val waitForZaraListing = isZara && !waitForZaraSearch && requestedUri.path.orEmpty().matches(Regex(".*-l[0-9]+\\.html"))
    val waitForSharafListing = requestedUri.host == "uae.sharafdg.com" && requestedUri.path.orEmpty().startsWith("/c/")
    val waitForBflListing = requestedUri.host.orEmpty().removePrefix("www.") == "brandsforless.com" && !requestedUri.path.orEmpty().contains("/p/")
    val bflBrand = waitForBflListing && requestedUri.path.orEmpty().startsWith("/en-ae/brands/")
    var brandChallenge = false
    val waitForBflProduct = requestedUri.host.orEmpty().removePrefix("www.") == "brandsforless.com" && requestedUri.path.orEmpty().contains("/p/")
    val searchSelector = if (requestedUri.path.orEmpty().contains("/search") || requestedUri.host.orEmpty().removePrefix("www.") == "amazon.ae" && requestedUri.path == "/s") {
      when (requestedUri.host.orEmpty().removePrefix("www.")) {
        "centrepointstores.com" -> "#prodItemImgLink0"
        "sephora.me" -> "[data-cnstrc-item-id]"
        "decathlon.ae" -> "product-item"
        "salomongcc.com" -> "#main-collection-product-grid li.product"
        "amazon.ae" -> "[data-component-type=s-search-result]"
        else -> null
      }
    } else null
    val searchReadiness = searchSelector?.let {
      "if (!document.querySelector('$it') && !empty) return '__QEEMAT_LISTING_PENDING__';"
    } ?: ""

    // Total timeout guard (includes Cloudflare challenge time)
    val timeoutRunnable = Runnable {
      if (!resolved) {
        resolved = true
        handler.removeCallbacksAndMessages(null)
        activeWebView?.stopLoading()
        activeWebView?.destroy()
        activeWebView = null
        if (brandChallenge) {
          promise.reject("WEBVIEW_BLOCKED", "The website requested verification.")
        } else {
          promise.reject("WEBVIEW_TIMEOUT", "WebView page load timed out after ${TOTAL_TIMEOUT_MS}ms")
        }
      }
    }
    handler.postDelayed(timeoutRunnable, TOTAL_TIMEOUT_MS)

    handler.post {
      val webView: WebView
      try {
        webView = WebView(reactContext.applicationContext).apply {
          settings.javaScriptEnabled = true
          settings.domStorageEnabled = true
          if (!isHm) settings.userAgentString = USER_AGENT
          settings.blockNetworkLoads = false
          settings.blockNetworkImage = !isHm // H&M needs its normal storefront configuration
          settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        }
      } catch (e: Exception) {
        handler.removeCallbacks(timeoutRunnable)
        if (!resolved) {
          resolved = true
          promise.reject("WEBVIEW_CREATE_FAILED", "Failed to create WebView: ${e.message}")
        }
        return@post
      }
      activeWebView = webView
      if (isHm) android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

      val readiness = object {
        var scheduled = false

        fun schedule(delayMs: Long) {
          if (resolved || scheduled) return
          scheduled = true
          handler.postDelayed({
            scheduled = false
            if (!resolved) check()
          }, delayMs)
        }

        fun check() {
          if (resolved || activeWebView == null) return
          webView.evaluateJavascript(
            """(function() {
              if ($waitForHmProduct) {
                if (document.querySelector('#page-not-found')) return document.documentElement.outerHTML;
                if (!document.querySelector('.pdp-product__title')) return '__QEEMAT_LISTING_PENDING__';
                if (!window.__qeematHmStarted) {
                  var sku = document.querySelector('meta[name="sku"]');
                  if (!sku || !sku.content) return '__QEEMAT_LISTING_PENDING__';
                  window.__qeematHmStarted = true;
                  var query = 'query ProductQuery(${'$'}sku: String!) { products(skus: [${'$'}sku]) { sku name inStock ... on SimpleProductView { price { final { amount { currency value } } } } ... on ComplexProductView { options { id title values { id title inStock } } variants { variants { selections product { sku inStock ... on SimpleProductView { price { final { amount { currency value } } } } } } } } } } }';
                  var endpoint = '/graphql?query=' + encodeURIComponent(query) + '&variables=' + encodeURIComponent(JSON.stringify({sku: sku.content}));
                  fetch(endpoint, {headers: {'Accept':'application/json', 'Content-Type':'application/json', 'Magento-Customer-Group':'0', 'Magento-Store-Code':'hm_uae_store', 'Magento-Store-View-Code':'are_en', 'Magento-Website-Code':'are', 'Store':'are_en'}})
                    .then(function(response) { if (!response.ok) throw new Error('catalogue request failed'); return response.json(); })
                    .then(function(data) { var script = document.createElement('script'); script.id = 'qeemat-hm-catalogue'; script.type = 'application/json'; script.textContent = JSON.stringify(data); document.head.appendChild(script); window.__qeematHmDone = true; })
                    .catch(function() { window.__qeematHmDone = true; });
                }
                if (!window.__qeematHmDone) return '__QEEMAT_LISTING_PENDING__';
              }
              var bodyText = document.body ? document.body.innerText : '';
              var headings = Array.from(document.querySelectorAll('h1,h2,h3')).map(function(el) { return el.innerText; }).join(' ');
              var empty = /no (?:matching )?(?:products|results|matches)(?: were)? (?:found|available|for|could be found)|did not match any|couldn.t find|could not find/i.test(bodyText) || /\b0\s+(?:products|results|items)/i.test(headings);
              if ($bflBrand) {
                if (/just a moment|access denied|attention required/i.test(document.title) || /performing security verification|verify you are human/i.test(bodyText)) return '__QEEMAT_BRAND_BLOCKED__';
                var counts = Array.from(document.querySelectorAll('#product-listing .category_count, #product-listing .product_counts'));
                var zero = counts.length && counts.every(function(el) { return /^0\s+items?$/i.test(el.textContent.trim()); });
                // A transient zero can precede the brand grid. Require a second poll.
                empty = zero && window.__qeematBrandZero === true;
                window.__qeematBrandZero = !!zero;
                var cards = document.querySelectorAll('#product-listing a.hover_view_content');
                if (cards.length && !document.querySelector('#product-listing a.hover_view_content .price')) {
                  // Let a grid with no priced cards finish rather than timing out.
                  window.__qeematBrandPricePolls = (window.__qeematBrandPricePolls || 0) + 1;
                  if (window.__qeematBrandPricePolls < 2) return '__QEEMAT_LISTING_PENDING__';
                }
              }
              if (($waitForSharafListing && !document.querySelector('#hits a.product-link[data-objectid]') && !empty) || ($waitForBflListing && !document.querySelector('#product-listing a.hover_view_content') && !empty) || ($waitForBflProduct && !document.querySelector('#product-detail h1'))) return '__QEEMAT_LISTING_PENDING__';
              if ($waitForHmListing && !document.querySelector('.algolia-product-listing .product-item.card') && !empty) return '__QEEMAT_LISTING_PENDING__';
              if ($waitForZaraListing && (!document.querySelector('article.product-grid-product__container') || !document.querySelector('.product-grid-product-info__product-header')) && !empty) return '__QEEMAT_LISTING_PENDING__';
              if ($waitForZaraSearch && !empty && (!document.querySelector('#search-products-form-combo-input') || !document.querySelector('article.product-grid-product__container'))) return '__QEEMAT_LISTING_PENDING__';
              $searchReadiness
              return document.documentElement.outerHTML;
            })();"""
          ) { html ->
            if (resolved) {
              return@evaluateJavascript
            }

            if (html == null || html == "null") {
              Log.w(TAG, "evaluateJavascript returned null, will retry")
              schedule(2_500)
              return@evaluateJavascript
            }

            // evaluateJavascript returns a JSON string, including Unicode
            // escapes such as \u003C for '<'. Decode it before parsing HTML.
            val unescaped = try {
              JSONTokener(html).nextValue() as String
            } catch (e: Exception) {
              Log.w(TAG, "Could not decode WebView HTML", e)
              schedule(2_500)
              return@evaluateJavascript
            }

            // Check whether the storefront returned a browser challenge or
            // explicit access-denied page instead of product HTML.
            val lower = unescaped.lowercase()
            brandChallenge = unescaped == "__QEEMAT_BRAND_BLOCKED__"
            if (brandChallenge || unescaped == "__QEEMAT_LISTING_PENDING__") {
              // Category inventory arrives after the document load event.
              // Keep polling within the existing 45-second total deadline.
              schedule(2_500)
              return@evaluateJavascript
            }
            val isCloudflareChallenge =
              (lower.contains("just a moment") && lower.contains("cloudflare")) ||
              lower.contains("cf-browser-verify") ||
              lower.contains("cf_chl_opt") ||
              (lower.contains("checking your browser") && lower.contains("cloudflare"))
            val isAccessDenied = lower.contains("access denied") &&
              (lower.contains("edgesuite.net") || lower.contains("reference&#"))

            if (isAccessDenied) {
              resolved = true
              handler.removeCallbacksAndMessages(null)
              Log.w(TAG, "WebView received an access-denied page")
              promise.reject("WEBVIEW_BLOCKED", "The website blocked this check.")
              webView.destroy()
              activeWebView = null
              return@evaluateJavascript
            }

            if (isCloudflareChallenge) {
              brandChallenge = true
              Log.d(TAG, "Cloudflare challenge detected, waiting for redirect")
              schedule(2_500)
              return@evaluateJavascript
            }

            if (unescaped.length < 100) {
              Log.w(TAG, "HTML too short (${unescaped.length} chars), will retry")
              schedule(2_500)
              return@evaluateJavascript
            }

            // Success: we have real product page HTML
            resolved = true
            handler.removeCallbacksAndMessages(null)
            Log.d(TAG, "Extracted product HTML: ${unescaped.length} chars from ${webView.url}")
            promise.resolve(unescaped)
            webView.destroy()
            activeWebView = null
          }
        }
      }

      webView.webViewClient = object : WebViewClient() {
        private var pageLoadCount = 0

        override fun onPageStarted(view: WebView, pageUrl: String, favicon: android.graphics.Bitmap?) {
          brandChallenge = false
          pageLoadCount++
          Log.d(TAG, "onPageStarted #$pageLoadCount: $pageUrl")
        }

        override fun shouldOverrideUrlLoading(
          view: WebView,
          request: WebResourceRequest
        ): Boolean {
          // Let WebView handle all navigations (including Cloudflare redirects)
          Log.d(TAG, "shouldOverrideUrlLoading: ${request.url}")
          return false
        }

        override fun onPageCommitVisible(view: WebView, url: String) {
          Log.d(TAG, "onPageCommitVisible #$pageLoadCount: $url")
          // BFL and other storefronts can keep the window load event open on
          // blocked third-party requests. The product DOM is already readable
          // here, so poll readiness without waiting for onPageFinished.
          readiness.schedule(2_500)
        }

        override fun onPageFinished(view: WebView, finishedUrl: String) {
          Log.d(TAG, "onPageFinished #$pageLoadCount: $finishedUrl")

          // Wait for a challenge redirect and poll DOM readiness.
          readiness.schedule(2_500)
        }

        override fun onReceivedError(
          view: WebView,
          errorCode: Int,
          description: String,
          failingUrl: String
        ) {
          // HTTP errors (like 503 from Cloudflare) are often followed by
          // the challenge page loading successfully. Don't reject on HTTP errors.
          Log.w(TAG, "WebView HTTP error $errorCode on $failingUrl: $description (may be Cloudflare)")
        }
      }

      Log.d(TAG, "Loading URL: $url")
      webView.loadUrl(url)
    }
  }
}
