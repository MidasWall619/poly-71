# All the plugins in one go

Goom (Polymoog), Chorale 330 and Chorale 350 (Roland vocoders), Shoal (Polychorus), Kachkanar (Formanta Rokton),
Dirizhor (Formanta Maestro), Zwanziger (Wersi EX20), Quad-Phase (Mu-Tron Bi-Phase), Brandung (PPG Wave),
Deodar (EMS VCS 3) and Kagami (Yamaha SY99).

## Install on a Mac
1. Close Ableton Live and open `All-Plugins-Installer.pkg`. It installs every plugin as VST3 and AU, and the standalone apps. Older versions are replaced.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Close Ableton Live and copy everything inside the `VST3` folder into `C:\Program Files\Common Files\VST3\`. Say yes to replacing the older versions.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.
The `Standalone` folder holds the same plugins as ordinary programs, for playing without Ableton.

## Your own knobs and pads
Right-click any control in any of the plugins, choose "Link to a MIDI control", and move a knob, fader or pad on your controller.
The control blinks pink while it waits and keeps a pink dot once it is linked.

Shoal, Quad-Phase and Chorale 350 are audio effects, so Live does not send them your controller by itself. Add an empty MIDI track, set its
"MIDI From" to your controller and its monitor to "In", set "MIDI To" to the track the effect is on, and choose the effect in the box below that.

The `Guides` folder has a page for each plugin.
