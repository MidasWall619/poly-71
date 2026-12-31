# Chorale 330 / Chorale 350

Circuit models of the Roland VP-330 (instrument) and SVC-350 (effect), written from the service-note schematics.
Not affiliated with Roland.

- `src/dsp`: header-only models, no JUCE. Component values are the ones printed on the schematics.
- `src/plugin`: JUCE wrapper; `VOC_RACK` selects which plugin is built.
- `test/checks.cpp`: measures the models against the test-point values in the service notes. `test/render.cpp`: offline renders.

Build: `cmake -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build`

From the schematics: tone generator, human voice and string circuits, both filter banks, compressors, PWM multipliers,
consonant path, ensembles, slider law. Added: the organ section, routing, formant shift, vocoder level, and, on the synth,
the eleven sliders. Inferred: which delay taps feed which channel of the rack's ensemble, pitch-shift range, the guitar
harmonics transistor. Not modelled: delay-line noise and clock whine, and the output limiter fitted from serial 981500.
