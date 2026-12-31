# Chorale 330 and Chorale 350

Chorale 330 is the synth (an instrument). Chorale 350 is the rack (an audio effect).

## Install on a Mac
1. Unzip the download and open `Chorale-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the two `.vst3` folders into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Play the synth with your voice (Live 10.1 or later)
1. Put Chorale 330 on a MIDI track. It sings as soon as you play, with no voice connected.
2. Put your voice on an audio track. Turn that track's Monitor to In if you are using a live microphone.
3. On the Chorale 330 device in Live, open the Sidechain section and choose the voice track under "Audio From".
   It arrives at IN 1, which the VOICE row already listens to.
4. Hold a chord and talk. Mute the voice track's own output (set its "Audio To" to "Sends Only") if you only want the vocoder.
5. For a second outside sound, set another track's "Audio To" to the synth's track and pick the plugin's second input there.
   It arrives at IN 2.

## Use the rack on a voice
1. Put Chorale 350 on the voice track. It plays its built-in chord straight away.
2. To speak through one of your own synth tracks, choose that track under Sidechain > "Audio From" and turn TONE down
   in the SOUND row.
3. To swap roles, pick the preset "Swapped: track is the sound".

## Controls that are easy to miss
- ROUTING has two rows. VOICE sets which sources do the talking and SOUND sets which sources are shaped. Mix as many as you like.
- HOLD freezes the current vowel. On the synth, a sustain pedal does the same, as the original's pedal jack did.
- On the synth, the mod wheel adds vibrato. Double-click any control to return it to its default.
- The keyboard splits into Lower and Upper at middle C.
