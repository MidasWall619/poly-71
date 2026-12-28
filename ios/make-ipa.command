#!/bin/bash
# Builds FurForm.ipa for sideloading (Sideloadly, AltStore and the like), on a Mac with Xcode.
# Double-click this file in Finder, or run it in Terminal. The .ipa is unsigned: the sideloading app signs it with your Apple ID.
# Its first run downloads the Capacitor Swift packages from GitHub, so it needs the internet.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/App"

if ! command -v xcodebuild >/dev/null || ! xcodebuild -version >/dev/null 2>&1; then
  echo "Xcode isn't set up. Install Xcode from the App Store, open it once, then run:"
  echo "  sudo xcode-select -s /Applications/Xcode.app"
  exit 1
fi
for p in filesystem haptics share; do
  if [ ! -f "$here/../node_modules/@capacitor/$p/Package.swift" ]; then
    echo "Missing node_modules/@capacitor/$p beside this ios folder. Unzip the whole FurForm iOS project zip, not just ios/."
    exit 1
  fi
done

version="$(grep -m1 'MARKETING_VERSION' App.xcodeproj/project.pbxproj | sed 's/[^0-9.]//g')"
out="$here/build-ipa"
rm -rf "$out"
mkdir -p "$out"

echo "Building FurForm $version for iPhone and iPad (a few minutes the first time)..."
xcodebuild -project App.xcodeproj -scheme App -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' \
  -derivedDataPath "$out/derived" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" \
  build > "$out/build.log" 2>&1 || true

app="$out/derived/Build/Products/Release-iphoneos/App.app"
if [ ! -d "$app" ]; then
  echo "The build failed. Xcode said:"
  grep -E "error:" "$out/build.log" | sort -u | head -20
  echo "The whole log is in $out/build.log"
  exit 1
fi

mkdir -p "$out/Payload"
cp -R "$app" "$out/Payload/"
ipa="$here/FurForm-$version.ipa"
rm -f "$ipa"
(cd "$out" && zip -qry "$ipa" Payload)
rm -rf "$out"
echo
echo "Done: $ipa"
echo "Open it in Sideloadly (or AltStore) and sign it with your Apple ID."
[ -z "${CI:-}" ] && open -R "$ipa" 2>/dev/null || true
