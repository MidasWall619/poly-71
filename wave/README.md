# Brandung

A plugin model of the PPG Wave 2.2 (1982). JUCE 8, VST3, AU and standalone. `src/dsp` has no dependencies.
This is an unofficial fan project, not made or endorsed by PPG, Waldorf or anyone who holds rights in those names.

No PPG program code, wave or factory sound is in this folder. The 32 wavetables and 139 programs are our own.

## From the drawings (service manual) and the owner's manual
- Pitch: a 20-bit counter with a 15-bit step ("Frequenzerzeugung"). The top 7 bits read one of 128 samples of 8 bits, without interpolation. Pitch moves in
  steps of 0.175 Hz and stops at 5744 Hz.
- Waves: half a cycle stored, the rest mirrored. A 7-bit wave number ("PWN") reaches the chosen table and the upper waves above it. Changes are steps, not fades.
- Voice board OF4: 82k into 220 ohms ahead of the SSM 2044, emphasis through the chip's 0.7 V threshold and trimmed to stop just before oscillation, CEM 3360 by its
  exponential input (0.3 dB a step), 1 uF into 22k after the filter.
- C.V. processors: three 8-bit converters, and 2.2k + 330k + 100k into 33 nF with analog switches, which gives lags of 73 us, 3.4, 11 or 14.3 ms.
- How coarsely each knob is read, keyboard modes and their voices, and what every two-letter code does.

## From published measurements on an original Wave 2.3 in 2.2 mode (Till Kopper)
- 25 MHz / 8 / 17 = 183.8 kHz for each oscillator. The two share one converter and hold it for 8 and 9 ticks, so the second is 1 dB louder.
- New control voltages every 38.4 ms. That is why envelopes and the LFO are grainy. We assume pitch and waves are renewed at the same time.
  The CPU setting on the PROGRAM page offers two faster speeds, which the original does not have.

## Inferred
- Envelope and LFO times. No document gives them, so the curves were fitted to what a real 2.2 factory cassette asks for by name (a xylophone's decay, a
  piano's, a tremolo's speed). Envelope shape (straight lines), modulation depths, detune in cents (3, 6, 12, 24), filter range, and which lag the program picks when.
- Volts of the 2.2's own converters: the drawing we have is the later 12-bit voice board, reported to have the same filter section.
- The four filter stages are taken as equal. Voice stealing order. The panel layout, apart from its colour and division into two halves.
- Velocity: the original derives it from key pressure. Here it comes from MIDI.

## Not modelled
- Sequencer, arpeggio, sample table 31 (piano and saxophone), spread between voices, noise and crosstalk of the boards.

## Programs
- "Brandung" (24) and "Wild" (24) are free inventions.
- "1982 tour" (90) follows the list of factory programs printed in the owner's manual: the same kind of sound, on the wavetable and keyboard mode the list
  names. The settings are ours, made before we had seen the originals, so these are not PPG's programs. The list's ten empty places (80 to 89) are left out,
  and its piano and saxophone sounds use other tables, since table 31 is not modelled.

## Programs from an original
LOAD reads the 100 programs of a Wave 2.2 or 2.3 from a SysEx dump (system V8), a memory image, or a recording of a data cassette, and keeps them in the song.
In keyboard mode 0 groups A and B are two sounds, so they appear as two entries. The arrangement of the bytes was worked out from the manual's list and a real
cassette, and compared with what Hermann Seib's converter expects. Checked with real 2.2 and 2.3 factory cassettes. They will not sound the same as on the
instrument: the wavetables here are ours unless you also load your own chip image, table 31 is missing, and some come out very quiet. The first Wave 2
arranges its programs differently and is refused. None of PPG's programs is in this folder.

## Your own waves
LOAD also takes a recording or wavetable file into table 31. It also reads an image of the wave chips of your own instrument
(table list first, 256 half waves from byte 768). That reader follows a public description and was tested only with made-up data.

## Tests
`checks` measures the engine, `hosttest` drives the plugin like a host, `render <folder> [demo]` writes recordings.
