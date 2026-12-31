# Kachkanar

A drum synthesizer plugin (VST3, AU, standalone) modelled on the Formanta "Rokton" from its factory schematics, named after the town where it was built.

    cmake -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build --config Release

`checks` compares the model with the drawings, `hosttest` drives the plugin like a host, `render <folder>` writes WAV files.

## Taken from the drawings
- Five identical drum channels: peak detector, sample and hold for the velocity, the 10 uF envelope, the multiplier, the sine-shaped
  triangle oscillator (free running, 183.8 Hz per volt), RANGE cancelling at the centre, the capacitor-less op-amp noise filter,
  BALANCE, the ACCENT noise burst while the 4.9 ms gate is open, and the diode that cuts the last of the tail.
- Noise 1: 18-stage shift register plus its half and quarter rate outputs. Metal: ten square waves for the cymbal and hi-hat.
- Cymbal and hi-hat envelopes, band-pass and high-pass filters, and their places in the stereo mix.
- The sixteen rhythms, copied from the factory notation sheet, and the panel layout, from figure 3 of the manual.

## Inferred
- The ten metal pitches (717.5 Hz and the nine semitones above) are measured on a recording of an instrument.
- The fixed factory sounds are set by trimmers inside the box that the documents don't list. They are fitted to recordings by pitch and decay.
- Resonance of the noise filter, oscillator level, clock trim of the noise, pot tapers (linear), and how MIDI velocity maps to pad voltage.
- Starting levels. The circuit's metal sounds are much quieter than its drums, so their volume knobs start near the top.
- The stereo places of the five drums use resistor values from the sister model, the UDS.

## Not modelled
- The pads, the RITM-GUITAR controller, mains hum, component tolerances and drift.

## Added
- The sequencer, MIDI import and export, knob sets, separate outputs, host sync, English labels.

Fonts: Russo One and Montserrat, SIL Open Font License (see `fonts/`).
