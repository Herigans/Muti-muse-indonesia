#!/usr/bin/env bash
# Build APK debug universal + arm64 (lebih kecil untuk dibagikan).
# Kalau gagal, 60 baris terakhir log diterbitkan sebagai annotation
# GitHub Actions supaya penyebabnya terbaca dari API.
set -o pipefail
bash scripts/fetch-singbox.sh
{ tauri android build --debug --apk && tauri android build --debug --apk --target aarch64; } 2>&1 | tee build-android.log
ec=${PIPESTATUS[0]}
if [ "$ec" -ne 0 ]; then
  MSG=$(tail -n 60 build-android.log | sed 's/%/%25/g' | awk 'BEGIN{ORS="%0A"} {print}')
  echo "::error title=Build Android gagal::$MSG"
fi
exit "$ec"
