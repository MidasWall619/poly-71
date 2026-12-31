// Everything a program stores, in the machine's own units: knobs read as 0 to 63, buttons as small numbers.
#pragma once
#include <array>
#include <string>

namespace wave {
enum G { LfoDelay, LfoShape, LfoRate, ModDepth, A1, D1, S1, R1, A2, D2, S2, R2, A3, D3, Att3, Cutoff, Emphasis, WavesOsc, WavesSub, Env1Vcf, Env2Loud, Env1Waves,
         UW, SW, KW, KF, KL, MW, MF, ML, BD, BI, TW, TF, TL, TM, VF, VL, Detu, MO, MS, EO, ES, kGroup };
enum S { TableNo, Keyb, Split, Sound, Sem1, Volume = Sem1 + 8, Basis, Tune, Speed, kShared };
struct Def { const char *id, *label, *name; int low, high, start; };
inline const std::array<Def, kGroup>& groupDefs() {
    static const std::array<Def, kGroup> d { {
        { "lfodelay", "DELAY", "LFO Delay", 0, 63, 0 }, { "lfoshape", "WAVESHAPE", "LFO Waveshape", 0, 63, 0 }, { "lforate", "RATE", "LFO Rate", 0, 63, 50 }, { "moddepth", "MOD", "Stored Modulation", 0, 63, 0 },
        { "a1", "ATTACK", "Env 1 Attack", 0, 63, 0 }, { "d1", "DECAY", "Env 1 Decay", 0, 63, 32 }, { "s1", "SUSTAIN", "Env 1 Sustain", 0, 63, 30 }, { "r1", "RELEASE", "Env 1 Release", 0, 63, 20 },
        { "a2", "ATTACK", "Env 2 Attack", 0, 63, 0 }, { "d2", "DECAY", "Env 2 Decay", 0, 63, 32 }, { "s2", "SUSTAIN", "Env 2 Sustain", 0, 63, 63 }, { "r2", "RELEASE", "Env 2 Release", 0, 63, 20 },
        { "a3", "ATTACK", "Env 3 Attack", 0, 63, 0 }, { "d3", "DECAY", "Env 3 Decay", 0, 63, 20 }, { "att3", "ATT", "Env 3 Attenuation", 0, 63, 32 },
        { "cutoff", "VCF CUTOFF", "VCF Cutoff", 0, 63, 63 }, { "emphasis", "VCF EMPHASIS", "VCF Emphasis", 0, 63, 0 }, { "wosc", "WAVES-OSC", "Waves Osc", 0, 63, 0 }, { "wsub", "WAVES-SUB", "Waves Sub", 0, 63, 0 },
        { "env1vcf", "ENV 1 VCF", "Env 1 to VCF", 0, 63, 0 }, { "env2loud", "ENV 2 LOUDNESS", "Env 2 to Loudness", 0, 63, 56 }, { "env1waves", "ENV 1 WAVES", "Env 1 to Waves", 0, 63, 0 },
        { "uw", "UW", "Upper Waves", 0, 1, 0 }, { "sw", "SW", "Sub Waves Mode", 0, 3, 0 }, { "kw", "KW", "Keyboard to Waves", 0, 7, 0 }, { "kf", "KF", "Keyboard to Filter", 0, 7, 3 }, { "kl", "KL", "Keyboard to Loudness", 0, 7, 4 },
        { "mw", "MW", "Modulation to Waves", 0, 1, 0 }, { "mf", "MF", "Modulation to Filter", 0, 1, 0 }, { "ml", "ML", "Modulation to Loudness", 0, 1, 0 }, { "bd", "BD", "Bender Destination", 0, 7, 1 }, { "bi", "BI", "Bender Interval", 0, 3, 0 },
        { "tw", "TW", "Touch to Waves", 0, 1, 0 }, { "tf", "TF", "Touch to Filter", 0, 1, 0 }, { "tl", "TL", "Touch to Loudness", 0, 1, 0 }, { "tm", "TM", "Touch to Modulation", 0, 1, 0 }, { "vf", "VF", "Velocity to Filter", 0, 1, 0 }, { "vl", "VL", "Velocity to Loudness", 0, 1, 1 },
        { "detu", "DETU", "Detune", 0, 7, 1 }, { "mo", "MO", "Modulation to Osc Pitch", 0, 1, 1 }, { "ms", "MS", "Modulation to Sub Pitch", 0, 1, 1 }, { "eo", "EO", "Env 3 to Osc Pitch", 0, 1, 0 }, { "es", "ES", "Env 3 to Sub Pitch", 0, 1, 0 } } };
    return d;
}
inline const std::array<Def, kShared>& sharedDefs() {
    static const std::array<Def, kShared> d { {
        { "table", "WAVETB", "Wavetable", 0, 31, 0 }, { "keyb", "KEYB", "Keyboard Mode", 0, 8, 0 }, { "split", "SPLIT", "Split Point", 24, 96, 60 }, { "sound", "GROUP", "Group in Mode 0", 0, 1, 0 },
        { "sem1", "SEM 1", "Semitone 1", 0, 60, 24 }, { "sem2", "SEM 2", "Semitone 2", 0, 60, 24 }, { "sem3", "SEM 3", "Semitone 3", 0, 60, 24 }, { "sem4", "SEM 4", "Semitone 4", 0, 60, 24 }, { "sem5", "SEM 5", "Semitone 5", 0, 60, 24 }, { "sem6", "SEM 6", "Semitone 6", 0, 60, 24 }, { "sem7", "SEM 7", "Semitone 7", 0, 60, 24 }, { "sem8", "SEM 8", "Semitone 8", 0, 60, 24 },
        { "volume", "VOLUME", "Master Volume", 0, 127, 90 }, { "basis", "BASIS", "Stereo Basis", 0, 127, 90 }, { "tune", "TTUNE", "Tuning", 400, 499, 440 }, { "speed", "CPU", "Processor Speed", 0, 2, 0 } } };
    return d;
}
struct Program {
    std::string name; std::array<int, kShared> s; std::array<std::array<int, kGroup>, 2> g;
    Program(std::string n = "INIT") : name(std::move(n)) { for (size_t i = 0; i < kShared; ++i) s[i] = sharedDefs()[i].start; for (auto& x : g) for (size_t i = 0; i < kGroup; ++i) x[i] = groupDefs()[i].start; }
};
}
