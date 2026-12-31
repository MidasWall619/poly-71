# Quad-Phase

A circuit model of the Musitronics Mu-Tron Bi-Phase as an audio effect, and a doubled version of it with four phasors and four
sweep generators. Written from the factory drawings 77204 and 77206 and the owner's manual. Not affiliated with Mu-Tron.

- `src/dsp`: header-only model, no JUCE. Part values and part numbers are the ones on the drawings.
- `src/plugin`: JUCE wrapper and panel.
- `test/checks.cpp`: compares the model with the circuit solved on paper and with the manual's figures. `test/host.cpp`: presets, routing,
  saved state, panel pictures. `test/render.cpp`: offline renders.

Build: `cmake -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build`

From the drawings: input stage, feedback mixer, six phase stages with their 220k shunts, all coupling capacitors, feedback pot and its
loading, wet/dry mixing node, both sweep generators and their comparators, both square-wave smoothing networks, depth pots, sweep
reverser, lamp driver with the diode that turns the triangle into the "sine", and op-amp clipping. The feedback loop is solved without a delay.

Inferred, because no document found gives it:
- the photocells and their lamps (typical CdS figures: 25k at 1 mA, slope 0.9, 4 ms to brighten, tens of ms to darken);
- the positions of the internal trimmers (bias: the lamp just stays alight at the dark end; notch depth: deepest);
- the taper of the RATE knobs, and the voltage range of the foot pedal (its drawing was not available);
- the drawing swaps the A and B labels between its two boards; the owner's manual decides which switch does what.

The drawing gives -1.7 dB at 20 kHz when bypassed (C15); the manual promises 1 dB.
Not modelled: hiss, supply ripple, switch clicks, and OUTPUT A as a separate jack while B follows A.

New in the Quad-Phase, not on any original: phasors C and D, generators 3 and 4 (copies of generator 2), the 90 and 270 degree sweeps, and
the stereo spread of up to four outputs. Added to both: trims, presets, and SPREAD (how unevenly the parts match).
