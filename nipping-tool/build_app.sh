#!/bin/bash
# Builds "Nipping Tool.app" into ./build
# Optional: SIGN_ID="Apple Development: you@example.com (TEAMID)" ./build_app.sh
#   A real signing identity keeps the Screen Recording permission across rebuilds.
#   Without one, the app is ad-hoc signed and macOS may ask for permission again after each rebuild.
set -euo pipefail
cd "$(dirname "$0")"

swift build -c release
BIN="$(swift build -c release --show-bin-path)/NippingTool"

APP="build/Nipping Tool.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/NippingTool"
cp Info.plist "$APP/Contents/Info.plist"
iconutil -c icns icon/AppIcon.iconset -o "$APP/Contents/Resources/AppIcon.icns"

codesign --force --deep --sign "${SIGN_ID:--}" "$APP"

echo "Built: $APP"
echo "Install: cp -R \"$APP\" /Applications/ && open \"/Applications/Nipping Tool.app\""
