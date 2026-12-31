# GLORP

A warp-bass synth for speed garage and bassline. VST3 and Audio Unit for Mac.

**Install:** open `GLORP-Mac.pkg`. It isn't notarized by Apple, so macOS blocks it the first time: System Settings > Privacy & Security > Open Anyway. Then in Ableton Live, open Settings > Plug-Ins, turn on VST3 System Folders and press Rescan. GLORP is an instrument, so it goes on a MIDI track.

- **Step lanes:** Wave A, Wave B, Warp and Pitch each loop on their own length. Tap under a step for snap, slide, boing or stutter.
- **Drawbars:** four organ settings that the wave lanes step between.
- **Feed it!** turns any sound (first 20 seconds) into 16 waves. You can also drop a file on the window.
- Lanes, drawbars and eaten sounds are saved inside your Live set. Pitch bend covers an octave each way.

Every push builds, installs and tests the installer: see the Actions tab. On a Mac you can also double-click `build-on-mac.command`.

Built with [JUCE](https://juce.com), which has its own licence terms (AGPLv3 or a JUCE licence). Fonts: Chango and Fredoka, under the SIL Open Font License in `assets`.
