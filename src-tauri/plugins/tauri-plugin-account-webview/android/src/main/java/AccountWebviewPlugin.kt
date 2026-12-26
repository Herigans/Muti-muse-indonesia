package com.plugin.account_webview

import android.app.Activity
import android.content.Intent
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewFeature
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class OpenAccountArgs {
    lateinit var profileName: String
    lateinit var url: String
    var title: String = ""
    var proxyUrl: String = ""
}

@InvokeArg
class DeleteProfileArgs {
    lateinit var profileName: String
}

@TauriPlugin
class AccountWebviewPlugin(private val activity: Activity) : Plugin(activity) {

    @Command
    fun openAccount(invoke: Invoke) {
        val args = invoke.parseArgs(OpenAccountArgs::class.java)
        if (!args.url.startsWith("https://")) {
            invoke.reject("URL wajib https://")
            return
        }
        val supported = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
        val intent = Intent(activity, AccountActivity::class.java).apply {
            putExtra(AccountActivity.EXTRA_PROFILE, args.profileName)
            putExtra(AccountActivity.EXTRA_URL, args.url)
            putExtra(AccountActivity.EXTRA_TITLE, args.title)
            putExtra(AccountActivity.EXTRA_PROXY, args.proxyUrl)
        }
        activity.startActivity(intent)
        val ret = JSObject()
        ret.put("profileSupported", supported)
        invoke.resolve(ret)
    }

    @Command
    fun deleteProfile(invoke: Invoke) {
        val args = invoke.parseArgs(DeleteProfileArgs::class.java)
        var deleted = false
        if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            try {
                val store = ProfileStore.getInstance()
                if (store.getProfile(args.profileName) != null) {
                    store.deleteProfile(args.profileName)
                    deleted = true
                }
            } catch (e: Exception) {
                invoke.reject("Gagal menghapus profil: ${e.message}")
                return
            }
        }
        val ret = JSObject()
        ret.put("deleted", deleted)
        invoke.resolve(ret)
    }
}
