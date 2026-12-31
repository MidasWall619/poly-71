// Our own programs. None is a copy of a factory program. Order: the first 24, the wild ones, the 1982 tour, and Init.
#pragma once
#include "Classics.h"
#include <initializer_list>
#include <vector>

namespace wave {
struct Set { int id, value; };
inline const std::vector<Program>& presets() {
    static const std::vector<Program> all = [] {
        std::vector<Program> v;
        // name, table, keyboard mode, both groups, changes for B only, semitones, split
        auto add = [&](const char* name, int table, int mode, std::initializer_list<Set> both, std::initializer_list<Set> b = {}, std::initializer_list<int> sem = {}, int split = 60) {
            Program p(name); p.s[TableNo] = table; p.s[Keyb] = mode; p.s[Split] = split; for (auto& x : both) p.g[0][(size_t) x.id] = p.g[1][(size_t) x.id] = x.value; for (auto& x : b) p.g[1][(size_t) x.id] = x.value;
            for (size_t i = 0; sem.size() && i < 8; ++i) p.s[Sem1 + i] = *(sem.begin() + i % sem.size()); v.push_back(p); };
        add("Blue Glass Sweep", 0, 0, { { Env2Loud, 62 }, { WavesOsc, 2 }, { WavesSub, 3 }, { Env1Waves, 46 }, { A1, 24 }, { D1, 28 }, { S1, 12 }, { R1, 22 }, { A2, 12 }, { S2, 56 }, { R2, 20 }, { Cutoff, 44 }, { Emphasis, 14 }, { Env1Vcf, 10 }, { Detu, 3 } });
        add("Harbour Choir", 27, 0, { { Env2Loud, 60 }, { WavesOsc, 32 }, { WavesSub, 5 }, { KW, 2 }, { A2, 16 }, { S2, 58 }, { R2, 16 }, { A1, 20 }, { D1, 18 }, { S1, 30 }, { Env1Waves, 9 }, { Cutoff, 46 }, { Detu, 3 }, { ModDepth, 7 }, { LfoDelay, 24 }, { LfoRate, 30 } });
        add("Glass Bells", 2, 0, { { Env2Loud, 56 }, { WavesOsc, 18 }, { WavesSub, 14 }, { Env1Waves, 26 }, { D1, 18 }, { S1, 0 }, { R1, 18 }, { D2, 24 }, { S2, 0 }, { R2, 22 }, { Cutoff, 56 }, { Detu, 6 }, { VL, 1 } });
        add("Steel Bass", 6, 1, { { Env2Loud, 63 }, { WavesOsc, 14 }, { WavesSub, 6 }, { Env1Waves, 28 }, { D1, 14 }, { S1, 8 }, { D2, 18 }, { S2, 50 }, { R2, 6 }, { Cutoff, 26 }, { Emphasis, 30 }, { Env1Vcf, 26 }, { Detu, 1 } }, { { Detu, 2 }, { WavesOsc, 20 } }, { 12, 12 });
        add("Night Drive Seq", 29, 0, { { Env2Loud, 63 }, { WavesOsc, 2 }, { WavesSub, 20 }, { D1, 12 }, { S1, 0 }, { D2, 12 }, { S2, 50 }, { R2, 6 }, { Cutoff, 32 }, { Emphasis, 30 }, { Env1Vcf, 32 }, { Detu, 2 } }, {}, { 24 });
        add("Rising Stairs", 4, 0, { { Env2Loud, 58 }, { WavesOsc, 0 }, { WavesSub, 12 }, { Env1Waves, 46 }, { A1, 32 }, { D1, 32 }, { S1, 0 }, { R1, 28 }, { A2, 8 }, { R2, 24 }, { Cutoff, 52 }, { Detu, 2 } });
        add("Wide Strings", 28, 1, { { Env2Loud, 52 }, { WavesOsc, 8 }, { WavesSub, 6 }, { A2, 20 }, { R2, 18 }, { Cutoff, 38 }, { KF, 2 }, { Emphasis, 6 }, { Detu, 3 }, { MW, 1 }, { MO, 0 }, { MS, 0 }, { ModDepth, 8 }, { LfoRate, 2 } }, { { Detu, 4 }, { WavesOsc, 11 } }, { 24, 24 });
        add("Brass Section", 26, 1, { { Env2Loud, 54 }, { WavesOsc, 8 }, { WavesSub, 4 }, { Env1Waves, 34 }, { A1, 8 }, { D1, 16 }, { S1, 40 }, { R1, 10 }, { A2, 4 }, { S2, 58 }, { R2, 8 }, { Cutoff, 30 }, { Env1Vcf, 16 }, { Detu, 2 }, { VF, 1 } }, { { Detu, 3 }, { A1, 8 } }, { 24, 24 });
        add("Sync Tear", 28, 3, { { Env2Loud, 48 }, { WavesOsc, 4 }, { Env1Waves, 50 }, { D1, 20 }, { S1, 10 }, { R2, 10 }, { Cutoff, 60 }, { Detu, 2 }, { SW, 0 } }, { { Detu, 3 }, { D1, 24 } }, { 24, 24, 24, 12, 24, 24, 12, 24 });
        add("Dice Machine", 20, 0, { { Env2Loud, 62 }, { WavesOsc, 28 }, { WavesSub, 5 }, { MW, 1 }, { MO, 0 }, { MS, 0 }, { ModDepth, 50 }, { LfoShape, 20 }, { LfoRate, 6 }, { D2, 26 }, { S2, 48 }, { R2, 22 }, { Cutoff, 48 }, { Emphasis, 20 }, { Detu, 6 } });
        add("Tine Piano", 19, 0, { { Env2Loud, 63 }, { WavesOsc, 26 }, { WavesSub, 0 }, { SW, 1 }, { Env1Waves, 24 }, { D1, 14 }, { S1, 0 }, { D2, 26 }, { S2, 0 }, { R2, 10 }, { Cutoff, 56 }, { KW, 1 }, { VL, 1 }, { VF, 1 }, { Detu, 1 } });
        add("Church Pipes", 14, 1, { { Env2Loud, 42 }, { WavesOsc, 50 }, { WavesSub, 0 }, { R2, 10 }, { A2, 4 }, { Cutoff, 56 }, { Detu, 1 }, { VL, 0 } }, { { WavesOsc, 32 }, { Detu, 6 } }, { 24, 12 });
        add("Resonant Sweep", 0, 0, { { Env2Loud, 63 }, { WavesOsc, 63 }, { WavesSub, 0 }, { A1, 16 }, { D1, 28 }, { S1, 0 }, { R1, 22 }, { A2, 4 }, { R2, 22 }, { Cutoff, 24 }, { Emphasis, 42 }, { Env1Vcf, 44 }, { Detu, 3 } });
        add("Echo Garden", 22, 0, { { Env2Loud, 50 }, { WavesOsc, 0 }, { WavesSub, 0 }, { Env1Waves, 59 }, { A1, 0 }, { D1, 30 }, { S1, 0 }, { R1, 30 }, { D2, 30 }, { S2, 0 }, { R2, 30 }, { Cutoff, 54 }, { Detu, 2 } });
        add("Two Octave Lead", 3, 3, { { Env2Loud, 52 }, { WavesOsc, 34 }, { WavesSub, 8 }, { A2, 4 }, { R2, 8 }, { Cutoff, 42 }, { Emphasis, 22 }, { Env1Vcf, 8 }, { Detu, 2 }, { BI, 3 }, { LfoDelay, 22 }, { ModDepth, 10 } }, { { WavesOsc, 40 }, { Detu, 3 } }, { 24, 24, 24, 12, 24, 36, 24, 24 });
        add("Fifth Avenue", 5, 0, { { Env2Loud, 63 }, { WavesOsc, 18 }, { WavesSub, 20 }, { Env1Waves, 20 }, { D1, 16 }, { S1, 20 }, { A2, 8 }, { R2, 16 }, { Cutoff, 58 }, { Detu, 5 } });
        add("Bass / Choir Split", 27, 7, { { Env2Loud, 58 }, { WavesOsc, 30 }, { WavesSub, 4 }, { A2, 12 }, { R2, 16 }, { Cutoff, 46 }, { Detu, 3 }, { KW, 1 } }, { { WavesOsc, 63 }, { WavesSub, 0 }, { A2, 0 }, { D2, 18 }, { S2, 52 }, { R2, 6 }, { Cutoff, 14 }, { Env1Vcf, 26 }, { D1, 10 }, { S1, 6 }, { Emphasis, 34 }, { Detu, 2 }, { KW, 0 } }, { 24, 24 }, 54);
        add("Vowel Talker", 27, 0, { { Env2Loud, 54 }, { WavesOsc, 0 }, { WavesSub, 0 }, { MW, 1 }, { MO, 0 }, { MS, 0 }, { ModDepth, 50 }, { LfoRate, 2 }, { LfoShape, 0 }, { A2, 4 }, { R2, 10 }, { Cutoff, 52 }, { Detu, 2 }, { Env1Waves, 28 }, { D1, 46 }, { S1, 63 } });
        add("Hammer Clav", 13, 0, { { Env2Loud, 63 }, { WavesOsc, 8 }, { WavesSub, 20 }, { Env1Waves, 30 }, { D1, 12 }, { S1, 0 }, { D2, 26 }, { S2, 0 }, { R2, 6 }, { Cutoff, 60 }, { VL, 1 }, { VF, 1 }, { Env1Vcf, 14 }, { Detu, 6 } });
        add("Falling Drum", 23, 0, { { Env2Loud, 63 }, { WavesOsc, 40 }, { WavesSub, 18 }, { Env1Waves, 0 }, { D3, 8 }, { Att3, 56 }, { EO, 1 }, { ES, 1 }, { D2, 16 }, { S2, 0 }, { R2, 12 }, { Cutoff, 46 }, { Emphasis, 14 }, { Detu, 5 } }, {}, { 12 });
        add("Bellows", 15, 1, { { Env2Loud, 42 }, { WavesOsc, 34 }, { WavesSub, 10 }, { A2, 8 }, { R2, 8 }, { Cutoff, 50 }, { Detu, 3 }, { VL, 0 }, { TW, 1 } }, { { Detu, 4 } }, { 24, 24 });
        add("Upper Atmosphere", 21, 0, { { Env2Loud, 62 }, { UW, 1 }, { WavesOsc, 10 }, { WavesSub, 14 }, { Env1Waves, 63 }, { A1, 48 }, { D1, 38 }, { S1, 20 }, { R1, 36 }, { A2, 24 }, { R2, 30 }, { Cutoff, 54 }, { Emphasis, 18 }, { MF, 1 }, { MO, 0 }, { MS, 0 }, { ModDepth, 10 }, { LfoRate, 0 }, { Detu, 3 } });
        add("Comb Wash", 16, 0, { { Env2Loud, 50 }, { WavesOsc, 14 }, { WavesSub, 7 }, { MW, 1 }, { MO, 0 }, { MS, 0 }, { ModDepth, 22 }, { LfoRate, 0 }, { Env1Waves, 20 }, { A1, 28 }, { A2, 20 }, { R2, 26 }, { Cutoff, 42 }, { Detu, 4 } });
        add("Flute Breath", 7, 0, { { Env2Loud, 48 }, { WavesOsc, 12 }, { WavesSub, 4 }, { A1, 8 }, { D1, 10 }, { S1, 24 }, { Env1Waves, 18 }, { A2, 8 }, { R2, 8 }, { Cutoff, 42 }, { Detu, 1 }, { ModDepth, 12 }, { LfoDelay, 28 } });
        for (auto& p : wild()) v.push_back(p); for (auto& p : tour()) v.push_back(p);
        add("Init", 6, 0, { { Env2Loud, 48 }, { WavesOsc, 40 } });
        return v;
    }();
    return all;
}
struct Bank { const char* name; int first, count; };
inline const std::vector<Bank>& banks() { static const std::vector<Bank> b = [] { const int w = (int) wild().size(), t = (int) tour().size(), n = (int) presets().size(), own = n - w - t - 1; return std::vector<Bank> { { "Brandung", 0, own }, { "Wild", own, w }, { "1982 tour", own + w, t }, { "Init", n - 1, 1 } }; }(); return b; }
}
