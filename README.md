# Staircase

Pitch correction with an **Age** dial, from today's smooth tuning back to hard, glassy late-'90s steps. VST3 for Windows and Mac, plus AU for Mac.

## Install

**Mac** (10.13 or later, Apple silicon and Intel): open `Staircase-Mac.pkg`. It isn't notarized by Apple, so macOS blocks it the first time. Go to System Settings > Privacy & Security, scroll down and choose Open Anyway.

**Windows** (10 or 11, 64-bit): run `Staircase-Windows.exe`. If SmartScreen appears, choose More info > Run anyway.

**Ableton Live** (10.1 or later for VST3): Settings > Plug-Ins, turn on VST3 System Folders (and Audio Units on a Mac), then Rescan.

## Use

Put it first on a dry, single-voice track, then set the key and scale. It starts on "Every semitone".

- **Age**: which era of machine. **Robot**: how hard it pulls to the note.
- **Vocode**: irons out human wobble and breath. **Wear**: how often the tracking slips.
- **Throat**: a smaller or larger singer on the same notes.
- **High voice**: halves the delay (about 21 ms to 10 ms), but can't follow notes below about E3.
- Output is mono, sent to both sides. Double-click any control to reset it.

## Build

Every push builds and tests both installers: see the Actions tab. On a Mac you can also double-click `build-on-mac.command`.

Built with [JUCE](https://juce.com), which has its own licence terms (AGPLv3 or a JUCE licence). Check them before you distribute it.
