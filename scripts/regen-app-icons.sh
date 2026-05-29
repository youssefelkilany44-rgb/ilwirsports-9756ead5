#!/usr/bin/env bash
# Regenerate Capacitor native icon + splash sets from public/icon-1024.png,
# bump the favicon/manifest cache-buster, and (optionally) build native binaries.
#
# Usage:
#   ./scripts/regen-app-icons.sh                  # regenerate assets only
#   ./scripts/regen-app-icons.sh --build-android  # + assemble debug APK
#   ./scripts/regen-app-icons.sh --build-ios      # + xcodebuild archive (macOS only)
#   ./scripts/regen-app-icons.sh --build-all      # + both
#
# Requirements:
#   - Node 20+, npm
#   - Android: Android SDK + JDK 17 on PATH (ANDROID_HOME set)
#   - iOS: macOS + Xcode + CocoaPods
set -euo pipefail

# Prevent JS heap exhaustion during Vite build + capacitor-assets generation.
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=8192}"
export GRADLE_OPTS="${GRADLE_OPTS:--Xmx6g -Dorg.gradle.jvmargs=-Xmx6g}"


ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

SOURCE_ICON="public/icon-1024.png"
BG_COLOR="#0A0A0A"

if [[ ! -f "$SOURCE_ICON" ]]; then
  echo "✗ Missing $SOURCE_ICON — replace it with your new 1024×1024 app icon and rerun."
  exit 1
fi

echo "▶ Installing deps"
npm install --no-audit --no-fund

echo "▶ Ensuring @capacitor/assets is available"
npm install --no-save -D @capacitor/assets@^3

echo "▶ Building web bundle"
npm run build

echo "▶ Validating web build output"
WEB_DIR="dist/client"
if [[ ! -f "$WEB_DIR/index.html" ]]; then
  echo "✗ $WEB_DIR/index.html missing — Capacitor sync cannot proceed."
  echo "  (public/index.html is the native shell; ensure it exists and the build copied it.)"
  ls -la "$WEB_DIR" || true
  exit 1
fi
echo "  ↳ $WEB_DIR/index.html present"

echo "▶ Bumping favicon/manifest version (cache-buster)"
NEW_VER="$(date +%s)"
# Update ?v=... query in __root.tsx
if [[ -f src/routes/__root.tsx ]]; then
  sed -i.bak -E "s#(favicon\.ico\?v=)[0-9]+#\1${NEW_VER}#g; s#(apple-touch-icon\.png\?v=)[0-9]+#\1${NEW_VER}#g; s#(icon-(192|512)\.png\?v=)[0-9]+#\1${NEW_VER}#g" src/routes/__root.tsx
  rm -f src/routes/__root.tsx.bak
fi
# Update manifest
if [[ -f public/manifest.webmanifest ]]; then
  sed -i.bak -E "s#(icon-(192|512)\.png\?v=)[0-9]+#\1${NEW_VER}#g" public/manifest.webmanifest
  rm -f public/manifest.webmanifest.bak
fi
echo "  ↳ cache-buster set to v=${NEW_VER}"

MODE="${1:-}"

echo "▶ Staging assets/ directory for @capacitor/assets"
ASSETS_DIR="$ROOT/assets"
mkdir -p "$ASSETS_DIR"
cp "$ROOT/$SOURCE_ICON" "$ASSETS_DIR/icon.png"
cp "$ROOT/$SOURCE_ICON" "$ASSETS_DIR/icon-only.png"
cp "$ROOT/$SOURCE_ICON" "$ASSETS_DIR/icon-foreground.png"
cp "$ROOT/$SOURCE_ICON" "$ASSETS_DIR/splash.png"
cp "$ROOT/$SOURCE_ICON" "$ASSETS_DIR/splash-dark.png"

if [[ "$MODE" == "--build-android" || "$MODE" == "--build-all" || -z "$MODE" ]]; then
  echo "▶ Ensuring Android platform exists"
  if [[ ! -d android ]]; then
    npx cap add android
  fi
  [[ -d android ]] || {
    echo "ERROR: Android platform was not created"
    exit 1
  }

  echo "▶ Generating Capacitor icon + splash sets (Android)"
  npx capacitor-assets generate \
    --android \
    --assetPath "$ASSETS_DIR" \
    --iconBackgroundColor  "$BG_COLOR" \
    --splashBackgroundColor "$BG_COLOR"

  echo "▶ Syncing Android"
  npx cap sync android

  [[ -f android/app/src/main/assets/capacitor.config.json ]] || {
    echo "ERROR: Capacitor Android assets not generated"
    exit 1
  }
fi

if [[ "$MODE" == "--build-ios" || "$MODE" == "--build-all" ]]; then
  if [[ "$(uname)" != "Darwin" ]]; then
    echo "✗ iOS build requires macOS — skipping iOS platform setup."
  else
    echo "▶ Ensuring iOS platform exists"
    if [[ ! -d ios ]]; then
      npx cap add ios
    fi
    [[ -d ios ]] || {
      echo "ERROR: iOS platform was not created"
      exit 1
    }

    echo "▶ Generating Capacitor icon + splash sets (iOS)"
    npx capacitor-assets generate \
      --ios \
      --assetPath "$ASSETS_DIR" \
      --iconBackgroundColor  "$BG_COLOR" \
      --splashBackgroundColor "$BG_COLOR"

    echo "▶ Syncing iOS"
    npx cap sync ios

    [[ -f ios/App/App/capacitor.config.json ]] || {
      echo "ERROR: Capacitor iOS assets not generated"
      exit 1
    }
  fi
fi

if [[ "$MODE" == "--build-android" || "$MODE" == "--build-all" ]]; then
  echo "▶ Building Android debug APK"
  ( cd android && ./gradlew assembleDebug )
  echo "  ↳ APK: android/app/build/outputs/apk/debug/app-debug.apk"
fi


if [[ "$MODE" == "--build-ios" || "$MODE" == "--build-all" ]]; then
  if [[ "$(uname)" != "Darwin" ]]; then
    echo "✗ iOS build requires macOS — skipping."
  else
    echo "▶ Archiving iOS app (unsigned)"
    ( cd ios/App && xcodebuild -workspace App.xcworkspace -scheme App -configuration Release -sdk iphoneos -archivePath build/App.xcarchive archive CODE_SIGNING_ALLOWED=NO )
    echo "  ↳ Archive: ios/App/build/App.xcarchive"
  fi
fi

echo "✓ Done. Commit the updated native icon/splash assets + cache-buster."
