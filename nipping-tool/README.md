# Nipping Tool ✂️

A small menu-bar screenshot and screen-recording app for macOS 15+ (Apple Silicon or Intel).
It uses Swift, AppKit, SwiftUI and ScreenCaptureKit, and has no dependencies.

## Features
- **Screenshots** of a region (drag, Shift for a square), a window (hover and click, captured cleanly even if it's covered), or the full screen (press Space or Return in the picker).
- **Recording** of a region, window or full screen to `.mov` (H.264, or HEVC above 4K) at 30 or 60 fps, with optional system audio, microphone and cursor. A red dashed outline marks the recorded region. The menu bar shows a red dot with a timer, and one click stops.
- **Markup window** after each shot, with pen, highlighter, arrow, box and redact tools, plus color, size and undo (⌘Z). You can copy (⌘C), save (⌘S) or Save As (⇧⌘S).
- Delay timer (3, 5 or 10 seconds) with an on-screen countdown.
- Saves to `~/Pictures/Nipping Tool` by default and copies screenshots to the clipboard. Retina DPI is preserved.
- Nipping Tool never appears in its own captures.
- Option to launch at login.

## Shortcuts (global)
| Action | Keys |
|---|---|
| Capture region | ⌃⌥1 |
| Capture window | ⌃⌥2 |
| Capture full screen | ⌃⌥3 |
| Record region | ⌃⌥5 |
| Record window | ⌃⌥6 |
| Record full screen | ⌃⌥7 |
| Stop recording | ⌃⌥0 (or click the red dot) |

In the picker, Esc or a right-click cancels.

## Build
You need Xcode 16 or newer, or its command-line tools (`xcode-select --install`).

```bash
cd NippingTool
chmod +x build_app.sh
./build_app.sh
cp -R "build/Nipping Tool.app" /Applications/
open "/Applications/Nipping Tool.app"
```

On first capture, macOS asks for **Screen & System Audio Recording** permission. Allow it, then quit and reopen the app.
Ad-hoc builds can lose that permission after a rebuild. Signing with your own identity (`SIGN_ID=... ./build_app.sh`) avoids this.

To hack on it in Xcode, run `open Package.swift`. Note that running the bare executable from Xcode skips the Info.plist. For permission prompts to behave, use the built `.app`.

## Icon
`icon/make_icon.py` draws the icon (`pip install cairocffi`). `build_app.sh` turns `icon/AppIcon.iconset` into `AppIcon.icns`.

## Files
- `AppDelegate.swift`: menu bar, hotkeys, and the screenshot and recording flow
- `AreaPicker.swift`: the dimmed overlay for picking a region or window
- `Capture.swift`: ScreenCaptureKit screenshots, PNG writing and clipboard
- `Recorder.swift`: SCStream with SCRecordingOutput to `.mov`
- `Markup.swift`: the annotation window
- `SettingsView.swift`, `Prefs.swift`, `HotKeys.swift`
