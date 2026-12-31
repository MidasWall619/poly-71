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
- MIDI channel 2 plays the upper keyboard. Every other channel plays the lower one. Each keyboard can be split in two, and each of the
  four parts holds up to four voices. The teal arrow above a keyboard is its split point.
- The keys do not feel how hard you play, because the original's did not. It answers to how long you hold: a tap and a held note can sound
  quite different. "Touch to loudness" on the SETUP page adds ordinary velocity if you want it.
- Type a two-digit number to call up a voice, or press the "?" button for the whole list.
- Click the tabs at the top of the screen to change page. On ENVELOPE you drag the points, on ROUTING you drag one oscillator onto another
  to make it modulate that one, on VOICES you pick sounds, on PARTS you mix them.
- SYNTHESIS knobs work on the oscillator you see on the screen. ALL ENV makes them move every oscillator of the voice together.
- INTRVAL COUPLE: play a chord first, then press it. Every key now plays that chord. Press it again to stop.
- RECORD / PLAYBACK is a four-track recorder for keys, not for audio.
- Click the disk slot to load a voice, hold Shift and click to save one.

## The SERVICE page
Nobody has published the drawings of this machine. The eight settings on this page are the points where a decision had to be made without
them. Leave them alone for the closest match we know, or change them and listen.

## Your own knobs and pads (MIDI learn)
- Right-click any control and choose "Link to a MIDI control", then move a knob or fader on your controller. The control blinks pink while it waits, and keeps a pink dot once it is linked.
- Buttons and switches can be linked too, and they also take pads.
- One knob can move several controls. A linked knob, wheel or pedal does its new job only.
- The same menu removes a link and lists all of them. Every new BrioCon you open knows your links, and a song keeps its own.
