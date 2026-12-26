# tauri-plugin-account-webview

Plugin Android untuk Multi Account Manager: membuka akun di Activity
WebView tersendiri dengan profil AndroidX WebKit `MULTI_PROFILE`
(cookie/storage terisolasi per akun). Di desktop plugin ini no-op;
aplikasi utama memakai `WebviewWindow` + `data_directory`.

Command Rust: `open_account` (mengembalikan `profileSupported`),
`delete_profile`.
