#!/usr/bin/env bash
# Regenerate Capacitor native icon + splash sets from public/icon-1024.png,
# bump the favicon/manifest cache-buster, and (optionally) build native binaries.
#
# Transfer-proof: no hardcoded paths, workspace IDs, repo names, owners, or
# branches. Everything is derived from the current git checkout.
#
# Usage:
#   ./scripts/regen-app-icons.sh                  # regenerate Android assets only
#   ./scripts/regen-app-icons.sh --build-android  # + assemble debug APK
#   ./scripts/regen-app-icons.sh --build-ios      # + xcodebuild archive (macOS only)
#   ./scripts/regen-app-icons.sh --build-all      # + both

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/lib/detect-paths.sh"

# Memory limits for Vite + Gradle (inheritable by child processes)
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=8192}"
export GRADLE_OPTS="${GRADLE_OPTS:--Xmx6g -Dorg.gradle.jvmargs=-Xmx6g}"

BG_COLOR="#0A0A0A"
MODE="${1:-}"

cd "$ROOT"

echo "▶ Installing dev deps + @capacitor/assets"
npm install --no-audit --no-fund
npm install --no-save -D @capacitor/assets@^3

# Preflight: Node, deps, capacitor alignment, icon, manifest, web build
"$SCRIPT_DIR/preflight.sh"

echo "▶ Bumping favicon/manifest version (cache-buster)"
NEW_VER="$(date +%s)"
if [[ -f src/routes/__root.tsx ]]; then
  sed -i.bak -E "s#(favicon\.ico\?v=)[0-9]+#\1${NEW_VER}#g; s#(apple-touch-icon\.png\?v=)[0-9]+#\1${NEW_VER}#g; s#(icon-(192|512)\.png\?v=)[0-9]+#\1${NEW_VER}#g" src/routes/__root.tsx
  rm -f src/routes/__root.tsx.bak
fi
if [[ -f "$MANIFEST" ]]; then
  sed -i.bak -E "s#(icon-(192|512)\.png\?v=)[0-9]+#\1${NEW_VER}#g" "$MANIFEST"
  rm -f "$MANIFEST.bak"
fi
echo "  ↳ cache-buster v=${NEW_VER}"

echo "▶ Writing public/version.json"
"$SCRIPT_DIR/bump-version.sh"

echo "▶ Staging assets/ directory for @capacitor/assets"
mkdir -p "$ASSETS_DIR"
cp "$SOURCE_ICON" "$ASSETS_DIR/icon.png"
cp "$SOURCE_ICON" "$ASSETS_DIR/icon-only.png"
cp "$SOURCE_ICON" "$ASSETS_DIR/icon-foreground.png"
cp "$SOURCE_ICON" "$ASSETS_DIR/splash.png"
cp "$SOURCE_ICON" "$ASSETS_DIR/splash-dark.png"

# ----- Android -----
if [[ "$MODE" == "--build-android" || "$MODE" == "--build-all" || -z "$MODE" ]]; then
  echo "▶ Ensuring Android platform exists"
  if [[ ! -d "$ANDROID_DIR" ]]; then
    npx cap add android
  fi
  [[ -d "$ANDROID_DIR" ]] || { echo "ERROR: Android platform was not created"; exit 1; }

  echo "▶ Generating Capacitor Android icon + splash sets"
  npx capacitor-assets generate \
    --android \
    --assetPath "$ASSETS_DIR" \
    --iconBackgroundColor  "$BG_COLOR" \
    --splashBackgroundColor "$BG_COLOR"

  echo "▶ Syncing Android"
  npx cap sync android

  [[ -f "$ANDROID_DIR/app/src/main/assets/capacitor.config.json" ]] \
    || { echo "ERROR: Capacitor Android assets not generated"; exit 1; }
fi

# ----- iOS -----
if [[ "$MODE" == "--build-ios" || "$MODE" == "--build-all" ]]; then
  if [[ "$(uname)" != "Darwin" ]]; then
    echo "✗ iOS build requires macOS — skipping iOS setup."
  else
    echo "▶ Ensuring iOS platform exists"
    if [[ ! -d "$IOS_DIR" ]]; then
      npx cap add ios
    fi
    [[ -d "$IOS_DIR" ]] || { echo "ERROR: iOS platform was not created"; exit 1; }

    echo "▶ Generating Capacitor iOS icon + splash sets"
    npx capacitor-assets generate \
      --ios \
      --assetPath "$ASSETS_DIR" \
      --iconBackgroundColor  "$BG_COLOR" \
      --splashBackgroundColor "$BG_COLOR"

    echo "▶ Syncing iOS"
    npx cap sync ios

    [[ -f "$IOS_DIR/App/App/capacitor.config.json" ]] \
      || { echo "ERROR: Capacitor iOS assets not generated"; exit 1; }
  fi
fi

# ----- Native builds -----
if [[ "$MODE" == "--build-android" || "$MODE" == "--build-all" ]]; then
  echo "▶ Building Android debug APK"
  ( cd "$ANDROID_DIR" && ./gradlew assembleDebug )
  echo "  ↳ APK: android/app/build/outputs/apk/debug/app-debug.apk"
fi

if [[ "$MODE" == "--build-ios" || "$MODE" == "--build-all" ]]; then
  if [[ "$(uname)" == "Darwin" ]]; then
    echo "▶ Archiving iOS app (unsigned)"
    ( cd "$IOS_DIR/App" && xcodebuild -workspace App.xcworkspace -scheme App -configuration Release -sdk iphoneos -archivePath build/App.xcarchive archive CODE_SIGNING_ALLOWED=NO )
    echo "  ↳ Archive: ios/App/build/App.xcarchive"
  fi
fi

echo "✓ Done."
