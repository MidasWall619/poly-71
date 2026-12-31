# Quad-Phase

A phaser modelled on the Mu-Tron Bi-Phase circuit, with a second mode that has four phasors. It is an audio effect.

## Install on a Mac
1. Unzip the download and open `Quad-Phase-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `Quad-Phase.vst3` folder into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Controls
- BI-PHASE / QUAD-PHASE switches between the original two phasors and four.
- INPUT: IN A is the track. OUT means the phasor follows the one before it. IN B splits a stereo track: left goes to IN A, right to IN B.
  Without IN B, a stereo track is summed to mono first, like the original. The preset "True stereo pair" keeps a track stereo.
- Phasors that nothing follows are the outputs. They spread from left to right, and the amber text shows where each one goes.
- SWEEP picks the generator that moves a phasor. SWEEP SYNC shifts it: 180 is the original REV switch.
- FEEDBACK adds singing peaks. DEPTH is smoothest near 8 at slow speeds.
- PEDAL stands in for the foot pedal and works wherever a switch says PED. Automate it.
- SPREAD sets how unevenly matched the photocells are. 0 is a perfect unit.
- If loud, resonant settings distort, turn INPUT down.
