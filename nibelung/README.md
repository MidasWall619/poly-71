# Nibelung: where each ring comes from

| Ring | Source | How close |
|---|---|---|
| TELEPHONE, 1934 | F. A. Cowan, US patent 2,025,158 (filed 1934, granted 1935), figure 2: carrier between the middles of the two windings. The key battery is from figure 1. | Full circuit, solved at every sample. The patent gives no values: 600 ohm lines, 30 ohm windings, transformer corners and the copper oxide curve are ours. |
| BODE, 1961 | H. Bode, "A New Tool for the Exploration of Unknown Electronic Music Instrument Performances" (1961), figure 1a; "History of Electronic Sound Modification" (1984), figure 8 on germanium diodes as multipliers. | Full circuit, solved at every sample. The drawing has no values: levels, pots and transformers are ours, chosen so that germanium multiplies, as Bode describes. |
| VCS 3, 1969 | EMS drawing CCT 6, from the Synthi AKS service manual. | Formula taken from our VCS 3 plugin Deodar, fitted there to a simulation of the whole circuit. |
| ARP 4014, 1970 | ARP 4014 drawing (J. Verghese, 1997) and its ARP 2600 application, till.com. | Formula from the drawing and its values. Input level and gain trimmer are ours. |
| MAESTRO, 1971 | Oberheim Electronics, "Schematic RM-1A Ring Modulator", 31 August 1971. | Formula from the drawing and its values, squelch included. The JFET's pinch-off is typical, not given. |
| ANALYZER, 1973 | Hand drawing of the early Electro-Harmonix Frequency Analyzer with 741, AD533, NE4558 and ICL8038. The year is a dealer's date for an early unit. | Formula from the drawing and its values, filter included. |
| SERGE, 1970s | Redrawing by M. Urekar (2001) with a note on the original parts. The exact year is not known to us. | Formula from the drawing and its values. |
| MOOGER, 1998 | Owner's manual of the Moog MF-102. No drawing is public. | Modelled on the described behaviour only. |

The shifter's phase network uses the values of the dome filter in the Moog service manual for the Bode frequency shifter (figure 39), trimmers set for the smallest error (0.41 degrees). Its multipliers are ideal.

Carrier shapes: Moog is a triangle rounded by a transistor pair (the manual says "sine-like"), Maestro is a Wien bridge held back by zeners, Analyzer is the ICL8038's bent triangle. The LFO depth of three octaves is from the MF-102 manual.

Ours, not historical: the blend, the patch bay, spin, return, echo, pitch following, other diode materials, flipping and pulling diodes, everything in the open case. Silicon and LED diodes in BODE are driven harder, because they would stay shut at germanium's level.

## The open case
Parts marked with a designator (C42, R108, R30 ...) and their values are from the drawings above. Parts of TELEPHONE and BODE have our values, and the six of MOOGER are our own, since no drawing is public. Some stand for more than one part on the drawing: C18 also C19, C20 also C21, R117 also R118, FILTER CAPS all three, CORES both transformers.

A bend changes the numbers the circuit's formulas are made of (dividers, gains, corner frequencies), or the equations themselves for the two diode rings. A wire or a finger works at four points per machine: the voltage there, the resistance behind it, and the resistance of the wire give the current that flows. Left out: a wire loads the point it sits on, but does not change currents deeper inside the transistors or chips. Resistances behind the points are estimates where the drawing does not give them. A wire passes up to 10 kHz and is one inner sample late. The battery is ours: the originals ran from the mains or a 9 V or 18 V supply, and lower supplies are modelled as lower clipping levels and smaller currents.

`test/probe.cpp` plays a phrase through thousands of bends and writes level, howling, flutter, sub, noise and distance from stock to a table. The BENT presets were picked from it by those numbers and by their spectrograms, not by ear.

Names of machines and makers only say what each circuit was studied from. None of these companies is involved.

## Build
`cmake -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build --config Release`. `probe` is built by hand: `g++ -std=c++17 -O3 -Isrc test/probe.cpp -lpthread`. Tests: `checks` (circuits and engine, no JUCE), `hosttest` (plugin and panel). `render in.wav out.wav "preset name"` plays a file through a preset. The inside runs at four times the host's rate at 44.1 and 48 kHz. Latency is 48 samples.
