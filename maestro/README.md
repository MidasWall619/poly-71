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

## Mods (off by default; `checks` and `hosttest` confirm that the stock sound is then unchanged to the last bit)
- Filter for all: any timbre, after its own fixed filter, through the shared filter, with a control for how far the envelope opens it.
- Screaming filter: damping taken away until it oscillates, through a limiter. The feedback follows the envelope, so it stops between notes.
- Loose clocks: a separate, slowly drifting master clock per voice, up to about 60 cents either way.
- Crushed converter: 8 to 1 bits left. The bits are counted from each note's own highest step, because literally dropping the lowest
  bits would silence high notes. The narrow pulse is cut from the same ramp, so it widens; the square wave never passes the converter.
- Sub octave: one more divide-by-two per voice, mixed in before the voice's amplifier, so the timbre's filter shapes it too.
- Chorus clock bend: the 555 up to 16 times slower, with the filters left as they are. It switches the chorus on by itself.
- Dying power supply: load from the sounding voices lowers the envelopes, the master clock and the output limit, with 100 Hz ripple.
- Output overdrive: gain into a slightly lopsided limiter, before the volume knob.
- The amounts of drift, sag, ripple and drive are chosen by ear and arithmetic, not measured.

## Added
- MIDI notes beyond the original three octaves, sustain pedal, pitch and mod wheels, other bend ranges, English labels.

Fonts: Russo One and Montserrat, SIL Open Font License (see `fonts/`).
