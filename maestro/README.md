# Dirizhor

A synthesizer plugin (VST3, AU, standalone) modelled on the Formanta "Maestro" from its factory schematics. The name is Russian for "conductor".

    cmake -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build --config Release

`checks` compares the model with the drawings, `hosttest` drives the plugin like a host, `render <folder>` writes WAV files.

## Taken from the drawings
- Pitch: one master clock divided for each of four voices, so vibrato and tuning move all of them together. Each voice has a
  10-bit counter and converter that make the saw, plus a square and a narrow pulse.
- The one-transistor amplifier of each voice, its diode and RC envelopes, and the resistors through which the voices load each other.
- The fixed filters of all twenty timbres, and the capacitor-less op-amp filter shared by the brass and the string bass.
- The chorus board: input and output filters, clock, sweep, and the noise reducer. The dry sound passes its input filter too.
- From the manual: panel layout (figure 1), knob ranges, the four highest keys winning, the arpeggiator's modes, and which knobs
  act on which timbres (DECAY does nothing on brass and string bass, the filter acts on nothing else).

## Inferred
- Master clock (chosen so the lowest F just fits the counters), 1024 chorus stages, typical transistor gains, one resistor read as
  220 ohm where the drawing says 220k, and the 50% gate of the arpeggiator.
- Trimmers: the level trimmer is set for the clarinet voltage drawn on the chorus sheet, the filter trimmer by estimate.
- Filter damping and the joystick's bend (3.3 semitones) are fitted to a recording of a museum instrument. Joystick vibrato depth is estimated.
- Envelope times follow the component values, which differ a little from the times sketched on the drawing.
- The noise reducer chip is simplified.

## Not modelled
- Noise, drift, component tolerances, the power supply, and the processor's key scanning delay.

## Added
- MIDI notes beyond the original three octaves, sustain pedal, pitch and mod wheels, other bend ranges, English labels.

Fonts: Russo One and Montserrat, SIL Open Font License (see `fonts/`).
