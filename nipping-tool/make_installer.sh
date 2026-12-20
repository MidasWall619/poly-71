#!/bin/bash
# Builds the app, then packages it in ./build/dist:
#   Nipping-Tool-Installer.pkg  – double-click installer, puts the app in /Applications
#   Nipping-Tool.dmg            – drag-to-Applications disk image
# VERSION can be passed in (CI uses 1.0.<run number>).
set -euo pipefail
cd "$(dirname "$0")"

VERSION="${VERSION:-1.0.0}"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $VERSION" Info.plist
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion $VERSION" Info.plist

./build_app.sh

APP="build/Nipping Tool.app"
DIST="build/dist"
rm -rf build/pkgroot build/dmgroot "$DIST"
mkdir -p build/pkgroot "$DIST"

# --- .pkg ---
ditto "$APP" "build/pkgroot/Nipping Tool.app"
# Not relocatable: otherwise Installer may "update" some other copy with the same bundle id
# (an unzipped download, a build folder) instead of installing into /Applications.
pkgbuild --analyze --root build/pkgroot build/comp.plist
python3 -c 'import plistlib,sys; f=sys.argv[1]; d=plistlib.load(open(f,"rb")); [c.update(BundleIsRelocatable=False) for c in d]; plistlib.dump(d,open(f,"wb"))' build/comp.plist
# Quit any running copy first, so the old app can be replaced.
mkdir -p build/scripts
printf '#!/bin/sh\npkill -x NippingTool || true\nsleep 1\nexit 0\n' > build/scripts/preinstall
chmod +x build/scripts/preinstall
pkgbuild --root build/pkgroot --component-plist build/comp.plist --scripts build/scripts \
         --identifier local.nippingtool.app.pkg --version "$VERSION" \
         --install-location /Applications build/nipping-component.pkg
productbuild --package build/nipping-component.pkg "$DIST/Nipping-Tool-Installer.pkg"

# --- .dmg ---
mkdir -p build/dmgroot
ditto "$APP" "build/dmgroot/Nipping Tool.app"
ln -s /Applications build/dmgroot/Applications
hdiutil create -volname "Nipping Tool" -srcfolder build/dmgroot -ov -format UDZO "$DIST/Nipping-Tool.dmg" >/dev/null

cp README.md "$DIST/"
echo "Packaged $VERSION:"
ls -lh "$DIST"
