# Brandung

An eight-voice wavetable synthesizer with analog-style filters, modelled on the PPG Wave 2.2. It is an instrument. It is not made or endorsed by PPG.

## Install on a Mac
1. Unzip the download and open `Brandung-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `Brandung.vst3` folder into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Playing it
- Turn WAVES-OSC while holding a note: that walks through the 64 waves of the table. ENV 1 WAVES lets the envelope do the walking.
- Click the top line of the display for the list of programs, sorted into Brandung, Wild and 1982 tour.
- LOAD PPG PROGRAMS OR WAVES reads programs saved from a real PPG Wave 2.2 or 2.3 (.syx, .bin, or a .wav recording of its data cassette). They join the list as "Your PPG file".
- Right-click WAVETB for the list of wavetables.
- In the display, click a setting and type a number, use - and +, or drag up and down. The bottom line says what it does.
- A program has two groups, A and B. In keyboard mode 0 only the chosen group plays. In modes 1 to 3 both play on each key, and in 4 to 8 they split the keyboard.
- MOD is the modulation wheel's stored position. It sets how deep the LFO goes; your own wheel adds to it.
- The steps you hear in slow sweeps and vibrato are the original's: its processor renews each voice 26 times a second. CPU on the PROGRAM page makes it smoother.
- EMPHASIS thins out the bass as it goes up, and never quite whistles by itself. That is also how the original was set.
- Envelope attacks above 52 carry on after you let go of the key.

## Your own knobs and pads (MIDI learn)
- Right-click any control and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Buttons and switches can be linked too, and they also take pads.
- One knob can move several controls. A linked knob, wheel or pedal does its new job only.
- The same menu removes a link and lists all of them. Every new Brandung you open knows your links, and a song keeps its own.
