# Installing Goom in Ableton Live

## macOS
1. Copy `Goom.vst3` to `~/Library/Audio/Plug-Ins/VST3/` (and `Goom.component` to `~/Library/Audio/Plug-Ins/Components/` if you use AU).
2. The build is not code-signed. If macOS blocks it, run in Terminal:
   `xattr -dr com.apple.quarantine ~/Library/Audio/Plug-Ins/VST3/Goom.vst3`
3. In Live: Settings > Plug-Ins > turn on "Use VST3 Plug-In System Folders", then Rescan.

## Windows
1. Copy the `Goom.vst3` folder to `C:\Program Files\Common Files\VST3\`.
2. In Live: Options > Preferences > Plug-Ins > turn on "Use VST3 Plug-In System Folders", then Rescan.

Goom appears under Plug-Ins > PolyEmu.
