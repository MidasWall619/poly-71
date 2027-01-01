# Burgundjans

Eight historic ring modulators in one circle, to blend and rewire, with the runes and the story of the Burgundians. It is an audio effect.

The name is ours for "the Burgundians" in their own tongue: ᛒᚢᚱᚷᚢᚾᛞᛃᚨᚾᛊ. Say it "boor-goond-yans".
Live lists it in runes, under PolyEmu. Searching there for "Burgundjans" in plain letters will probably not find it. The plugin's file keeps plain letters, `Burgundjans.vst3`, because that is safest for every program that looks for plugins.

## If you had Nibelung
This is the same plugin under its new name. Songs you saved with Nibelung open with Burgundjans, and your MIDI links come along.
- Mac: the installer takes the old Nibelung away by itself.
- Windows: delete the `Nibelung.vst3` folder from `C:\Program Files\Common Files\VST3\` before you rescan. Live knows both by the same number, so keep only one.

## Install on a Mac
1. Unzip the download and open `ᛒᚢᚱᚷᚢᚾᛞᛃᚨᚾᛊ.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `Burgundjans.vst3` folder into `C:\Program Files\Common Files\VST3\`.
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

## Runes
- Every ring carries a rune, the first eight of the old runic row. Rest the mouse on a coin to read its name.
- The iron band round the stone holds an inscription. Click it and type a word or a name in plain letters, then press Return. It is cut in runes, up to 32 of them, and saved with the song.
- Set the LFO's shape to Runes and turn a carrier's MODULATION all the way up: the inscription plays as a tune, one rune for every turn of the LFO. Each place in the runic row is a semitone. A space or a colon holds the last rune a step longer.
- The presets in the group THE BURGUNDIANS tell their story in order. The line next to the preset name says what each one is about.

## Circuit bending: OPEN THE CASE
- Click a coin, then OPEN THE CASE at the bottom. The circuit appears with its parts at their true values. The row of small coins at the bottom of the view switches machines.
- Drag a part up or down to swap it, up to fifty times larger or smaller (Shift for fine steps). Click it to pull it out, click again to short it, and again to put it back.
- Each machine has four test points: S signal, C carrier, K core, O out. Press and hold one to put your finger on it. Drag from one point to another to clip a wire between them, also into another machine or to the gold points (+12 V, -12 V, ground, input, carriers, LFO, hiss).
- The bead in the middle of a wire is its grip: drag it up for a stronger connection. Drag an end to another point to move it, or let go in the open to remove it. Alt-drag starts a second wire from a point that already has one. There are eight wires.
- BATTERY runs every machine. Turn it down and they clip early, sink in pitch, and sputter near the end.
- SURPRISE ME bends the open machine at random. STOCK repairs everything, and a second click brings your bends back.
- Parts, wire grips, the battery, SURPRISE ME, STOCK and the finger can be linked to a controller. A pad linked to the finger presses the point you touched last.
- Bends can howl. As soon as anything is bent, the output is held below full scale, but start with your speakers turned down all the same.
- The presets in the BENT group are the finds from playing a phrase through 8,008 bends and measuring what came out.

## The rest
- RETURN feeds the rings back into the input, after the time set by ECHO. Plug SHIFTER UP or DOWN into RETURN and every echo climbs or falls.
- SHIFTER moves the whole sound up or down by the frequency of CARRIER 2.
- A carrier can follow the big knob, MIDI notes, or the pitch you play. In the last two, RATIO sets the interval.
- To use another track as the carrier, set a carrier's shape to Sidechain and pick that track in Live's sidechain menu for the plugin.
- SPIN lets the LFO swing the stone around the circle. SQUELCH shuts the output while you are silent. MIX has dry and rings both full in the middle.

## Your own knobs and pads (MIDI learn)
- Right-click any control and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Every new Burgundjans you open knows your links, and a song keeps its own. Cables cannot be linked.
- Burgundjans is an audio effect, so Ableton Live does not send it MIDI by itself, neither knobs nor notes. Add an empty MIDI track, set its "MIDI From" to your controller and its
  monitor to "In", set "MIDI To" to the track Burgundjans is on, and choose Burgundjans in the box below that.
