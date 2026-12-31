# Zwanziger

A 20-voice digital synthesizer with one analog filter, modelled on the Wersi EX20 (the rack version of the MK1). It is an
instrument. It is not made or endorsed by Wersi.

## Install on a Mac
1. Unzip the download and open `Zwanziger-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `Zwanziger.vst3` folder into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Playing it
- The sixteen sliders change job with the buttons on the right, as on the EX20. HARMONICS draws the wave, VOICE and ENVELOPE
  shape the chosen layer, FILTER and OUTPUT belong to the whole sound, PLAY holds performance settings.
- A sound has up to four layers. Each layer uses one of the twenty voices for every note.
- All voices share one filter, so a new note can restart the filter for the notes that are already sounding. The original does this.
- Changes to a layer are heard from the next note on. The original does this too.
- Touch is steep: the machine reaches full level near velocity 110 and falls off fast below. CURVE on the PLAY page offers its three curves.
- The ensemble is about 5 dB louder on the right, because the drawings have a 12k resistor there and 22k on the left.
  The host parameter "Ensemble Balance" centres it.
- LOAD VOICES reads .syx files saved from a real MK1 or EX20. They play on the same engine but cannot be edited on the sliders.

## Your own knobs and pads (MIDI learn)
- Right-click any control and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Buttons and switches can be linked too, and they also take pads.
- One knob can move several controls. A linked knob, wheel or pedal does its new job only.
- The same menu removes a link and lists all of them. Every new Zwanziger you open knows your links, and a song keeps its own.
