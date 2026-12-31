# Kagami

A plugin model of the Yamaha SY99 (1991) with an image synth merged into its FM engine. JUCE 8, VST3, AU and standalone. `src/dsp` has no dependencies.
This is an unofficial fan project, not made or endorsed by Yamaha, U&I Software or anyone who holds rights in those names.

No Yamaha program code, wave or factory voice is in this folder. The 267 stand-in waves, 65 voices and 10 pictures are our own.

## From the owner's manuals and the MIDI data format
- Every voice parameter with its range, order and names: 1,700 voice faders plus nine for each of the 61 drum keys.
- Six operators with two inputs each, two accumulators, three feedback paths, noise and AWM as modulators, 45 algorithms, envelopes with loop and hold,
  two filters per element with their own envelopes, dynamic pan, micro tuning, 63 effect types with their parameters.
- The 16 operator waveforms, from their drawings and the harmonics listed beside them.
- Voice modes, notes per mode, and which elements they use.

## Checked against real files
- 14,646 voices from public SY77 and TG77 collections decode, play, and come back unchanged from a round trip through our own dump. About 260 of them make no
  sound. The ones looked into are DX7 conversions that were already damaged in the file. These collections are not in this folder.

## Inferred
- Envelope and LFO speeds, filter frequencies, velocity curves and modulation depths: no document gives them in seconds, hertz or decibels.
  They follow the known behaviour of Yamaha's FM instruments and have not been measured against an SY99.
- The 64 preset pan curves, and the few micro tunings the manual names but does not list.
- Effects: names, parameters and ranges are the manual's. What is inside each one is ours.
- The SY99's extra message ("0040VC") was worked out from one example file. Exported voices leave the effects off and the pan centred.
- The panel: colours and fader pages are our own design. The instrument has one data entry slider and a display.

## Not modelled
- Multi mode, the sequencer, MIDI data recorder, and the SY99's own sample disk files (use WAV, or the wave card and TX16W readers).
- Spread between units, converter noise.

## The image engine
Not part of the original. The way of thinking (height is pitch, brightness is level, left to right is time) comes from the image synths of the 1990s, above
all MetaSynth. Code, brushes, filters and artwork are our own. A picture is kept as 512 x 256 points. For each held note a playhead reads a column, or a point on a
path, and that drives the levels of the six operators, their waveform, a bank of up to 64 partials, and what red, green and blue are pointed at.

## The Blend Room
Not part of the original either. A joystick in the way of the vector synths of the time (Sequential, Korg) steers between four sounds. Layered, each corner has its own
engine and each note its own place on the move. Melted, one engine plays the weighted mean of all values; wiring and waves come from the heaviest sound, and
all notes follow the newest one's move. Voices grown from pictures are brought to one loudness by their carriers.

## Credits
- Derek Cook's notes on Yamaha synth file formats (SY77 disks, wave cards): facts only, no code.
- Sysex77 by nseaSeb (MIT): offsets of the bulk dump and the routing of the 45 algorithms.
- Montserrat (SIL Open Font License).

## Tests
`hosttest demos <folder>` writes the joystick demos. `checks` measures the engine, `hosttest [folder] [picture]` drives the plugin like a host and takes pictures of the panel, `render <folder> [picture.ppm]` writes the demos.
