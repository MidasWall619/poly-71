# BrioCon

A plugin model of the Con Brio ADS 200 (1980), a digital synthesizer of which only a handful were built. JUCE 8, VST3, AU and standalone.
`src/dsp` has no dependencies.

No Con Brio code, voice or recording is in this folder. No schematic is public, so this is a model of the documented arithmetic, not of the
circuit boards. All sounds are our own. Some carry names that can be read in the catalog or on the screen in videos; what the original voices
of those names contained is not known, except where noted in `Presets.h`.

## From the maker's ADS 100 specification sheet and the 1980 ADS 200 brochure
- 64 to 256 oscillators, two 16-point envelopes each (loudness and pitch), 16-bit waveforms, 24-bit loudness and 32-bit pitch arithmetic,
  the fastest and slowest envelope slopes, 15 kHz bandwidth, two 16-bit converters.
- Six waveforms; adding, phase modulation, frequency modulation, nested in any order.
- Two keyboards with splits, four voices a part, ensembles, four-track recorder, arpeggiator, key hold, solo, roll, interval couple.
- A built-in piece (folder `demo/`): up to 16 parts with voices of their own, played from the same 256 oscillators. Only these parts answer to
  velocity and swells; the machine itself had neither.
- No velocity: the machine answers to how long a key is held (dB Magazine, April 1981). No tone filter: no source mentions one.
- An iron output transformer (Brian Kehew).

## Measured on recordings of an ADS 200R
- Sample rate 34.76 kHz, within about 10 Hz. Notes above half the sample rate fold back, and the fold gives the rate away. The sheet for the
  older ADS 100 says 35.2 kHz, which does not fit the recordings.
- The oscillators are not band limited: that folding is loud and clear. BrioCon does the same.
- Screen and button colours, and part of the screen's wording, from stills of the same videos.
- From stills of the instructional videos: the order of the buttons for voices, stacking, ensembles and lists, which buttons light up in each
  of these states, the layout of the main page, the light show before the system is loaded, and 61 keys on a keyboard.

The recordings were made with a camera in a room, so the output filter, the transformer, the noise floor and envelope shapes could not be
measured. They were used for comparison and are not in this repository.

## Inferred (`src/dsp/Guesses.h`, and as switches on the SERVICE page)
- Size of the waveform table and how it is read, how far full modulation reaches, pitch step, how noise is made, steepness of the output
  filter, amount of transformer colour, width of the pulse wave, level of one oscillator at the converter.
- The bar on the main page: taken for the oscillators in use. On the original RECORD/PLAYBACK PLAY loads a numbered file; here 0 is your own four tracks and 1 the piece that comes with BrioCon.
- What several buttons did exactly. Where no text or video explains one, its job here follows from its name.
- The uncaptioned buttons, the settings and service pages and the drawing of the oscillators are ours. The page with the voices of the four
  parts, the envelope page, the voice list and the score follow the brochure and the videos.

## The panel
Measured on straight-on photographs of the ADS 200R shown at the Vintage Computer Festival: positions, captions, colours, knobs, monitor, disk
drive, both keyboards with their joystick and lever. The name in outline letters is drawn after the original's lettering. Seen from the front
the keyboards are drawn as wide as the console, which on the machine is narrower. Lettering: Jost and Barlow Condensed (SIL Open Font License).

## Not modelled
- The original disk format, its printed score display, the ADS 100's video features, hiss and hum.

## Tests
`checks` measures the engine, `hosttest <folder>` drives the plugin like a host and draws the panel, `render <folder>` writes demonstrations.
