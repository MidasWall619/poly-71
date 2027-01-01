# Nibelung

Eight historic ring modulators in one circle, to blend and rewire. It is an audio effect.

## Install on a Mac
1. Unzip the download and open `Nibelung-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `Nibelung.vst3` folder into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## First five minutes
- Put it on a guitar, an electric piano or a voice, and drag the gold stone in the middle. Near a coin you hear that ring alone, in the centre all eight.
- Turn CARRIER 1's FREQUENCY. Below about 20 Hz the rings pulse, above it they make new tones.
- Click a coin to open its circuit at the bottom. The trimmers are the ones on the original drawings. On TELEPHONE and BODE you can click each diode to flip it or pull it out.

## Cables
- Gold sockets are outputs, steel sockets are inputs. Drag from one to the other. Drag a plug away to pull it out. Right-click an input for a list.
- With no cable, every ring takes the INPUT as its signal and CARRIER 1 as its carrier. A cable replaces that.
- Try one ring's OUT into the next ring's S (rings in series), or INPUT into a ring's C (the sound multiplied with itself, an octave up).
- HEAR lets you listen to any single output. PULL CABLES takes them all out, and a second click puts them back.

## The rest
- RETURN feeds the rings back into the input, after the time set by ECHO. Plug SHIFTER UP or DOWN into RETURN and every echo climbs or falls.
- SHIFTER moves the whole sound up or down by the frequency of CARRIER 2.
- A carrier can follow the big knob, MIDI notes, or the pitch you play. In the last two, RATIO sets the interval.
- To use another track as the carrier, set a carrier's shape to Sidechain and pick that track in Live's sidechain menu for the plugin.
- SPIN lets the LFO swing the stone around the circle. SQUELCH shuts the output while you are silent. MIX has dry and rings both full in the middle.

## Your own knobs and pads (MIDI learn)
- Right-click any control and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Every new Nibelung you open knows your links, and a song keeps its own. Cables cannot be linked.
- Nibelung is an audio effect, so Ableton Live does not send it MIDI by itself, neither knobs nor notes. Add an empty MIDI track, set its "MIDI From" to your controller and its
  monitor to "In", set "MIDI To" to the track Nibelung is on, and choose Nibelung in the box below that.
