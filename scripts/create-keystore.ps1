# Membuat keystore release + keystore.properties untuk signing APK (Windows).
# Jalankan sekali saja, lalu BACKUP file .keystore dan password-nya.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
$AndroidDir = "src-tauri/gen/android"
$Keystore = Join-Path $AndroidDir "release.keystore"
$Props = Join-Path $AndroidDir "keystore.properties"
$Alias = if ($env:KEY_ALIAS) { $env:KEY_ALIAS } else { "multi-account" }
if ((Test-Path $Keystore) -or (Test-Path $Props)) {
  Write-Error "Sudah ada $Keystore atau $Props. Berhenti agar keystore lama tidak tertimpa."
}
$Keytool = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME "bin/keytool.exe" } else { "keytool" }
$Password = $env:KEYSTORE_PASSWORD
if (-not $Password) {
  $Secure = Read-Host "Password keystore (min. 6 karakter)" -AsSecureString
  $Password = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secure))
}
$Name = if ($env:KEYSTORE_NAME) { $env:KEYSTORE_NAME } else { "Riyadhi" }
& $Keytool -genkeypair -v -keystore $Keystore -alias $Alias `
  -keyalg RSA -keysize 4096 -validity 10000 `
  -storepass $Password -keypass $Password `
  -dname "CN=$Name, O=Multi Account Manager, C=ID"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
@"
storeFile=release.keystore
storePassword=$Password
keyAlias=$Alias
keyPassword=$Password
"@ | Set-Content -Encoding ascii $Props
Write-Host "Keystore dibuat: $Keystore (alias: $Alias)"
Write-Host "BACKUP keduanya di tempat aman. Jangan commit ke Git."
Write-Host "Build APK release bertanda tangan: npm run android:build"
