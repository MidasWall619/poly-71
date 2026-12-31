# Deodar

VST3, AU and standalone synthesizer, modelled on the circuits of the EMS VCS 3 (1969). Named after Deodar Road in Putney, EMS's early address. Not made or endorsed by EMS.

`INSTALL.md` says how to install and play it.

## Build
```
cmake -B build -DCMAKE_BUILD_TYPE=Release          # -DJUCE_DIR=... for a local JUCE 8.0.10
cmake --build build --target Deodar_VST3 checks hosttest
```
- `test/checks.cpp`: the engine against the factory alignment manual and the simulations
- `test/host.cpp`: the plugin driven by a pretend host and a pretend mouse, and pictures of the panel
- `test/render.cpp`, `test/demos.cpp`: presets and demo recordings
- `tools/spice`: ngspice circuits the transfer curves and constants come from

## Taken from the EMS drawings and simulated
- Oscillator 1: ramp core, folded and bent to a sine by diodes, with SHAPE. Oscillators 2 and 3: ramp core, level shifter, fold and square, with SHAPE. Discharge time is part of it, so they run flat high up.
- The diode ladder filter with its differential amplifier and the FET in the feedback path. It oscillates above RESPONSE 5.
- The 16 x 16 matrix as one resistor network: level pots, pins and module inputs load each other and leak into each other.
- Trapezoid generator with attack, on, decay, off and its self-repeating mode; envelope shaper FET; ring modulator; reverberation amplifiers and mix; noise colour; output filters, output FETs and amplifiers; input amplifiers, which invert.
- Voltage control works downwards: a positive voltage lowers pitch and filter. A negative voltage makes the reverberation wetter. The specification sheet says "+2 V for 100 %" for the latter, but the drawing and the alignment text say the opposite; this follows the drawing.

## Set by the alignment manual or by us, not read from the drawing
- Timer capacitor of the trapezoid: 6.4 uF effective where the drawing says 2.5 uF, to meet the times and thresholds in the alignment manual. The decay trimmer likewise.
- Transistor, diode and FET parameters are typical ones, not measured from an instrument. Trimmers stand where the alignment manual puts the results.
- Pot tapers, how much of its pot each frequency dial covers, spring line (delays, damping, 2 s), size of the drift.
- Pin values and colours, meter sensitivity.
- The DK keyboard is simplified: a pitch voltage, a held touch voltage, an oscillator with level and dynamics, a contact.
- Panel: the upper half follows a 1:1 drawing of the original front. Colours of panel, caps and wood are a guess, because no photograph could be used. Matrix, joystick, output knobs, sockets and keyboard are arranged for a screen.

## Added
Cables between the sockets, TUNE, UNDO, presets, side-chain input, stereo mix with VOLUME, DRIFT and PIN SPREAD. Above 0.9 of full scale the plugin's output is bent softly to protect ears; below that it is untouched, so turn VOLUME down to hear the output amplifiers clip by themselves.

## Not modelled
Loudspeakers and spring microphonics, headphone amplifier, oscilloscope output, microphone inputs, power supply hum, the sequencer.
