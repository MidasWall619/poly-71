# Kachkanar (Качканар)

An analog drum synthesizer modelled on the circuit of the Soviet Formanta Rokton, with its sixteen factory rhythms and an added 16-step sequencer. It is an instrument.

## Install on a Mac
1. Unzip the download and open `Kachkanar-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `Kachkanar.vst3` folder into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Playing it
- The ENGLISH button at the top changes every label. Click a drum's name to hear it.
- MIDI notes follow the General MIDI drum map: 36 bass drum, 38 snare, 43 / 47 / 50 big, middle and small tom,
  42 / 46 / 44 closed, open and pedal hi-hat, 49 cymbal. Controller 4 is the hi-hat pedal.
- RANGE is the sweep. In the middle the pitch holds still, to the right it falls from above, to the left it rises from below.
- FILTER gets darker clockwise, and most of its travel is in the last quarter, as in the circuit.
- The lit button under each drum chooses your knobs or the fixed factory sound. Press MODE and the same buttons choose
  which channels the autorhythm plays instead.

## The mods
The MODS button at the top swaps the sequencer for a unit of eight circuit mods, each with its own switch. They keep working
while the unit is hidden, and the lamp on the button shows that one is on. With all of them off you hear the stock circuit.
- SCREAMING FILTER needs noise to work on, so turn BALANCE towards noise. DEPTH and the drum's FILTER knob set the pitch of the howl.
- CROSS-MOD bends each drum with the oscillator of the drum on its right, and the bass drum with the snare's.
- OUTPUT OVERDRIVE is on the main output only. The Phones and separate outputs stay clean.

## The sequencer
- Click a step to switch it on or off, drag up or down on it for velocity, drag sideways to paint. Click a step number to set the length.
- DRAG MIDI: drag it onto a MIDI track to make a clip of the pattern, or of the whole chain A to D.
- Drop a .mid file anywhere on the plugin to load it. One bar goes into the pattern you see, and longer files fill A to D (four bars at most).
- HOST TEMPO on: once the song plays, the pattern locks to it and stops with it. With the song stopped, START plays it on its own.
- COPY FACTORY RHYTHM puts the chosen autorhythm on the grid so you can edit it. UNDO brings back the previous patterns.

## Your own knobs and pads (MIDI learn)
- Right-click any control and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Buttons and switches can be linked too, and they also take pads.
- One knob can move several controls. A linked knob, wheel or pedal does its new job only.
- The same menu removes a link and lists all of them. Every new Kachkanar you open knows your links, and a song keeps its own.
- The drum pads and the steps of the pattern can be linked as well.
