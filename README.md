# omni-moog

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

## Building
```
cmake -B build -DCMAKE_BUILD_TYPE=Release      # fetches JUCE 8.0.10
cmake --build build --config Release --target PolyEmu_VST3
```
`render_test` renders every Mode and output section to WAV without JUCE.
See INSTALL.md for putting the plugin into Ableton Live.

"Moog" and "Polymoog" are trademarks of their owners; this is an unofficial fan project, not affiliated with or endorsed by them.
