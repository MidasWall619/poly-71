# Dirizhor (Дирижёр)

A four-voice analog synthesizer modelled on the circuit of the Soviet Formanta Maestro. It is an instrument.

## Install on a Mac
1. Unzip the download and open `Dirizhor-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `Dirizhor.vst3` folder into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Playing it
- The ENGLISH button changes every label.
- Pick a row with the buttons on the left and a column with the buttons underneath. The column also sets the octave, 32' to 2'.
- The FILTER knobs only act on the brass row and the string bass. DECAY acts on everything else. The original works this way.
- It plays four notes at once. With more keys held, the four highest sound.
- The joystick bends the pitch up and down and adds vibrato to the left. The pitch and mod wheels do the same.
- Arpeggio: with KEYS chosen, held keys always arpeggiate. With MEM chosen, hold up to four keys and press START to latch them.

## The mods
The MODS button at the top left opens a unit of eight circuit mods on the back of the keys, each with its own switch. They keep
working while the unit is hidden, and the lamp shows that one is on. With all of them off you hear the stock circuit.
- FILTER FOR ALL makes the FILTER knobs work on every timbre.
- SCREAMING FILTER is heard on the brass and the string bass, or on anything once FILTER FOR ALL is on. CUTOFF sets the note it sings.
- CRUSHED CONVERTER does nothing to the clarinet, flute and piccolo, because their square wave never passes through the converter.
- CHORUS CLOCK BEND switches the chorus on by itself.

## Your own knobs and pads (MIDI learn)
- Right-click any control and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Buttons and switches can be linked too, and they also take pads.
- One knob can move several controls. A linked knob, wheel or pedal does its new job only.
- The same menu removes a link and lists all of them. Every new Dirizhor you open knows your links, and a song keeps its own.
- The joystick has two directions, and each can have its own knob.
