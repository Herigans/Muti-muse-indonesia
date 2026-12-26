#!/usr/bin/env bash
# Unduh binary resmi sing-box (SagerNet) per ABI dan tanam sebagai
# libsingbox.so di jniLibs supaya terekstrak ke nativeLibraryDir dan bisa
# dieksekusi Android. Dijalankan sebelum build APK (CI maupun lokal).
set -euo pipefail
VERSION="${SINGBOX_VERSION:-1.14.11}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
JNI="$ROOT/src-tauri/gen/android/app/src/main/jniLibs"
fetch() { # $1 = arch sing-box, $2 = ABI Android
  local dest="$JNI/$2/libsingbox.so"
  if [ -s "$dest" ]; then echo "sing-box $2 sudah ada, lewati"; return; fi
  echo "Unduh sing-box $VERSION android-$1 -> $2"
  local tmp; tmp="$(mktemp -d)"
  curl -fsSL "https://github.com/SagerNet/sing-box/releases/download/v${VERSION}/sing-box-${VERSION}-android-$1.tar.gz" -o "$tmp/sb.tgz"
  tar xzf "$tmp/sb.tgz" -C "$tmp"
  local bin; bin="$(find "$tmp" -type f -name sing-box | head -n 1)"
  [ -n "$bin" ] || { echo "binary sing-box tidak ditemukan di arsip $1" >&2; exit 1; }
  mkdir -p "$JNI/$2"
  cp "$bin" "$dest"
  chmod 755 "$dest"
  rm -rf "$tmp"
  ls -lh "$dest"
}
fetch arm64 arm64-v8a
fetch arm armeabi-v7a
fetch 386 x86
fetch amd64 x86_64
echo "Core sing-box $VERSION tertanam untuk 4 ABI."
