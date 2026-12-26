package com.plugin.account_webview

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Message
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.webkit.ProfileStore
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

/**
 * Jendela akun Android: satu Activity + satu WebView dengan profil
 * AndroidX WebKit (MULTI_PROFILE) milik akun ini saja. Profil dipasang
 * SEBELUM loadUrl pertama, sesuai syarat API-nya.
 */
class AccountActivity : Activity() {
    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    companion object {
        const val EXTRA_PROFILE = "profileName"
        const val EXTRA_URL = "url"
        const val EXTRA_TITLE = "title"
        const val EXTRA_PROXY = "proxyUrl"
        private const val FILE_CHOOSER_REQUEST = 4101
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val profileName = intent.getStringExtra(EXTRA_PROFILE) ?: "acct-default"
        val url = intent.getStringExtra(EXTRA_URL) ?: "about:blank"
        val title = intent.getStringExtra(EXTRA_TITLE) ?: "Akun"
        val proxyUrl = intent.getStringExtra(EXTRA_PROXY)?.trim().orEmpty()
        applyProxy(proxyUrl)

        webView = WebView(this)
        val supported = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
        if (supported) {
            ProfileStore.getInstance().getOrCreateProfile(profileName)
            WebViewCompat.setProfile(webView, profileName)
        } else {
            Toast.makeText(
                this,
                "Android System WebView di HP ini belum mendukung MULTI_PROFILE. Sesi akun bisa tercampur; perbarui Android System WebView/Chrome.",
                Toast.LENGTH_LONG
            ).show()
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val scheme = request.url.scheme
                if (scheme == "https" || scheme == "http") return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                    true
                } catch (e: Exception) {
                    true
                }
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(
                view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message
            ): Boolean {
                // Popup (mis. login Google) dimuat di WebView yang sama agar
                // tetap di profil akun ini, bukan profil default.
                val transport = resultMsg.obj as WebView.WebViewTransport
                transport.webView = webView
                resultMsg.sendToTarget()
                return true
            }

            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                return try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST)
                    true
                } catch (e: Exception) {
                    filePathCallback = null
                    false
                }
            }
        }
        webView.setDownloadListener { downloadUrl, _, _, _, _ ->
            try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(downloadUrl))) } catch (_: Exception) {}
        }

        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.rgb(15, 23, 42))
            setPadding(8, 8, 8, 8)
        }
        val closeButton = Button(this).apply {
            text = "✕ Tutup"
            setOnClickListener { finish() }
        }
        val titleView = TextView(this).apply {
            text = if (supported) title else "$title (profil bersama)"
            setTextColor(Color.WHITE)
            textSize = 15f
            setPadding(16, 0, 16, 0)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val reloadButton = Button(this).apply {
            text = "↻"
            setOnClickListener { webView.reload() }
        }
        bar.addView(closeButton)
        bar.addView(titleView)
        bar.addView(reloadButton)

        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(bar)
        root.addView(
            webView,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
        )
        setContentView(root)

        if (coreProxyLink.isNotEmpty()) {
            webView.loadDataWithBaseURL(null, "<html><body style='font-family:sans-serif;background:#0f172a;color:#e2e8f0;padding:24px'><h3>Menyalakan core sing-box…</h3><p>Menghubungkan node proxy, halaman dimuat setelah jalur siap agar IP asli tidak bocor.</p></body></html>", "text/html", "UTF-8", null)
            Thread {
                val error = SingBox.start(this, coreProxyLink)
                runOnUiThread {
                    if (isDestroyed) { SingBox.stop(); return@runOnUiThread }
                    if (error != null) {
                        webView.loadDataWithBaseURL(null, "<html><body style='font-family:sans-serif;background:#0f172a;color:#e2e8f0;padding:24px'><h3>Core sing-box gagal</h3><p>" + android.text.TextUtils.htmlEncode(error) + "</p><p>Halaman tidak dimuat agar IP asli tidak bocor. Periksa node proxy akun ini.</p></body></html>", "text/html", "UTF-8", null)
                    } else {
                        applyProxyRule("socks5://127.0.0.1:${SingBox.SOCKS_PORT}")
                        webView.loadUrl(url)
                    }
                }
            }.start()
        } else if (savedInstanceState == null) {
            webView.loadUrl(url)
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    /**
     * Proxy HTTP/HTTPS/SOCKS5 diterapkan ke semua WebView proses ini selama
     * jendela akun terbuka (ProxyController), lalu dibersihkan di onDestroy.
     * VLESS/VMess/Trojan dijalankan core sing-box tertanam sebagai jembatan
     * SOCKS5 lokal; halaman hanya dimuat setelah core siap.
     */
    private var proxyApplied = false
    private var coreProxyLink = ""
    private fun applyProxy(proxyUrl: String) {
        if (proxyUrl.isEmpty()) return
        val scheme = proxyUrl.substringBefore("://", "").lowercase()
        if (SingBox.isCoreScheme(proxyUrl)) {
            coreProxyLink = proxyUrl
            return
        }
        if (scheme !in listOf("http", "https", "socks5", "socks5h")) return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) {
            Toast.makeText(this, "WebView HP ini belum mendukung PROXY_OVERRIDE, proxy tidak diterapkan.", Toast.LENGTH_LONG).show()
            return
        }
        val uri = Uri.parse(proxyUrl)
        val ruleScheme = if (scheme == "socks5h") "socks5" else scheme
        applyProxyRule("$ruleScheme://${uri.host}:${uri.port}")
    }

    private fun applyProxyRule(rule: String) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) {
            Toast.makeText(this, "WebView HP ini belum mendukung PROXY_OVERRIDE, proxy tidak diterapkan.", Toast.LENGTH_LONG).show()
            return
        }
        try {
            val config = ProxyConfig.Builder()
                .addProxyRule(rule)
                .addDirect()
                .build()
            ProxyController.getInstance().setProxyOverride(config, { it.run() }, { })
            proxyApplied = true
        } catch (e: Exception) {
            Toast.makeText(this, "Gagal menerapkan proxy: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == FILE_CHOOSER_REQUEST) {
            val result = WebChromeClient.FileChooserParams.parseResult(resultCode, data)
            filePathCallback?.onReceiveValue(result)
            filePathCallback = null
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        SingBox.stop()
        if (proxyApplied && WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) {
            try { ProxyController.getInstance().clearProxyOverride({ it.run() }, { }) } catch (_: Exception) {}
        }
        CookieManager.getInstance().flush()
        webView.destroy()
        super.onDestroy()
    }
}
