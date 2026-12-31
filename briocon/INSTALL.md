# BrioCon

A digital synthesizer modelled on the Con Brio ADS 200 (Pasadena, 1980). It is an instrument. It is not made or endorsed by Con Brio.

## Install on a Mac
1. Unzip the download and open `BrioCon-Installer.pkg`.
2. The installer is not signed with an Apple developer account, so macOS may refuse to open it. If it does, open
   System Settings > Privacy & Security, scroll down, and click "Open Anyway".
3. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Install on Windows
1. Unzip the download and copy the `BrioCon.vst3` folder into `C:\Program Files\Common Files\VST3\`.
2. In Ableton Live, open Settings > Plug-Ins, turn on "Use VST3 Plug-In System Folders", and click Rescan.

## Playing it
- The panel is the black ADS 200R. Buttons that have no caption there have none here; hold the mouse over one to read what we gave it to do.
- MIDI channel 2 plays the upper keyboard. Every other channel plays the lower one. Each keyboard can be split in two, and each of the
  four parts holds up to four voices. The small white tick above a keyboard is its split point; drag it, or press KEYBD SPLIT and a key.
- The keys do not feel how hard you play, because the original's did not. It answers to how long you hold: a tap and a held note can sound
  quite different.
- Pick a voice the way the original does it: type its number, press an arrow, press VOICE. Up is the upper keyboard, down the lower one, and
  left or right takes only that half. So 7, up, VOICE puts CELLO on the upper keyboard. Another one on the same keys stacks on top. Without
  an arrow, the voice replaces everything and plays on all keys; that shortcut is ours.
- 3 and PLAY (in ENSEMBLE) loads ensemble 3. CLEAR KEYBDS empties both keyboards. A number, an arrow and DELETE VOICE takes one voice off.
- "?" and then VOICE, PLAY or NEW TUNING lists what there is. The arrows turn the page.
- The lights show which buttons make sense next. RESET lets them play by themselves until you press one.
- The 1812 Overture is on board: 1, then PLAY under RECORD / PLAYBACK, then PLAY again. The screen lists the sections of the orchestra. Click one
  to turn it on or off, hold Shift and click to hear it alone, or press TRACK to go through them one by one. The arrows jump: left and right by ten seconds, up and down
  between the main sections. You can also click the line at the bottom. The TEMPO knobs change the speed.
  0 and PLAY brings your own four tracks back.
- SET (in ENSEMBLE) switches between working on all keys at once and on one part.
- SYN MODE shows the envelopes. Drag the points, or drag the letters D and S. Double-click makes a point and takes one out. The top line shows
  the oscillators: an arrow stands behind each one that modulates. Shift and SYN MODE shows them as a drawing you can rewire.
- SYNTHESIS knobs work on the oscillator you see. ALL ENV makes them move every oscillator of the voice together.
- INTRVAL COUPLE: play a chord first, then press it. Every key now plays that chord. Press it again to stop.
- RECORD / PLAYBACK is a four-track recorder for keys, not for audio. EDIT shows the track as a score.
- MUSIC PROGRAMMER writes without playing: BEATS and TICKS set the step, ENTER writes the keys you touched last, PRINT makes a MIDI file.
- The brown button beside "?" opens volume, tuning and playing settings, and then the service page.
- Click the disk drive to load, hold Shift and click to save. Your files are in Documents/BrioCon.

## The SERVICE page
Nobody has published the drawings of this machine. The eight settings on this page are the points where a decision had to be made without
them. Leave them alone for the closest match we know, or change them and listen.

## Your own knobs and pads (MIDI learn)
- Right-click any control and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Buttons and switches can be linked too, and they also take pads.
- One knob can move several controls. A linked knob, wheel or pedal does its new job only.
- The same menu removes a link and lists all of them. Every new BrioCon you open knows your links, and a song keeps its own.
