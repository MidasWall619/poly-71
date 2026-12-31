#!/bin/bash
# Wraps the built VST3 and AU into one .pkg. Ad-hoc signed: free, but macOS asks for approval the first time.
set -euo pipefail
cd "$(dirname "$0")/.."
V="${STAIRCASE_VERSION:-0.1.0}"; A=build/Staircase_artefacts/Release; R=$(mktemp -d)
mkdir -p out "$R/Library/Audio/Plug-Ins/VST3" "$R/Library/Audio/Plug-Ins/Components"
ditto "$A/VST3/Staircase.vst3" "$R/Library/Audio/Plug-Ins/VST3/Staircase.vst3"
ditto "$A/AU/Staircase.component" "$R/Library/Audio/Plug-Ins/Components/Staircase.component"
codesign --force --deep -s - "$R/Library/Audio/Plug-Ins/VST3/Staircase.vst3" "$R/Library/Audio/Plug-Ins/Components/Staircase.component"
# keep macOS from "relocating" the install to a stray copy of the plugin elsewhere on the disk
pkgbuild --analyze --root "$R" "$R.plist"
for i in 0 1; do plutil -replace "$i.BundleIsRelocatable" -bool NO "$R.plist"; done
pkgbuild --root "$R" --component-plist "$R.plist" --identifier com.midaswall.staircase.pkg --version "$V" --install-location / out/Staircase-Mac.pkg
