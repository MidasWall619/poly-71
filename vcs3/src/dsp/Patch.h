#pragma once
#include <array>
#include <cstdint>

namespace vcs {
// Knobs run from 0 to 10 like the panel. The order is part of saved songs: only ever add at the end.
enum Knob { O1Freq, O1Shape, O1Sine, O1Ramp, O2Freq, O2Shape, O2Square, O2Ramp, O3Freq, O3Shape, O3Square, O3Ramp,
            NoiseColour, NoiseLevel, In1, In2, FFreq, FResponse, FLevel, RingLevel, Attack, On, Decay, Off, TrapLevel, SignalLevel,
            RevMix, RevLevel, Tone1, Tone2, Level1, Level2, Pan1, Pan2, StickX, StickY, RangeX, RangeY,
            KeyTune, KeyFreq, KeyLevel, KeyRange, Drift, PinSpread, Volume,
            Quality, kKnobs };
enum Kind { Dial, Turn, Centre, Switch };            // Dial: 0-10 vernier, Centre: -1 to 1, Switch: whole numbers
struct Def { const char* id; const char* name; Kind kind; double low, high, start; };
inline const std::array<Def, kKnobs>& defs() {
    static const std::array<Def, kKnobs> d { {
        { "o1freq", "Osc 1 Frequency", Dial, 0, 10, 6 }, { "o1shape", "Osc 1 Shape", Turn, 0, 10, 5 }, { "o1sine", "Osc 1 Sine Level", Turn, 0, 10, 7 }, { "o1ramp", "Osc 1 Ramp Level", Turn, 0, 10, 7 },
        { "o2freq", "Osc 2 Frequency", Dial, 0, 10, 6 }, { "o2shape", "Osc 2 Shape", Turn, 0, 10, 5 }, { "o2square", "Osc 2 Square Level", Turn, 0, 10, 7 }, { "o2ramp", "Osc 2 Ramp Level", Turn, 0, 10, 7 },
        { "o3freq", "Osc 3 Frequency", Dial, 0, 10, 5 }, { "o3shape", "Osc 3 Shape", Turn, 0, 10, 5 }, { "o3square", "Osc 3 Square Level", Turn, 0, 10, 5 }, { "o3ramp", "Osc 3 Ramp Level", Turn, 0, 10, 5 },
        { "ncolour", "Noise Colour", Turn, 0, 10, 5 }, { "nlevel", "Noise Level", Turn, 0, 10, 7 }, { "in1", "Input 1 Level", Turn, 0, 10, 7 }, { "in2", "Input 2 Level", Turn, 0, 10, 7 },
        { "ffreq", "Filter Frequency", Turn, 0, 10, 6 }, { "fresp", "Filter Response", Turn, 0, 10, 2 }, { "flevel", "Filter Level", Turn, 0, 10, 7 }, { "ring", "Ring Modulator Level", Turn, 0, 10, 7 },
        { "attack", "Attack", Turn, 0, 10, 1 }, { "on", "On", Turn, 0, 10, 2 }, { "decay", "Decay", Turn, 0, 10, 5 }, { "off", "Off", Turn, 0, 10, 10 }, { "trap", "Trapezoid Level", Turn, 0, 10, 5 }, { "signal", "Envelope Signal Level", Turn, 0, 10, 8 },
        { "rmix", "Reverb Mix", Turn, 0, 10, 4 }, { "rlevel", "Reverb Level", Turn, 0, 10, 7 }, { "tone1", "Output 1 Filter", Turn, 0, 10, 5 }, { "tone2", "Output 2 Filter", Turn, 0, 10, 5 },
        { "level1", "Output 1 Level", Turn, 0, 10, 6 }, { "level2", "Output 2 Level", Turn, 0, 10, 6 }, { "pan1", "Output 1 Pan", Turn, 0, 10, 5 }, { "pan2", "Output 2 Pan", Turn, 0, 10, 5 },
        { "stickx", "Stick Left-Right", Centre, -1, 1, 0 }, { "sticky", "Stick Up-Down", Centre, -1, 1, 0 }, { "rangex", "Stick Range Left-Right", Turn, 0, 10, 5 }, { "rangey", "Stick Range Up-Down", Turn, 0, 10, 5 },
        { "ktune", "Keyboard Tuning", Turn, 0, 10, 5 }, { "kfreq", "Keyboard Osc Frequency", Turn, 0, 10, 5 }, { "klevel", "Keyboard Osc Level", Turn, 0, 10, 7 }, { "krange", "Keyboard Dynamic Range", Turn, 0, 10, 5 },
        { "drift", "Drift", Turn, 0, 10, 2 }, { "pinspread", "Pin Tolerance", Turn, 0, 10, 5 }, { "volume", "Volume", Turn, 0, 10, 7 },
        { "quality", "High Quality", Switch, 0, 1, 0 } } };
    return d;
}
inline constexpr int kPins = 16;
enum Row { rSine, rRamp1, rSquare2, rRamp2, rSquare3, rRamp3, rNoise, rIn1, rIn2, rFilter, rTrap, rEnv, rRing, rReverb, rStickX, rStickY };
enum Col { cMeter, cOut1, cOut2, cEnv, cRingA, cRingB, cReverb, cFilter, cO1, cO2, cO3, cDecay, cMix, cFFreq, cLevel1, cLevel2 };
enum Pin : uint8_t { None, White, Red, Green };       // 2.7k 5 %, 2.7k 1 %, 68k
// Cables between the sockets at the back: the host, the DK keyboard and the output sockets into the inputs and the attack contact.
inline constexpr int kPlugs = 8, kSockets = 3;
enum Plug { pHostL, pHostR, pKeyPitch, pKeyTouch, pKeySound, pKeyGate, pOut1, pOut2 };
enum Socket { sIn1, sIn2, sAttack };
struct Patch {
    std::array<double, kKnobs> k {}; std::array<std::array<uint8_t, kPins>, kPins> pin {}; std::array<std::array<bool, kSockets>, kPlugs> cable {};
    Patch() { for (size_t i = 0; i < kKnobs; ++i) k[i] = defs()[i].start; cable[pHostL][sIn1] = cable[pKeyPitch][sIn2] = cable[pKeyGate][sAttack] = true; }
};
}
