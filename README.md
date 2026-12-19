# Goom

A circuit-level emulation of the 1975 Moog Polymoog (model 203A) as a VST3 / AU / standalone
instrument, built with JUCE.

## What is modelled
- **Divide-down tone generation**: two ranks (sawtooth, rectangular) clocked from PLL-locked 2 MHz
  oscillators through top-octave-synth divisors and binary dividers, so every octave of a note is
  phase-locked like the original.
- **71 per-key articulators**: band-limited ramp and pulse, pulse width 5-50 % with PWM per zone,
  per-key loudness contour with keyboard dynamics, sustain pedal / Final Decay behaviour.
- **Eight Mode filter boards**: exact transfer functions solved from the service-manual schematics
  (`tools/mode_filters_mna.py` -> `src/dsp/ModeFilterCoefs.h`).
- **Resonators**: three state-variable filters (60-300 Hz, 300-1500 Hz, 1.5-7.5 kHz), LP/BP/HP.
- **VCF**: nonlinear transistor-ladder model with contour, LFO, sample & hold, keyboard bus and glide,
  single or multiple triggering.
- Separate Direct / Mode / Resonator / VCF gains, octave balance, Lower (bottom 2 octaves) and Upper
  (top 4 octaves) zones, Voices 1-9 with per-section VAR/PRE switching.

## Playing it
- Voices 1-8 are the factory Modes. A section's sliders only act when its **VAR** button is lit
  (or on Voice 9, where everything is variable) - as on the original.
- MIDI: velocity = keyboard dynamics, pitch bend = ribbon, CC64 = sustain pedal,
  CC1 = MOD AMT pedal (adds FM depth), CC11 = swell pedal.
- Keyboard range E1-D7 (MIDI 28-98); notes outside are folded into range by octaves.

## Polymoog Keyboard (280a) presets
Voice choices K1-K14 are the 14 presets of the 1978 Polymoog Keyboard: Vox Humana, String 1,
String 2, Electric Piano, Piano, Honky Tonk, Clav, Harpsi, Brass, Chorus Brass, Pipe Organ,
Rock Organ, Vibes, Funk. The names are documented; the voicings are reconstructed from the 203A
Mode boards plus rank detune and contour settings, since no 280a service data is published.

## Patch & Mods page
An ARP 2600-style patch bay. Every input is *normalled* to the connection the Polymoog hard-wires,
so with no cables Goom sounds exactly like page 1. Drag from an output to an input to patch it;
drag a plugged cable away or double-click an input to unplug. Outputs feed any number of inputs.
Cables are saved with the session. Extras: a ring modulator (also on the RING gain slider), a sample
& hold with clock input, an envelope follower, and attenuverters on every CV input.

Hardware mods, each modelled on things people did to 1970s gear:
- **SELF OSC**: emphasis trimmer removed so the ladder self-oscillates.
- **DRIVE**: VCF input gain hot-wired into ladder saturation.
- **FEEDBK**: output looped back to the VCF input, the Minimoog headphone-jack trick.
- **DIV ROT**: failing divider chips: dropped divisions, octave errors, crackle.
- **CLOCK**: loosened master-clock PLL: drift and flutter.
- **SAG**: starved supply: pitch droop, compression, 120 Hz hum.
- **RAIL**: Mode-board op-amps driven into their rails.
- **BLEED**: leaky key VCAs, so every key whispers all the time.

## Building
```
cmake -B build -DCMAKE_BUILD_TYPE=Release      # fetches JUCE 8.0.10
cmake --build build --config Release --target PolyEmu_VST3
```
`render_test` renders every Mode and output section to WAV without JUCE.
See INSTALL.md for putting the plugin into Ableton Live.

"Moog" and "Polymoog" are trademarks of their owners; this is an unofficial fan project, not affiliated with or endorsed by them.
