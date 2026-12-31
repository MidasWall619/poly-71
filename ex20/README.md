# Zwanziger

A plugin model of the Wersi EX20 / MK1 (1986). JUCE 8, VST3, AU and standalone. `src/dsp` has no dependencies.

No Wersi code, wave or factory sound is in this folder. The engine was written from the service manual and from the observed
behaviour of the machine. All sounds are our own.

## Exact, compared with the original program running in an emulator
- Voice chip: 64-point waves, note-locked 8-bit converter, timer periods and dither, interpolation, wave skipping, formant waves.
  1787 of 1804 test notes match sample for sample; the others differ by a few samples of phase.
- Loudness and pitch programs (the 6-byte modules), ticking every 5.12 ms. 171 of 176 loudness runs are identical.
- Filter envelopes, tracking (42 steps an octave), control voltages refreshed every 6 ms, and the ensemble's modulation.
- Touch curves, layer rules, keyboard zones, detuning and pitch bend arithmetic.

## From the drawings (Fig. 29 voice card, Fig. 31b audio board AF 21)
- Envelope smoothing with its diodes, converter filtering, the "bright" switch, bus resistors.
- Filter routing, distortion clipper, noise path, compressor and expander, three 512-stage delay lines with their 4046 clocks,
  all filters around them, feedback, the out-of-phase dry line, output summing.

## Inferred
- Inside of the SSM 2045 filter: no data sheet was found. Two resonant sections follow from the four capacitor values, oscillation from
  6 V on the Q line from the test-point table. Where the resonance is fed back, the 20 Hz end of the range and the input clipping are choices.
- Signal levels in volts between the stages, set from the test-point table. Loss of the delay lines.
- Which voice is taken when all twenty are busy: longest released first, then oldest. The original's order is close to this, not identical.
- Three noise envelopes, which are ours.

## Not modelled
- The reverb board, the hiss of the delay lines, eight-part multitimbral use, sequencer and accompaniment functions, relative waves.

## Tests
`checks` measures the engine, `hosttest` drives the plugin like a host, `render <folder> [demo]` writes recordings.
