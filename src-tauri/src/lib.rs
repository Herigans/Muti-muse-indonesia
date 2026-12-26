//! Backend native Multi Account Manager.
//!
//! Inti isolasi: setiap akun dibuka sebagai WebviewWindow dengan
//! `data_directory` sendiri (app_data/profiles/<account-id>), sehingga
//! cookie, localStorage, dan sesi login antar-akun tidak tercampur.
//! Jendela akun TIDAK diberi capability Tauri apa pun: situs eksternal
//! di dalamnya tidak bisa memanggil command aplikasi ini.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
#[cfg(not(target_os = "android"))]
use tauri::{WebviewUrl, WebviewWindowBuilder};
#[cfg(target_os = "android")]
use tauri_plugin_account_webview::AccountWebviewExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedAccount {
    pub id: String,
    pub label: String,
    pub platform: String,
    pub url: String,
    pub email: String,
    pub plan: String,
    pub status: String,
    pub quota_percent: Option<f64>,
    pub reset_at: String,
    pub proxy_url: String,
    pub notes: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub group: String,
    #[serde(default)]
    pub timezone: String,
    #[serde(default)]
    pub proxy_route: String,
    #[serde(default)]
    pub front_proxy: String,
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}
fn store_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("accounts.json"))
}
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}
fn validate_account(a: &ManagedAccount) -> Result<(), String> {
    if !valid_id(&a.id) { return Err("ID akun tidak valid.".into()); }
    if a.label.trim().is_empty() || a.label.len() > 80 { return Err("Label akun tidak valid.".into()); }
    let url = url::Url::parse(&a.url).map_err(|_| "URL platform tidak valid.".to_string())?;
    if url.scheme() != "https" { return Err("URL platform wajib https.".into()); }
    if let Some(q) = a.quota_percent {
        if !(0.0..=100.0).contains(&q) { return Err("Kuota harus 0-100%.".into()); }
    }
    if !a.proxy_url.trim().is_empty() {
        let proxy = url::Url::parse(a.proxy_url.trim()).map_err(|_| "URL proxy tidak valid.".to_string())?;
        if !matches!(proxy.scheme(), "http" | "https" | "socks5" | "socks5h" | "vless" | "vmess" | "trojan") {
            return Err("Proxy harus http/https/socks5/vless/vmess/trojan.".into());
        }
    }
    Ok(())
}
fn read_accounts(app: &AppHandle) -> Result<Vec<ManagedAccount>, String> {
    let path = store_path(app)?;
    if !path.exists() { return Ok(Vec::new()); }
    let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    if raw.trim().is_empty() { return Ok(Vec::new()); }
    serde_json::from_str(&raw).map_err(|e| format!("Data akun rusak: {e}"))
}
#[cfg(not(target_os = "android"))]
fn window_label(account_id: &str) -> String { format!("acct-{account_id}") }

#[tauri::command]
fn load_accounts(app: AppHandle) -> Result<Vec<ManagedAccount>, String> {
    read_accounts(&app)
}

#[tauri::command]
fn save_accounts(app: AppHandle, accounts: Vec<ManagedAccount>) -> Result<(), String> {
    if accounts.len() > 200 { return Err("Maksimal 200 akun.".into()); }
    for account in &accounts { validate_account(account)?; }
    let path = store_path(&app)?;
    let tmp = path.with_extension("json.tmp");
    let raw = serde_json::to_string_pretty(&accounts).map_err(|e| e.to_string())?;
    fs::write(&tmp, raw).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn open_account_window(app: AppHandle, account_id: String) -> Result<bool, String> {
    if !valid_id(&account_id) { return Err("ID akun tidak valid.".into()); }
    // URL & proxy diambil dari data tersimpan, bukan dari parameter frontend.
    let account = read_accounts(&app)?.into_iter().find(|a| a.id == account_id)
        .ok_or_else(|| "Akun tidak ditemukan. Simpan dulu akunnya.".to_string())?;
    validate_account(&account)?;
    #[cfg(target_os = "android")]
    {
        // Android: Activity WebView + profil MULTI_PROFILE per akun.
        // Proxy HTTP/SOCKS5 diterapkan via ProxyController di Activity;
        // VLESS/VMess/Trojan diteruskan apa adanya untuk core lokal.
        let response = app.account_webview().open_account(
            tauri_plugin_account_webview::OpenAccountRequest {
                profile_name: format!("acct-{}", account.id),
                url: account.url.clone(),
                title: format!("{} — {}", account.label, account.platform),
                proxy_url: account.proxy_url.clone(),
            },
        ).map_err(|e| e.to_string())?;
        return Ok(response.profile_supported);
    }
    #[cfg(not(target_os = "android"))]
    {
    let label = window_label(&account_id);
    if let Some(window) = app.get_webview_window(&label) {
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
        return Ok(true);
    }
    let url = url::Url::parse(&account.url).map_err(|e| e.to_string())?;
    let profile_dir = data_dir(&app)?.join("profiles").join(&account.id);
    fs::create_dir_all(&profile_dir).map_err(|e| e.to_string())?;

    let mut builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(url))
        .title(format!("{} — {}", account.label, account.platform))
        .inner_size(1240.0, 820.0)
        .min_inner_size(800.0, 560.0)
        .data_directory(profile_dir);
    if !account.proxy_url.trim().is_empty() {
        let proxy = url::Url::parse(account.proxy_url.trim()).map_err(|e| e.to_string())?;
        if matches!(proxy.scheme(), "vless" | "vmess" | "trojan") {
            return Err("Proxy VLESS/VMess/Trojan butuh core lokal sing-box yang belum terpasang di versi ini.".into());
        }
        builder = builder.proxy_url(proxy);
    }
    builder.build().map_err(|e| e.to_string())?;
    Ok(true)
    }
}

#[tauri::command]
fn close_account_window(app: AppHandle, account_id: String) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let _ = (&app, &account_id);
        return Ok(()); // Activity akun ditutup dari tombol Tutup / Back di HP.
    }
    #[cfg(not(target_os = "android"))]
    if let Some(window) = app.get_webview_window(&window_label(&account_id)) {
        window.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn delete_account_profile(app: AppHandle, account_id: String) -> Result<(), String> {
    if !valid_id(&account_id) { return Err("ID akun tidak valid.".into()); }
    #[cfg(target_os = "android")]
    {
        app.account_webview().delete_profile(
            tauri_plugin_account_webview::DeleteProfileRequest {
                profile_name: format!("acct-{account_id}"),
            },
        ).map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(not(target_os = "android"))]
    {
    if app.get_webview_window(&window_label(&account_id)).is_some() {
        return Err("Tutup dulu jendela akun ini sebelum menghapus profilnya.".into());
    }
    let profile_dir = data_dir(&app)?.join("profiles").join(&account_id);
    if profile_dir.exists() {
        fs::remove_dir_all(&profile_dir).map_err(|e| e.to_string())?;
    }
    Ok(())
    }
}

#[tauri::command]
fn list_open_account_ids(app: AppHandle) -> Vec<String> {
    app.webview_windows().keys()
        .filter_map(|label| label.strip_prefix("acct-").map(str::to_string))
        .collect()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_account_webview::init())
        .invoke_handler(tauri::generate_handler![
            load_accounts,
            save_accounts,
            open_account_window,
            close_account_window,
            delete_account_profile,
            list_open_account_ids
        ])
        .run(tauri::generate_context!())
        .expect("gagal menjalankan Multi Account Manager");
}
