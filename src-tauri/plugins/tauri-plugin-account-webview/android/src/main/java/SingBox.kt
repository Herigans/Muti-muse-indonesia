package com.plugin.account_webview

import android.content.Context
import android.net.Uri
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.Socket

/**
 * Core sing-box tertanam sebagai libsingbox.so di jniLibs (binary resmi
 * SagerNet/sing-box). Dijalankan dari nativeLibraryDir, membuka inbound
 * SOCKS5 lokal, WebView diarahkan ke sana lewat ProxyController.
 */
object SingBox {
    const val SOCKS_PORT = 20808
    private var process: Process? = null
    private var logFile: File? = null

    fun isCoreScheme(proxy: String): Boolean {
        val s = proxy.substringBefore("://").lowercase()
        return s == "vless" || s == "vmess" || s == "trojan"
    }

    /** Mulai core untuk satu share link. Mengembalikan null jika sukses, pesan error jika gagal. */
    fun start(context: Context, shareLink: String): String? {
        stop()
        val outbound = try {
            buildOutbound(shareLink)
        } catch (e: Exception) {
            return "Link tidak bisa dibaca: ${e.message}"
        }
        val config = JSONObject()
            .put("log", JSONObject().put("level", "warn").put("timestamp", true))
            .put("inbounds", JSONArray().put(
                JSONObject().put("type", "socks").put("tag", "in")
                    .put("listen", "127.0.0.1").put("listen_port", SOCKS_PORT)
            ))
            .put("outbounds", JSONArray().put(outbound))
            .put("route", JSONObject().put("final", "out"))
        val dir = File(context.filesDir, "singbox").apply { mkdirs() }
        val configFile = File(dir, "config.json")
        configFile.writeText(config.toString())
        logFile = File(dir, "singbox.log")
        val binary = File(context.applicationInfo.nativeLibraryDir, "libsingbox.so")
        if (!binary.exists()) return "Core sing-box tidak ditemukan di APK (libsingbox.so)."
        return try {
            val pb = ProcessBuilder(binary.absolutePath, "run", "-c", configFile.absolutePath, "-D", dir.absolutePath)
            pb.environment()["HOME"] = dir.absolutePath
            pb.redirectErrorStream(true)
            pb.redirectOutput(ProcessBuilder.Redirect.to(logFile))
            process = pb.start()
            // Tunggu inbound SOCKS siap (maks ~8 detik).
            val deadline = System.currentTimeMillis() + 8000
            while (System.currentTimeMillis() < deadline) {
                val p = process
                if (p == null || !p.isAlive) return "Core sing-box berhenti: ${logTail()}"
                try {
                    Socket("127.0.0.1", SOCKS_PORT).use { return null }
                } catch (_: Exception) {
                    Thread.sleep(200)
                }
            }
            "Core sing-box tidak membuka port SOCKS: ${logTail()}"
        } catch (e: Exception) {
            "Gagal menjalankan core: ${e.message}"
        }
    }

    fun stop() {
        process?.destroy()
        process = null
    }

    private fun logTail(): String =
        try { logFile?.readLines()?.takeLast(4)?.joinToString(" ")?.take(400) ?: "" } catch (_: Exception) { "" }

    private fun tlsObject(params: Map<String, String>, security: String, defaultSni: String): JSONObject? {
        if (security != "tls" && security != "reality") return null
        val tls = JSONObject().put("enabled", true)
        val sni = params["sni"] ?: params["peer"] ?: defaultSni
        if (sni.isNotEmpty()) tls.put("server_name", sni)
        if (params["allowinsecure"] == "1" || params["insecure"] == "1" || params["allowInsecure"] == "1") {
            tls.put("insecure", true)
        }
        params["alpn"]?.let { tls.put("alpn", JSONArray(it.split(","))) }
        val fp = params["fp"] ?: params["fingerprint"]
        if (!fp.isNullOrEmpty()) {
            tls.put("utls", JSONObject().put("enabled", true).put("fingerprint", fp))
        }
        if (security == "reality") {
            tls.put("reality", JSONObject()
                .put("enabled", true)
                .put("public_key", params["pbk"] ?: "")
                .put("short_id", params["sid"] ?: ""))
        }
        return tls
    }

    private fun transportObject(params: Map<String, String>): JSONObject? {
        return when ((params["type"] ?: params["net"] ?: "tcp").lowercase()) {
            "ws", "websocket" -> {
                val t = JSONObject().put("type", "ws").put("path", params["path"] ?: "/")
                val host = params["host"]
                if (!host.isNullOrEmpty()) t.put("headers", JSONObject().put("Host", host))
                t
            }
            "grpc" -> JSONObject().put("type", "grpc")
                .put("service_name", params["servicename"] ?: params["serviceName"] ?: params["path"] ?: "")
            "httpupgrade" -> {
                val t = JSONObject().put("type", "httpupgrade").put("path", params["path"] ?: "/")
                params["host"]?.let { t.put("host", it) }
                t
            }
            "http", "h2" -> {
                val t = JSONObject().put("type", "http").put("path", params["path"] ?: "/")
                params["host"]?.let { t.put("host", JSONArray(it.split(","))) }
                t
            }
            else -> null
        }
    }

    private fun queryParams(uri: Uri): Map<String, String> =
        uri.queryParameterNames.associateWith { (uri.getQueryParameter(it) ?: "") }
            .mapKeys { it.key.lowercase() }

    private fun buildOutbound(link: String): JSONObject {
        val scheme = link.substringBefore("://").lowercase()
        if (scheme == "vmess") return buildVmess(link)
        val uri = Uri.parse(link)
        val host = uri.host ?: throw IllegalArgumentException("host kosong")
        val port = if (uri.port > 0) uri.port else 443
        val userInfo = uri.userInfo ?: throw IllegalArgumentException("kredensial kosong")
        val params = queryParams(uri)
        val security = (params["security"] ?: if (scheme == "trojan") "tls" else "none").lowercase()
        val out = JSONObject()
            .put("type", scheme).put("tag", "out")
            .put("server", host).put("server_port", port)
        when (scheme) {
            "vless" -> {
                out.put("uuid", Uri.decode(userInfo))
                params["flow"]?.let { if (it.isNotEmpty()) out.put("flow", it) }
            }
            "trojan" -> out.put("password", Uri.decode(userInfo))
            else -> throw IllegalArgumentException("skema $scheme tidak didukung core")
        }
        tlsObject(params, security, host)?.let { out.put("tls", it) }
        transportObject(params)?.let { out.put("transport", it) }
        return out
    }

    private fun buildVmess(link: String): JSONObject {
        var payload = link.substringAfter("://").substringBefore("#").trim()
        payload = payload.replace('-', '+').replace('_', '/')
        while (payload.length % 4 != 0) payload += "="
        val json = JSONObject(String(Base64.decode(payload, Base64.DEFAULT), Charsets.UTF_8))
        val host = json.optString("add")
        val port = json.optString("port").toIntOrNull() ?: 443
        val params = mapOf(
            "type" to json.optString("net", "tcp"),
            "host" to json.optString("host"),
            "path" to json.optString("path"),
            "sni" to json.optString("sni"),
            "alpn" to json.optString("alpn"),
            "fp" to json.optString("fp"),
        ).filterValues { it.isNotEmpty() }
        val out = JSONObject()
            .put("type", "vmess").put("tag", "out")
            .put("server", host).put("server_port", port)
            .put("uuid", json.optString("id"))
            .put("security", json.optString("scy", "auto").ifEmpty { "auto" })
            .put("alter_id", json.optString("aid").toIntOrNull() ?: 0)
        val security = if (json.optString("tls") == "tls") "tls" else "none"
        tlsObject(params, security, host)?.let { out.put("tls", it) }
        transportObject(params)?.let { out.put("transport", it) }
        return out
    }
}
