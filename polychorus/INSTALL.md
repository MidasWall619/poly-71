# Shoal

An analog flanger, chorus and slapback echo, modelled on the Electro-Harmonix Polychorus circuit. It is an audio effect.

## Install on a Mac
1. Unzip the download and open `Shoal-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `Shoal.vst3` folder into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Controls
- MODE: Double Track is one echo. Chorus sweeps the long delay. Flange sweeps the short delay. Filter Matrix holds the short delay
  still so you can tune the comb by hand with TUNE.
- WIDTH crossfades from TUNE to the full sweep. Small amounts give chorus, and large amounts bend the pitch wildly. At maximum, TUNE does nothing.
- FEEDBACK can howl at the very top, as the pedal does.
- SWEEP FILTER rounds off the sweep. Turn it off for very slow flanging.
- OUTPUTS: "Main left, Stereo right" gives the pedal's two jacks and sums the track to mono first, like the pedal.
  "Two pedals" keeps a stereo track stereo.
- INPUT TRIM sets how hard the track drives the pedal. If the OVERLOAD lamp stays on, turn it down.
