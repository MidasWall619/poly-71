# Kagami

A synthesizer modelled on the Yamaha SY99, with an image synth built into its FM engine. It is an instrument. It is not made or endorsed by Yamaha.

## Install on a Mac
1. Unzip the download and open `Kagami-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `Kagami.vst3` folder into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## The faders
- Drag up and down. Hold shift for fine steps. The mouse wheel moves one step. Double-click goes back to the start value.
- Faders with names instead of numbers (waves, effect types, controllers) open a list when you click them. On and off flip with a click.
- The display shows the full name and value of whatever you point at. Click its left side for the list of voices, and the drawing at its right to pick an algorithm.
- Greyed-out elements are not used in the voice mode you chose (Voice & Controllers, first fader).
- NOTES at the top right: "original" gives each voice as many notes as the instrument had.

## Your own knobs and pads (MIDI learn)
- Right-click any fader and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Buttons can be linked too: voices, rooms, elements, growing, picture filters, recording a move. So can on/off faders. They also take pads.
- In the Blend Room, right-click the joystick plate to link its two directions, a sound card to grow or show that sound, and a kept patch to recall it from a pad.
- One knob can move several controls. A linked knob, wheel or pedal does its new job only.
- The same menu removes a link and lists all of them. Every new Kagami you open knows your links, and a song keeps its own.
- What only makes sense with the mouse stays with the mouse: painting, dropping files, LOAD and SAVE.

## Loading your own things
Press LOAD, or drop files anywhere on the panel.
- Voices: SysEx dumps (.syx) of the SY99, SY77 and TG77, and SY77 disk files. They join the voice list as your own group.
- Cards: images of SY77 and SY99 wave cards. Their waves appear when a Bank fader is set to card.
- Samples: WAV, AIFF, FLAC, OGG, TX16W waves and MIDI sample dumps. In a sample (AWM) element they play on the keys. In an FM (AFM) element
  they are wired into the operators and modulate them. Drop several at once and they are spread across the keys.
- You can also send a voice from the instrument itself over MIDI while the plugin is open.
- The sounds built into a real SY99 are Yamaha's and are not included. Voices that use them play on stand-in waves of our own under the same names.

## The Image Room
Height is pitch, brightness is level, left to right is time. Turn on "Image engine" and hold a note.
- WHAT THE LIGHT PLAYS: how much the picture drives the six operators, becomes their waveform, or plays partials of its own.
- WHAT THE COLOURS DO: red opens the FM depth, green the filter, blue the feedback. Each can be pointed at something else.
- LIVING PICTURE: warp, swirl, ripple, melt and blur move the picture while you play, and you hear it move.
- Morph leads from picture A to picture B. "Wheel>morph" gives that to the modulation wheel.
- Path: forward, backward, back and forth, spiral, orbit, wander, or your own line with "Draw path".
- Paint with the twelve brushes. The gold names at the right change the whole picture and use the grid number. Undo steps back 24 times.
- GROW A VOICE reads the whole picture at once and sets every fader from it. ANOTHER ONE reads it differently.
- "Keep pic" at the top right holds your picture while you step through voices.

## The Blend Room
Four sounds stand around a joystick: A left, B top, C right, D bottom. Push towards a sound and you hear more of it.
- GROW on a card grows a new sound there from its picture. FILL loads a voice, picture or patch into it, CLEAR empties it. Two or three sounds blend as well as four.
- GROW FOUR (or "Grow four and blend" in the Image Room) reads the current picture in four different ways and starts a blend.
- Click a card and all the other rooms show that sound, so you can shape it with the faders.
- LAYER plays all four sounds at once. MELT mixes their fader values into one new voice, which costs a quarter of the computing power.
- Hold keeps the sounds ringing while a key is down. At 0 they fade the way they were grown.
- Precise control: drag, with shift for eight times finer steps, arrow keys for single steps, a double-click for the middle. A real joystick works on MIDI CC 16 (left-right) and 17 (up-down).
- RECORD MOVE, then steer: the move is kept and replays with every note. "Movement" also has a loop, back and forth, a circle and a wander.
  You can still steer by hand while it moves.
- MELT TO ONE turns what you hear at the stick into one ordinary voice.

## Keeping patches
- KEEP SOUND puts the sound on the faders, with its pictures, on the patch shelf. KEEP WHOLE BLEND keeps all four, the stick and its move.
- Click a patch to recall it, drag it onto a card to put it into a blend, right-click for more. "My patches" in the voice list has them too.
- Patches are files ending in .kagami, in `~/Library/Audio/Presets/PolyEmu/Kagami` on a Mac and `Documents\Kagami\Patches` on Windows.
- Samples you loaded are kept in your song, not in a patch.
