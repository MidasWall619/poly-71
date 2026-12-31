# Deodar

A pin-matrix synthesizer modelled on the EMS VCS 3 of 1969. It is an instrument, and it can also treat other tracks. It is not made or endorsed by EMS.

## Install on a Mac
1. Unzip the download and open `Deodar-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `Deodar.vst3` folder into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Hands on
- **Pins.** Take one from the tray, drop it into a hole. The row is where sound or voltage comes from, the column is where it goes. Drag a pin to another hole to move it. Drop it anywhere else and it is out. A click on an empty hole adds another pin of the last kind. A right-click lists the three kinds.
- White pins join with 2.7k and 5 % tolerance, red ones with 2.7k and 1 % for tuning, green ones with 68k for a weaker dose.
- **Cables.** Drag from a socket in the upper row to one below. Grab a plug at the lower end to move it or to pull it out. OUT 1 into INPUT 1 gives feedback.
- **Joystick.** It stays where you leave it. Let go with Shift held, or double-click, and it springs back. Pitch bend and the modulation wheel push it too.
- **Knobs.** Hold Shift when you grab one for fine work. Double-click brings back the preset's value.
- **UNDO** takes back pins, cables, presets and TUNE, step by step.

## Playing it
- It plays one note at a time. The keyboard's pitch comes in at INPUT 2, so a pin from INPUT 2 to an oscillator makes that oscillator follow the keys. INPUT 2's level sets the size of the octave. TUNE sets it for you.
- OFF at 10 waits for a key. Below 10 the envelope repeats by itself.
- Nothing is buffered: a second pin in a row or column makes the first one weaker, and can shift the tuning a little. That is the original.
- A positive voltage lowers the pitch of oscillators and filter, also as on the original.
- To treat another track in Ableton Live, choose that track as the plugin's side-chain. It arrives at HOST LEFT and HOST RIGHT. The presets under "Treat a sound" are ready for it.
- Turn the volume down before you wire outputs back into inputs.

## Your own knobs and pads (MIDI learn)
- Right-click any control and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Buttons and switches can be linked too, and they also take pads.
- One knob can move several controls. A linked knob, wheel or pedal does its new job only.
- The same menu removes a link and lists all of them. Every new Deodar you open knows your links, and a song keeps its own.
- Pins can be linked too: right-click a hole in the pin board, and a pad then puts the pin in and pulls it out. The cables between the sockets stay with the mouse.
