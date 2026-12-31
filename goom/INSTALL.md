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

## Your own knobs and pads (MIDI learn)
- Right-click any control and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Buttons and switches can be linked too, and they also take pads.
- One knob can move several controls. A linked knob, wheel or pedal does its new job only.
- The same menu removes a link and lists all of them. Every new Goom you open knows your links, and a song keeps its own.
- The cables in the patch bay stay with the mouse.
