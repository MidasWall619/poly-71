# Installing Goom in Ableton Live

## macOS
1. Unzip the download and double-click `Goom-Installer.pkg`.
2. The installer is not signed by Apple, so macOS may say it "can't be opened". Then: right-click the
   .pkg > Open > Open (or System Settings > Privacy & Security > "Open Anyway").
3. It installs Goom.vst3 to /Library/Audio/Plug-Ins/VST3, Goom.component (AU) to
   /Library/Audio/Plug-Ins/Components, and Goom.app to /Applications.
4. In Live: Settings > Plug-Ins > turn on "Use Audio Units v2" and "Use VST3 Plug-In System Folders",
   then click Rescan (hold Option while clicking for a full rescan). Goom appears under Plug-Ins > PolyEmu.

## Windows
1. Copy the `Goom.vst3` folder to `C:\Program Files\Common Files\VST3\`.
2. In Live: Options > Preferences > Plug-Ins > turn on "Use VST3 Plug-In System Folders", then Rescan.
