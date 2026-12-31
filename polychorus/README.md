# Shoal

A circuit model of the Electro-Harmonix Polychorus as an audio effect, written from the factory drawing EC7000
(the reissue with MN3008 and MN3009 delay chips). Not affiliated with Electro-Harmonix.

- `src/dsp`: header-only model, no JUCE. Part values and part numbers are the ones on the drawing.
- `src/plugin`: JUCE wrapper and panel.
- `test/checks.cpp`: measures the model against the drawing's adjustment figure and hand calculations. `test/render.cpp`: offline renders.

Build: `cmake -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build`

From the drawing: input stage, pre- and de-emphasis, NE570 compander, all filters, feedback path, both output mixers,
sweep oscillator, WIDTH / TUNE / SWEEP FILTER network, clock and its 100 us adjustment, which chip each mode uses.
The delay lines are stepped by the modelled clock, so aliasing at long delays and pitch bend come from the mechanism.

Inferred: positions of the gain and mix trimmers (set so wet equals dry), the clock ramp's restart level and reset time, compander
tracking at very low level, delay-chip distortion and treble loss (typical figures), linear tapers.
Not modelled: hiss, clock whine, supply ripple, and the output impedance of the bypass switch.
Added: input and output trims, presets, delay readout, and the "Two pedals" output option.
The first Polychorus (about 1981) used SAD1024 chips and is a different circuit.
