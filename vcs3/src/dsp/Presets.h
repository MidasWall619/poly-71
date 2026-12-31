#pragma once
#include "Engine.h"
#include <string>
#include <utility>

namespace vcs {
struct Preset { std::string group, name, hint; Patch patch; };
struct Spot { int row, col; Pin pin = White; };

// Our own patches. "keys" ones are tuned here so that the keyboard plays in tune.
inline Preset make(const char* group, const char* name, const char* hint, std::initializer_list<std::pair<Knob, double>> knobs, std::initializer_list<Spot> pins, bool keys = true, std::initializer_list<std::pair<Plug, Socket>> cables = {}, double semi1 = 0, double semi2 = 0) {
    Preset s; s.group = group; s.name = name; s.hint = hint; auto& p = s.patch;
    for (auto& k : knobs) p.k[k.first] = k.second;
    for (auto& i : pins) p.pin[(size_t) i.row][(size_t) i.col] = i.pin;
    if (cables.size()) { p.cable = {}; for (auto& c : cables) p.cable[c.first][c.second] = true; }
    if (keys) { Engine::tuneKeys(p); for (int pass = 0; pass < 2; ++pass) { Engine::tuneDial(p, 0, 261.626 * std::exp2(semi1 / 12)); Engine::tuneDial(p, 1, 261.626 * std::exp2(semi2 / 12)); } }
    return s;
}
inline const std::vector<Preset>& presets() {
    static const std::vector<Preset> all = [] {
        std::vector<Preset> v; auto add = [&](Preset p) { v.push_back(std::move(p)); };
        const std::initializer_list<std::pair<Plug, Socket>> free { { pHostL, sIn1 }, { pHostR, sIn2 } };
        // Playable
        add(make("Keys", "Two-Saw Bass", "The classic path: two ramps, filter, envelope. The trapezoid also opens the filter.",
            { { O1Ramp, 6 }, { O2Ramp, 6 }, { O2Shape, 9.5 }, { FFreq, 6.6 }, { FResponse, 3.6 }, { FLevel, 6 }, { Attack, .3 }, { On, 0 }, { Decay, 4.6 }, { TrapLevel, 5.2 }, { SignalLevel, 7.9 }, { Level1, 7.9 }, { Level2, 7.9 } },
            { { rRamp1, cFilter }, { rRamp2, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cOut2 }, { rIn2, cO1, Red }, { rIn2, cO2, Red }, { rTrap, cFFreq } }, true, {}, -24, -23.9));
        add(make("Keys", "Glass Whistle", "The filter whistles by itself and follows the keys.",
            { { FFreq, 7 }, { FResponse, 6.5 }, { FLevel, 7 }, { NoiseLevel, 2.4 }, { NoiseColour, 7 }, { Attack, 4 }, { Decay, 6.4 }, { SignalLevel, 8.0 }, { RevMix, 4.6 }, { RevLevel, 7.2 }, { TrapLevel, 1 }, { Level1, 7.5 }, { Level2, 8.0 } },
            { { rIn2, cFFreq, Red }, { rNoise, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cReverb }, { rReverb, cOut2 } }));
        add(make("Keys", "Ring Bells", "Two sines through the ring modulator, a fifth and a bit apart.",
            { { O1Sine, 7 }, { O2Ramp, 6 }, { O2Shape, 5 }, { RingLevel, 5 }, { Attack, 0 }, { Decay, 6.8 }, { SignalLevel, 9.4 }, { RevMix, 4.4 }, { RevLevel, 8.7 }, { Tone1, 6 }, { Level1, 8.9 }, { Level2, 8.9 } },
            { { rSine, cRingA }, { rRamp2, cRingB }, { rRing, cEnv }, { rEnv, cOut1 }, { rEnv, cReverb }, { rReverb, cOut2 }, { rIn2, cO1, Red }, { rIn2, cO2, Red } }, true, {}, 12, 20.4));
        add(make("Keys", "Hollow Reed", "Square wave whose width is set by SHAPE. Try turning it.",
            { { O2Square, 5.5 }, { O2Shape, 4.2 }, { FFreq, 7 }, { FResponse, 3 }, { FLevel, 7 }, { Attack, 3.2 }, { Decay, 5.4 }, { SignalLevel, 6.8 }, { O3Freq, 4.55 }, { O3Ramp, 1 }, { O3Shape, 5 }, { Level1, 6.8 }, { Level2, 6.8 } },
            { { rSquare2, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cOut2 }, { rIn2, cO2, Red }, { rRamp3, cO2, Green } }));
        add(make("Keys", "Acid Rain Lead", "Filter close to whistling. Push the modulation wheel to open it.",
            { { O1Ramp, 7 }, { FFreq, 6.2 }, { FResponse, 4.9 }, { FLevel, 6.5 }, { Attack, 0 }, { Decay, 5 }, { TrapLevel, 5.8 }, { SignalLevel, 8.2 }, { RangeY, 5 }, { RevMix, 3.6 }, { RevLevel, 6.9 }, { Level1, 7.8 }, { Level2, 7.8 } },
            { { rRamp1, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cReverb }, { rReverb, cOut2 }, { rIn2, cO1, Red }, { rTrap, cFFreq }, { rStickY, cFFreq } }));
        v.back().patch.k[StickY] = 0;
        add(make("Keys", "Drowned Organ", "Sine and triangle into the springs.",
            { { O1Sine, 6.5 }, { O2Ramp, 5 }, { O2Shape, 5 }, { Attack, 3.5 }, { Decay, 6 }, { SignalLevel, 8.4 }, { RevMix, 5.5 }, { RevLevel, 8.0 }, { O3Freq, 4.7 }, { O3Ramp, 2.4 }, { O3Shape, 5 }, { Level1, 7.4 }, { Level2, 7.9 } },
            { { rSine, cEnv }, { rRamp2, cEnv }, { rEnv, cOut1 }, { rEnv, cReverb }, { rReverb, cOut2 }, { rIn2, cO1, Red }, { rIn2, cO2, Red }, { rRamp3, cMix } }, true, {}, 0, 12.06));
        add(make("Keys", "Fuzz Trombone", "Everything too loud, on purpose: the filter input is overdriven.",
            { { O1Ramp, 9.5 }, { O2Square, 9 }, { FFreq, 6 }, { FResponse, 2 }, { FLevel, 9 }, { Attack, 3 }, { Decay, 4.5 }, { TrapLevel, 5.4 }, { SignalLevel, 5.4 }, { Level1, 3.9 }, { Level2, 3.9 } },
            { { rRamp1, cFilter }, { rSquare2, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cOut2 }, { rIn2, cO1, Red }, { rIn2, cO2, Red }, { rTrap, cFFreq } }, true, {}, -12, -19));
        add(make("Keys", "Wooden Drum", "Filter pinged by the trapezoid. Low keys are bigger drums.",
            { { FFreq, 4.3 }, { FResponse, 4.75 }, { FLevel, 8.5 }, { NoiseLevel, 6 }, { NoiseColour, 3 }, { Attack, 0 }, { Decay, 3.4 }, { SignalLevel, 8.4 }, { TrapLevel, 2.6 }, { Level1, 8 }, { Level2, 8 }, { RevMix, 3.4 }, { RevLevel, 8.6 } },
            { { rIn2, cFFreq, Red }, { rTrap, cFilter }, { rNoise, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cReverb }, { rReverb, cOut2 } }));
        add(make("Keys", "Touch Tines", "Play harder for a brighter sound: the touch voltage goes to the filter.",
            { { O1Sine, 6 }, { O2Square, 5 }, { O2Shape, 2 }, { FFreq, 7 }, { FResponse, 3.8 }, { FLevel, 7 }, { Attack, 0 }, { Decay, 6 }, { SignalLevel, 8.0 }, { In1, 6 }, { TrapLevel, 3.4 }, { Level1, 7.5 }, { Level2, 7.5 } },
            { { rSine, cFilter }, { rSquare2, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cOut2 }, { rIn2, cO1, Red }, { rIn2, cO2, Red }, { rIn1, cFFreq }, { rTrap, cFFreq } }, true, { { pKeyTouch, sIn1 }, { pKeyPitch, sIn2 }, { pKeyGate, sAttack } }, 0, 12));
        add(make("Keys", "Keyboard's Own Voice", "The oscillator inside the DK keyboard, brought in through input 1.",
            { { KeyLevel, 8 }, { KeyRange, 6 }, { In1, 6.5 }, { FFreq, 6.8 }, { FResponse, 3.4 }, { FLevel, 7 }, { Attack, .8 }, { Decay, 5.4 }, { SignalLevel, 9.5 }, { TrapLevel, 4.4 }, { Level1, 9.0 }, { Level2, 9.0 } },
            { { rIn1, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cOut2 }, { rTrap, cFFreq } }, false, { { pKeySound, sIn1 }, { pKeyPitch, sIn2 }, { pKeyGate, sAttack } }));
        // By themselves
        add(make("By itself", "Heart Under Water", "Nobody plays: OFF is below 10, so the trapezoid keeps repeating.",
            { { O1Freq, 3.3 }, { O1Sine, 7 }, { NoiseColour, 0 }, { NoiseLevel, 6 }, { FFreq, 3.6 }, { FResponse, 4.7 }, { FLevel, 8.5 }, { Attack, 1.2 }, { On, 1.5 }, { Decay, 4.2 }, { Off, 5.6 }, { TrapLevel, 4.6 }, { SignalLevel, 9.4 }, { RevMix, 4 }, { RevLevel, 7.6 }, { Level1, 8.4 }, { Level2, 8.4 } },
            { { rSine, cFilter }, { rNoise, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cReverb }, { rReverb, cOut2 }, { rTrap, cFFreq }, { rTrap, cO1, Green } }, false, free));
        add(make("By itself", "Rushing Hour", "A fast loop of the envelope with oscillator 3 walking the notes, as on many a 1973 record.",
            { { O1Freq, 5.2 }, { O1Ramp, 6 }, { O3Freq, 3.35 }, { O3Ramp, 5.2 }, { O3Shape, 9.6 }, { FFreq, 6.4 }, { FResponse, 4.7 }, { FLevel, 7 }, { Attack, 0 }, { On, .6 }, { Decay, 2.8 }, { Off, 1.2 }, { TrapLevel, 4.7 }, { SignalLevel, 8.8 }, { RevMix, 3.2 }, { RevLevel, 7.2 }, { Level1, 8.2 }, { Level2, 8.2 } },
            { { rRamp1, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cReverb }, { rReverb, cOut2 }, { rRamp3, cO1 }, { rRamp3, cFFreq }, { rTrap, cFFreq } }, false, free));
        add(make("By itself", "Signal from Elsewhere", "Oscillator 3 as a square switch between two tones, one of them ring modulated.",
            { { O1Freq, 7.2 }, { O1Sine, 6.5 }, { O2Freq, 6.4 }, { O2Ramp, 6 }, { O3Freq, 4.4 }, { O3Square, 5 }, { O3Ramp, 3 }, { RingLevel, 5.5 }, { RevMix, 5 }, { RevLevel, 9.2 }, { Level1, 8.4 }, { Level2, 8.9 } },
            { { rSine, cRingA }, { rRamp2, cRingB }, { rRing, cOut1 }, { rRing, cReverb }, { rReverb, cOut2 }, { rSquare3, cO1 }, { rRamp3, cO2 } }, false, free));
        add(make("By itself", "Pigeon Loft", "Two slow cycles that never quite meet.",
            { { O1Freq, 6.9 }, { O1Sine, 6.6 }, { O1Shape, 5 }, { O3Freq, 5.6 }, { O3Ramp, 4.2 }, { Attack, 3.8 }, { On, 3 }, { Decay, 4.6 }, { Off, 5 }, { TrapLevel, 3 }, { SignalLevel, 8.2 }, { RevMix, 5 }, { RevLevel, 7.5 }, { FFreq, 6.5 }, { FResponse, 3.5 }, { FLevel, 7 }, { Level1, 7.2 }, { Level2, 7.2 } },
            { { rSine, cFilter }, { rFilter, cEnv }, { rEnv, cOut1 }, { rEnv, cReverb }, { rReverb, cOut2 }, { rRamp3, cO1 }, { rTrap, cO1, Green }, { rTrap, cDecay, Green } }, false, free));
        add(make("By itself", "North Sea", "Noise, the filter, and a very slow oscillator 3.",
            { { NoiseColour, 3 }, { NoiseLevel, 7 }, { FFreq, 6.6 }, { FResponse, 3.6 }, { FLevel, 7.5 }, { O3Freq, 2.1 }, { O3Ramp, 4 }, { O3Shape, 5 }, { RevMix, 4 }, { RevLevel, 9.1 }, { Level1, 9.0 }, { Level2, 9.4 }, { Tone2, 3 } },
            { { rNoise, cFilter }, { rFilter, cOut1 }, { rFilter, cReverb }, { rReverb, cOut2 }, { rRamp3, cFFreq }, { rRamp3, cLevel1, Green } }, false, free));
        add(make("By itself", "Broken Geiger", "Oscillator 2 at a few cycles, its square edge kicking the filter.",
            { { O2Freq, 1.6 }, { O2Square, 8 }, { O2Shape, 1.5 }, { FFreq, 7.3 }, { FResponse, 4.85 }, { FLevel, 8 }, { NoiseLevel, 5 }, { O3Freq, 4.2 }, { O3Ramp, 5 }, { RevMix, 4.2 }, { RevLevel, 6.1 }, { Level1, 5.0 }, { Level2, 5.0 } },
            { { rSquare2, cFilter }, { rFilter, cOut1 }, { rFilter, cReverb }, { rReverb, cOut2 }, { rNoise, cFFreq }, { rRamp3, cO2 } }, false, free));
        // Wild
        add(make("Wild", "Three Snakes", "Each oscillator bends the next. Move any dial a little.",
            { { O1Freq, 5.4 }, { O1Sine, 6 }, { O1Ramp, 5 }, { O2Freq, 4.6 }, { O2Ramp, 6 }, { O3Freq, 6 }, { O3Ramp, 5.6 }, { O3Shape, 5 }, { FFreq, 6.6 }, { FResponse, 4.6 }, { FLevel, 6.5 }, { Level1, 7.8 }, { Level2, 7.8 }, { Pan1, 2 }, { Pan2, 8 } },
            { { rSine, cO2 }, { rRamp2, cO3 }, { rRamp3, cO1 }, { rRamp1, cFilter }, { rRamp2, cFilter }, { rFilter, cOut1 }, { rRamp2, cFFreq }, { rRamp1, cOut2 } }, false, free));
        add(make("Wild", "Feedback Garden", "The output is wired back into input 1, by cable. The springs do the rest.",
            { { In1, 6.2 }, { FFreq, 5.6 }, { FResponse, 4.4 }, { FLevel, 7.5 }, { RevMix, 6 }, { RevLevel, 7.7 }, { NoiseLevel, 2 }, { O3Freq, 2.6 }, { O3Ramp, 4 }, { Level1, 6.8 }, { Level2, 6.2 }, { RingLevel, 6 } },
            { { rIn1, cReverb }, { rReverb, cFilter }, { rNoise, cReverb }, { rFilter, cOut1 }, { rFilter, cRingA }, { rRamp3, cFFreq }, { rIn1, cRingB }, { rRing, cOut2 } }, false, { { pOut1, sIn1 }, { pHostR, sIn2 } }));
        add(make("Wild", "Telephone in a Storm", "Trapezoid, ring modulator and two oscillators in one argument.",
            { { O1Freq, 7.4 }, { O1Sine, 7 }, { O2Freq, 3.6 }, { O2Square, 7 }, { O2Shape, 5 }, { RingLevel, 6 }, { Attack, 0 }, { On, 2.2 }, { Decay, 3.5 }, { Off, 3.4 }, { TrapLevel, 4.5 }, { SignalLevel, 9.5 }, { NoiseLevel, 5.4 }, { FFreq, 6.4 }, { FResponse, 3 }, { FLevel, 6 }, { Level1, 8.6 }, { Level2, 8.0 } },
            { { rSine, cRingA }, { rSquare2, cRingB }, { rRing, cEnv }, { rEnv, cOut1 }, { rEnv, cOut2 }, { rTrap, cO2 }, { rNoise, cFilter }, { rFilter, cOut2 }, { rTrap, cFFreq } }, false, free));
        add(make("Wild", "Stick Theremin", "Drag the joystick: left-right is pitch, up-down is loudness.",
            { { O1Freq, 6.2 }, { O1Sine, 6.6 }, { O1Shape, 5.4 }, { RangeX, 7.6 }, { RangeY, 9 }, { StickX, .2 }, { StickY, .4 }, { O3Freq, 4.6 }, { O3Ramp, 1.2 }, { RevMix, 4.4 }, { RevLevel, 7.1 }, { Level1, 0.0 }, { Level2, 0.0 } },
            { { rSine, cOut1 }, { rSine, cReverb }, { rReverb, cOut2 }, { rStickX, cO1 }, { rRamp3, cO1, Green }, { rStickY, cLevel1 }, { rStickY, cLevel2 } }, false, free));
        // Treatments
        add(make("Treat a sound", "Guitar into Filter and Springs", "Send a track to the plugin's side-chain. The left channel arrives at input 1.",
            { { In1, 8 }, { FFreq, 6.6 }, { FResponse, 4.3 }, { FLevel, 7.5 }, { O3Freq, 3 }, { O3Ramp, 4 }, { RevMix, 4.6 }, { RevLevel, 7.6 }, { Level1, 6.6 }, { Level2, 6.6 } },
            { { rIn1, cFilter }, { rFilter, cOut1 }, { rFilter, cReverb }, { rReverb, cOut2 }, { rRamp3, cFFreq } }, false, free));
        add(make("Treat a sound", "Robot Voice", "Side-chain: a voice on input 1 meets oscillator 1 in the ring modulator.",
            { { In1, 9 }, { O1Freq, 4.2 }, { O1Sine, 7.5 }, { RingLevel, 7 }, { RevMix, 3 }, { RevLevel, 8.2 }, { Level1, 8.2 }, { Level2, 8.2 } },
            { { rSine, cRingB }, { rIn1, cRingA }, { rRing, cOut1 }, { rRing, cReverb }, { rReverb, cOut2 } }, false, free));
        { Preset p; p.group = "Empty"; p.name = "All Pins Out"; p.hint = "Take a pin from the tray and drop it into a hole."; v.push_back(p); }
        return v;
    }();
    return all;
}
}
