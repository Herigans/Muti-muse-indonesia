# Multi Account Manager (Tauri)

Aplikasi native desktop untuk mengelola banyak akun AI, masing-masing dibuka
di jendela WebView dengan **folder profil terpisah** sehingga cookie dan sesi
login antar-akun tidak tercampur.

## Fitur v0.1

- Preset ChatGPT, Claude, Gemini, DeepSeek, Grok, Muse, atau URL kustom (https).
- Jendela terisolasi per akun (`app_data/profiles/<account-id>/`), sesi login awet.
- Proxy opsional per akun (`http://…` / `socks5://…`), berlaku saat jendela dibuka.
- Status, sisa kuota, tanggal reset, catatan, pencarian.
- Buka semua akun aktif sekaligus, indikator jendela terbuka, fokus/tutup jendela.
- Ekspor/impor JSON metadata (impor berfield password/cookie/token ditolak).
- Hapus akun saja, atau hapus sekalian folder profil loginnya.

Tidak ada impor cookie, penyimpanan password, atau ekstraksi token: login
dilakukan langsung di jendela akun masing-masing. Jendela akun tidak diberi
capability Tauri, jadi situs di dalamnya tidak bisa memanggil API aplikasi.

## Menjalankan (pengembangan)

Prasyarat: Node.js 22+, Rust stable (rustup), dan di Windows WebView2
(sudah bawaan Windows 10/11 modern). Di Linux perlu `libwebkit2gtk-4.1-dev`
dan kawan-kawan (lihat `.github/workflows/build.yml`).

```bash
npm install
npm run tauri dev
```

## Build installer

```bash
npm run tauri build
```

Hasilnya di `src-tauri/target/release/bundle/` (`.exe`/`.msi` di Windows,
`.dmg` di macOS, `.deb`/`.AppImage` di Linux). Atau push ke GitHub lalu
jalankan workflow **Build installers** untuk membangun ketiganya di CI.

## Data

- Daftar akun: `<app_data>/accounts.json`
- Profil login per akun: `<app_data>/profiles/<account-id>/`
- Windows: `%APPDATA%\com.riyadhi.multiaccount\`

## Android

Versi Android memakai plugin lokal
`src-tauri/plugins/tauri-plugin-account-webview`: tiap akun dibuka di
Activity WebView tersendiri dengan profil AndroidX WebKit
`MULTI_PROFILE` (cookie/storage terisolasi per akun, dipasang sebelum
`loadUrl`). Syaratnya Android System WebView di HP mendukung fitur itu;
bila tidak, aplikasi memberi peringatan dan sesi bisa tercampur —
perbarui Android System WebView/Chrome. Proxy per akun belum didukung
di Android (WebView Android tidak punya proxy per profil).

Prasyarat build: JDK 17, Android SDK platform 34 + build-tools 34,
NDK 26, target Rust Android.

```bash
export JAVA_HOME=<jdk17>
export ANDROID_HOME=$HOME/Android/Sdk
export NDK_HOME=$ANDROID_HOME/ndk/26.3.11579264
rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android i686-linux-android
npm install
npm run android:init        # sekali saja, membuat src-tauri/gen/android
npm run android:build:debug # APK debug universal (arm64-v8a, armeabi-v7a, x86, x86_64)
```

APK debug hasil build ada di
`src-tauri/gen/android/app/build/outputs/apk/universal/debug/`.
APK release harus ditandatangani keystore sendiri sebelum dibagikan.

### Signing APK release

Sekali saja, buat keystore (butuh JDK 17+):

```bash
bash scripts/create-keystore.sh        # Linux/macOS
# Windows PowerShell: .\scripts\create-keystore.ps1
```

Script membuat `src-tauri/gen/android/release.keystore` dan
`keystore.properties` (keduanya sudah masuk `.gitignore`, jangan
di-commit). **Backup keystore + password-nya**: keystore adalah
identitas aplikasi, hilang berarti pengguna harus uninstall sebelum
bisa memasang versi baru. Setelah itu:

```bash
npm run android:build   # APK release universal bertanda tangan
```

Tanpa `keystore.properties`, build release menghasilkan APK unsigned
yang tidak bisa di-install. Alternatif konfigurasi lewat environment
variable: `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

Di CI, workflow `.github/workflows/build-android-release.yml`
(manual atau tag `android-v*`) membangun APK release bertanda tangan
dari GitHub Secrets `ANDROID_KEYSTORE_BASE64`
(`base64 -w0 release.keystore`), `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, dan opsional `ANDROID_KEY_PASSWORD`, lalu
memverifikasi tanda tangannya dengan `apksigner`.
Workflow `.github/workflows/build-android.yml` membangun APK debug
universal (semua ABI) di CI. APK universal lebih besar karena memuat
library native untuk empat ABI; untuk ukuran terkecil di HP arm64
modern pakai `npm run android:build:arm64`. iOS belum termasuk (butuh macOS + Xcode).
