#!/usr/bin/env bash
# Membuat keystore release + keystore.properties untuk signing APK.
# Jalankan sekali saja, lalu BACKUP file .keystore dan password-nya:
# keystore yang hilang = tidak bisa update aplikasi yang sudah terpasang.
set -euo pipefail
cd "$(dirname "$0")/.."
ANDROID_DIR="src-tauri/gen/android"
KEYSTORE="$ANDROID_DIR/release.keystore"
PROPS="$ANDROID_DIR/keystore.properties"
ALIAS="${KEY_ALIAS:-multi-account}"
if [ -e "$KEYSTORE" ] || [ -e "$PROPS" ]; then
  echo "Sudah ada $KEYSTORE atau $PROPS. Berhenti agar keystore lama tidak tertimpa." >&2
  exit 1
fi
KEYTOOL="keytool"
[ -n "${JAVA_HOME:-}" ] && KEYTOOL="$JAVA_HOME/bin/keytool"
command -v "$KEYTOOL" >/dev/null || { echo "keytool tidak ditemukan. Pasang JDK 17+ atau set JAVA_HOME." >&2; exit 1; }
PASSWORD="${KEYSTORE_PASSWORD:-}"
if [ -z "$PASSWORD" ]; then
  read -r -s -p "Password keystore (min. 6 karakter): " PASSWORD; echo
  read -r -s -p "Ulangi password: " CONFIRM; echo
  [ "$PASSWORD" = "$CONFIRM" ] || { echo "Password tidak sama." >&2; exit 1; }
fi
NAME="${KEYSTORE_NAME:-Riyadhi}"
"$KEYTOOL" -genkeypair -v \
  -keystore "$KEYSTORE" -alias "$ALIAS" \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass "$PASSWORD" -keypass "$PASSWORD" \
  -dname "CN=$NAME, O=Multi Account Manager, C=ID"
cat > "$PROPS" <<EOF
storeFile=release.keystore
storePassword=$PASSWORD
keyAlias=$ALIAS
keyPassword=$PASSWORD
EOF
chmod 600 "$KEYSTORE" "$PROPS" 2>/dev/null || true
echo
echo "Keystore dibuat: $KEYSTORE (alias: $ALIAS)"
echo "Konfigurasi:     $PROPS"
echo "BACKUP keduanya di tempat aman. Jangan commit ke Git."
echo "Build APK release bertanda tangan: npm run android:build"
