// Fixed tables of the instrument: algorithms, operator waveforms, level and speed laws, tunings, names of the preset waves.
#pragma once
#include "Params.h"
#include <memory>

namespace kg {
constexpr double kRate = 48000; constexpr int kTick = 32;       // the engine's own rate, and how often envelopes and LFOs move
constexpr float kPi = 3.14159265358979f;

// The 45 algorithms as the chip sees them, OP1 first: two inputs, what happens to the running sum, and which feedback bus
// the output is written to. Codes as in words::input / words::acc / words::dest.
struct Route { uint8_t in0[6], in1[6], acc[6], dest[6]; };
inline const Route kAlgo[45] = {
    { {1,1,1,1,1,0}, {0,0,0,0,0,0}, {2,1,1,1,1,2}, {0,0,0,3,2,1} }/* 1*/,
    { {1,1,1,1,0,0}, {0,0,0,9,0,0}, {2,1,1,2,1,2}, {0,0,0,3,2,1} }/* 2*/,
    { {1,1,1,1,0,0}, {0,0,9,0,0,0}, {2,1,2,1,1,2}, {0,0,0,3,2,1} }/* 3*/,
    { {1,1,1,1,0,0}, {0,9,0,0,0,0}, {2,1,1,1,1,2}, {0,0,0,3,2,1} }/* 4*/,
    { {1,1,1,1,0,0}, {9,0,0,0,0,0}, {2,1,1,1,1,2}, {0,0,0,3,2,1} }/* 5*/,
    { {1,1,1,0,0,0}, {0,0,9,0,0,0}, {2,1,2,1,3,2}, {0,0,0,3,2,1} }/* 6*/,
    { {1,1,1,0,1,0}, {0,9,0,0,0,0}, {2,1,1,1,2,1}, {0,0,0,3,2,1} }/* 7*/,
    { {1,1,1,0,0,0}, {0,9,0,0,0,0}, {2,1,1,1,3,2}, {0,0,0,3,2,1} }/* 8*/,
    { {1,1,0,1,0,0}, {0,9,0,9,0,0}, {2,1,1,2,1,2}, {0,0,3,0,2,1} }/* 9*/,
    { {1,1,1,0,1,0}, {9,0,0,0,0,0}, {2,1,1,1,2,1}, {0,0,0,3,2,1} }/*10*/,
    { {1,1,1,0,0,0}, {9,0,0,0,0,0}, {2,1,1,1,3,2}, {0,0,0,3,2,1} }/*11*/,
    { {1,0,1,1,0,0}, {9,0,0,9,0,0}, {2,1,2,1,1,2}, {0,3,0,0,2,1} }/*12*/,
    { {1,0,1,1,0,0}, {9,0,9,0,0,0}, {2,1,2,1,1,2}, {0,3,0,0,2,1} }/*13*/,
    { {1,1,0,0,0,0}, {0,9,0,0,0,0}, {2,1,1,3,3,2}, {0,0,3,0,2,1} }/*14*/,
    { {1,0,1,0,0,0}, {9,0,9,0,0,0}, {2,1,2,1,3,2}, {0,3,0,2,0,1} }/*15*/,
    { {1,1,0,1,0,0}, {9,0,0,0,0,0}, {2,1,1,3,1,2}, {0,0,3,0,2,1} }/*16*/,
    { {1,1,0,1,0,0}, {9,0,0,9,0,0}, {2,1,1,2,1,2}, {0,0,3,0,2,1} }/*17*/,
    { {1,1,0,0,0,0}, {9,0,0,0,0,0}, {2,1,1,3,3,2}, {0,0,0,3,2,1} }/*18*/,
    { {1,1,0,0,0,0}, {9,3,0,0,0,6}, {2,1,1,3,2,1}, {0,0,3,0,2,1} }/*19*/,
    { {1,0,0,0,0,0}, {9,0,0,0,0,0}, {2,1,3,3,3,2}, {0,3,0,0,2,1} }/*20*/,
    { {0,1,1,1,1,0}, {0,0,0,0,0,0}, {3,2,1,1,1,2}, {0,0,0,3,2,1} }/*21*/,
    { {0,1,1,1,0,0}, {0,0,0,9,0,0}, {3,2,1,1,1,2}, {0,0,3,0,2,1} }/*22*/,
    { {0,1,1,1,0,0}, {0,0,9,0,0,0}, {3,2,1,1,1,2}, {0,0,0,3,2,1} }/*23*/,
    { {0,1,1,1,0,0}, {0,9,0,0,0,0}, {3,2,1,1,1,2}, {0,0,0,3,2,1} }/*24*/,
    { {0,1,1,0,0,0}, {0,0,9,0,0,0}, {3,2,1,1,3,2}, {0,0,0,3,2,1} }/*25*/,
    { {0,1,1,0,1,0}, {0,9,0,0,0,0}, {3,2,1,1,2,1}, {0,0,0,3,2,1} }/*26*/,
    { {0,1,1,0,0,0}, {0,9,0,0,0,0}, {3,2,1,1,3,2}, {0,0,0,3,2,1} }/*27*/,
    { {0,1,0,1,0,0}, {0,9,0,9,0,0}, {3,2,1,2,1,2}, {0,0,3,0,2,1} }/*28*/,
    { {0,1,0,0,0,0}, {0,9,0,0,0,0}, {3,2,1,3,3,2}, {0,0,3,0,2,1} }/*29*/,
    { {1,0,1,1,1,0}, {0,0,0,0,0,0}, {3,1,2,1,1,2}, {0,3,0,0,2,1} }/*30*/,
    { {1,0,1,1,0,0}, {0,0,0,9,0,0}, {3,1,2,1,1,2}, {0,3,0,0,2,1} }/*31*/,
    { {1,0,1,1,0,0}, {0,0,9,0,0,0}, {3,1,2,1,1,2}, {0,3,0,0,2,1} }/*32*/,
    { {1,0,1,0,0,0}, {0,0,9,0,0,0}, {3,1,2,1,3,2}, {0,3,0,2,0,1} }/*33*/,
    { {1,1,0,1,1,0}, {0,0,0,0,0,0}, {3,1,1,2,1,2}, {0,0,3,0,2,1} }/*34*/,
    { {1,1,0,1,0,0}, {0,0,0,9,0,0}, {3,1,1,2,1,2}, {0,0,3,0,2,1} }/*35*/,
    { {1,0,6,1,0,0}, {3,0,0,9,0,0}, {3,1,1,2,1,2}, {0,0,1,0,3,2} }/*36*/,
    { {0,0,1,1,1,0}, {0,0,0,0,0,0}, {3,3,2,1,1,2}, {0,0,0,3,2,1} }/*37*/,
    { {0,0,1,1,0,0}, {0,0,0,9,0,0}, {3,3,2,1,1,2}, {0,0,0,3,2,1} }/*38*/,
    { {0,0,1,1,0,0}, {0,0,9,0,0,0}, {3,3,2,1,1,2}, {0,0,0,3,2,1} }/*39*/,
    { {3,1,0,1,1,0}, {0,0,6,0,0,0}, {3,3,1,2,1,2}, {0,0,1,0,3,2} }/*40*/,
    { {3,1,0,1,0,0}, {0,0,6,9,0,0}, {3,3,1,2,1,2}, {0,0,1,0,3,2} }/*41*/,
    { {1,0,1,0,1,0}, {0,0,0,0,0,0}, {3,1,3,1,2,1}, {0,3,0,2,0,1} }/*42*/,
    { {4,4,4,1,1,6}, {3,3,3,3,7,7}, {3,3,3,2,1,2}, {0,0,0,0,2,1} }/*43*/,
    { {3,3,3,3,1,0}, {0,0,0,0,0,6}, {3,3,3,3,2,1}, {0,0,0,3,2,1} }/*44*/,
    { {0,0,0,0,0,0}, {0,0,0,0,0,0}, {3,3,3,3,3,2}, {0,0,0,3,2,1} }/*45*/ };
inline bool ownBuses(int a) { return a == 19 || a == 36 || a == 40 || a == 41 || a == 43 || a == 44; }      // these use the buses for the algorithm itself

// The routing an element really uses: its algorithm, with the free inputs open to feedback, noise and AWM.
inline Route routeOf(const Program& p, int e) {
    Route r {}; const int a = p.e(e, Algo); bool anyDest = false;
    for (int o = 0; o < 6; ++o) anyDest |= p.o(e, o, Dest) != 0;
    for (int o = 0; o < 6; ++o) {
        const int i0 = p.o(e, o, In1), i1 = p.o(e, o, In2), d = p.o(e, o, Dest);
        if (a == 0) { r.in0[o] = (uint8_t) i0; r.in1[o] = (uint8_t) i1; r.acc[o] = (uint8_t) p.o(e, o, Acc); r.dest[o] = (uint8_t) d; continue; }
        const Route& t = kAlgo[a - 1];
        r.in0[o] = t.in0[o] ? t.in0[o] : (uint8_t) i0; r.in1[o] = t.in1[o] ? t.in1[o] : (uint8_t) i1;
        r.acc[o] = t.acc[o]; r.dest[o] = anyDest && !ownBuses(a) ? (uint8_t) d : t.dest[o];
    }
    return r;
}
// Which operators reach the output directly, and which modulate which (for the algorithm drawing).
struct Wiring { bool carrier[6] {}, mod[6][6] {}, fb[6][6] {}, awm[6] {}, noise[6] {}; };       // mod[to][from]
inline Wiring wiringOf(const Route& r) {
    Wiring w; bool acc[6] {}; int bus[3] = { -1, -1, -1 }, last[3] = { -1, -1, -1 };
    for (int o = 0; o < 6; ++o) if (r.dest[o]) last[r.dest[o] - 1] = last[r.dest[o] - 1] < 0 ? o : last[r.dest[o] - 1];
    for (int o = 5; o >= 0; --o) {
        for (int c : { (int) r.in0[o], (int) r.in1[o] }) {
            if (c == 1 && o < 5) w.mod[o][o + 1] = true; else if (c == 2) w.awm[o] = true; else if (c >= 3 && c <= 5 && bus[c - 3] >= 0) w.mod[o][bus[c - 3]] = true;
            else if (c >= 6 && c <= 8 && last[c - 6] >= 0) w.fb[o][last[c - 6]] = true; else if (c == 10) w.noise[o] = true;
            else if (c == 9) for (int k = 0; k < 6; ++k) w.mod[o][k] |= acc[k];
        }
        if (r.dest[o]) bus[r.dest[o] - 1] = o;
        if (r.acc[o] == 0 || r.acc[o] == 2) for (auto& x : acc) x = false;
        if (r.acc[o] >= 2) acc[o] = true;
    }
    for (int o = 0; o < 6; ++o) w.carrier[o] = acc[o];
    return w;
}

// ---- the 16 operator waveforms. x runs 0..1 over one cycle.
// From the drawings on p. 122-123 of the SY77 manual. Each is put together from quarters of a sine or of a squared sine; which quarter is which
// was settled by the harmonics that the manual lists beside each drawing.
inline float opShape(int w, float x) {
    const auto up = [](bool square, float f) { const float s = std::sin(.5f * kPi * f); return square ? s * s : s; };
    const auto wave = [&](float phase, bool a, bool b, bool c, bool d) { const int i = (int) phase & 3; const float f = phase - std::floor(phase); return i == 0 ? up(a, f) : i == 1 ? up(b, 1 - f) : i == 2 ? -up(c, f) : -up(d, 1 - f); };
    const bool h = x < .5f; const float one = 4 * x, two = 8 * x; const auto held = [&](bool a, bool b, bool c, bool d) { return x >= .375f && x < .875f ? -1.f : wave(two, a, b, c, d); };   // stays at the bottom for half a cycle
    switch (w) {
        case 0: return wave(one, 0, 0, 0, 0); case 1: return wave(one, 1, 1, 1, 1); case 2: return h ? wave(one, 0, 0, 0, 0) : 0; case 3: return std::abs(wave(two, 1, 1, 1, 1)) * (h ? 1.f : -1.f);
        case 4: return h ? wave(two, 0, 0, 0, 0) : 0; case 5: return h ? wave(two, 1, 1, 1, 1) : 0; case 6: return h ? std::abs(wave(two, 0, 0, 0, 0)) : 0; case 7: return h ? std::abs(wave(two, 1, 1, 1, 1)) : 0;
        case 8: return h ? wave(two, 1, 0, 0, 1) : 0; case 9: return h ? wave(one, 1, 0, 0, 0) : 0; case 10: return wave(one, 1, 0, 0, 1); case 11: return wave(one, 0, 0, 1, 1);
        case 12: return held(0, 0, 0, 0); case 13: return held(1, 1, 1, 1); case 14: return held(0, 1, 1, 1); default: return held(0, 1, 1, 0);
    }
}
constexpr int kWaveBits = 12, kWaveSize = 1 << kWaveBits;
struct OpWaves { float t[16][kWaveSize + 1]; OpWaves() { for (int w = 0; w < 16; ++w) for (int i = 0; i <= kWaveSize; ++i) t[w][i] = opShape(w, (float) (i % kWaveSize) / kWaveSize); } };
inline const OpWaves& opWaves() { static const auto w = std::make_unique<OpWaves>(); return *w; }

// ---- level and speed laws ----
inline float dbGain(float db) { return db <= -120 ? 0.f : std::exp2(db * (1 / 6.0205999f)); }
inline float rateDb(float q) {                                    // decibels per second at rate 0..63
    static const std::array<float, 64> t = [] { std::array<float, 64> r {}; for (int i = 0; i < 64; ++i) r[(size_t) i] = .070448f * (float) (4 + (i & 3)) * (float) (1 << (i >> 2)); return r; }();
    return t[(size_t) std::clamp((int) q, 0, 63)];
}
inline int rateScale(int rs, float note) { const int k = std::clamp((int) (note / 3 - 7), 0, 31); const int v = std::abs(rs) * k >> 3; return rs < 0 ? -v : v; }
inline float velDb(int sens, int vel) {                             // positive: softer when played softly
    if (!sens) return 0;
    const float v = (float) (sens > 0 ? vel : 128 - vel); return (float) std::abs(sens) * (254 * std::pow(v / 127, .3f) - 239) * 2 / 256 * 6.02f;
}
inline float lfoHz(int s) {
    static const int at[] = { 0, 4, 12, 20, 42, 54, 59, 71, 81, 90, 99 }; static const float hz[] = { .0625f, .31f, 1, 1.5f, 3.21f, 4.8f, 5.57f, 7.9f, 10.3f, 18, 49 };
    s = std::clamp(s, 0, 99); int i = 0; while (i < 9 && s > at[i + 1]) ++i;
    return hz[i] * std::pow(hz[i + 1] / hz[i], (float) (s - at[i]) / (float) (at[i + 1] - at[i]));
}
inline float cutoffHz(float n) { return n <= 0 ? 8.f : 22430 * std::exp2((std::min(n, 127.f) - 127) / 13.75f); }
inline float pmsDepth(int s) { static const float t[8] = { 0, 10 / 255.f, 20 / 255.f, 33 / 255.f, 55 / 255.f, 92 / 255.f, 153 / 255.f, 1 }; return t[std::clamp(s, 0, 7)]; }
inline float amsDb(int s) { static const float t[8] = { 0, 2, 4, 8, 14, 22, 34, 48 }; return s < 0 ? -t[std::min(-s, 7)] : t[std::min(s, 7)]; }
inline float corrDb(int c) { static const float t[8] = { 0, 8, 11, 13, 16, 19, 21, 24 }; return .75f * t[std::clamp(c, 0, 7)]; }
inline float ratioOf(int coarse, int fine) { return (coarse ? (float) coarse : .5f) * (1 + (float) fine / 100); }
inline float fixedHz(int coarse, int fine) { static const float t[5] = { 0, 1, 10, 100, 1000 }; return t[std::clamp(coarse, 0, 4)] * std::pow(10.f, (float) fine / 100); }
// Offsets drawn over the keyboard with four break points; flat outside them.
inline float scaling(const int16_t* bp, const int16_t* of, float note) {
    if (note <= bp[0]) return of[0];
    for (int i = 0; i < 3; ++i) if (note <= bp[i + 1]) { const float w = (float) (bp[i + 1] - bp[i]); return w <= 0 ? of[i + 1] : (float) of[i] + (float) (of[i + 1] - of[i]) * (note - (float) bp[i]) / w; }
    return of[3];
}

// ---- micro tunings: cents away from equal temperament for every key ----
inline const char* const kKeyNames[12] = { "C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B" };
struct Tuning2 { std::string name = "User"; std::array<float, 128> cents {}; };
inline std::string tuningName(int t) {
    if (t < 2) return "User " + std::to_string(t + 1);
    t -= 2; if (t == 0) return "Equal temp";
    static const char* const f[] = { "Pure maj ", "Pure min ", "Mean tone ", "Pythag " };
    if (t <= 48) return f[(t - 1) / 12] + std::string(kKeyNames[(t - 1 + ((t - 1) / 12 == 1 ? 9 : 0)) % 12]);
    static const char* const s[] = { "Werckmeist", "Kirnberger", "Vallotti", "1/4 shift", "1/4 tone", "1/8 tone", "JustAdjust", "Big Chord", "Log Equal", "1/4 ToneLo", "Harmonic A", "Reverse", "Far East", "Blue", "Question-1" };
    return s[std::min(t, 63) - 49];
}
inline std::array<float, 128> tuningCents(int t) {
    std::array<float, 128> c {}; t -= 2; if (t <= 0) return c;
    static const float scale[][12] = {
        { 0, 70.67f, 203.91f, 315.64f, 386.31f, 498.04f, 568.72f, 701.96f, 772.63f, 884.36f, 1017.6f, 1088.27f },   // pure major
        { 0, 111.73f, 203.91f, 315.64f, 386.31f, 498.04f, 590.22f, 701.96f, 813.69f, 884.36f, 1017.6f, 1088.27f },  // pure minor
        { 0, 76.05f, 193.16f, 310.26f, 386.31f, 503.42f, 579.47f, 696.58f, 772.63f, 889.74f, 1006.84f, 1082.89f },  // mean tone
        { 0, 113.69f, 203.91f, 294.13f, 407.82f, 498.04f, 611.73f, 701.96f, 815.64f, 905.87f, 996.09f, 1109.78f },  // Pythagorean
        { 0, 90.22f, 192.18f, 294.13f, 390.22f, 498.04f, 588.27f, 696.09f, 792.18f, 888.27f, 996.09f, 1092.18f },   // Werckmeister III
        { 0, 90.22f, 193.16f, 294.13f, 386.31f, 498.04f, 590.22f, 696.58f, 792.18f, 889.74f, 996.09f, 1088.27f },   // Kirnberger III
        { 0, 94.13f, 196.09f, 298.04f, 392.18f, 501.96f, 592.18f, 698.04f, 796.09f, 894.13f, 1000, 1090.22f } };    // Vallotti
    for (int n = 0; n < 128; ++n) {
        const auto from = [&](int kind, int root) { const int k = ((n - root) % 12 + 12) % 12; return scale[kind][k] - 100.f * (float) k; };
        float x = 0;
        if (t <= 48) x = from((t - 1) / 12, (t - 1 + ((t - 1) / 12 == 1 ? 9 : 0)) % 12); else if (t <= 51) x = from(4 + t - 49, 0);
        else {
            static const int whiteNo[12] = { 0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6 }, blackNo[12] = { 0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4 }; static const bool black[12] = { false, true, false, true, false, false, true, false, true, false, true, false };
            const int k = n % 12, o = n / 12, key = 100 * n; const int run = black[k] ? (o - 1) * 5 + blackNo[k] : (o - 1) * 7 + whiteNo[k];    // keys of one colour, counted up
            const auto harmonics = [&](int count, float base) { return base + 1200 * std::log2((float) std::max(1, count)) - (float) key; };
            switch (t) {
                case 52: x = 50; break; case 53: x = (float) (n - 60) * -50; break; case 54: x = (float) (n - 60) * -75; break;
                case 55: x = (float) ((n * 7) % 5) - 2; break;                                                          // small adjustments, ours
                case 56: x = -1200 * std::floor((float) (n - 36) / 8); break;                                           // an octave down every eight keys
                case 57: x = 1200 * std::log2(std::max(.05f, 1 + (float) (n - 60) / 60)) * .58f - (float) (n - 60) * 10; break;
                case 58: x = (float) (n - 60) * -50 - 2400; break; case 59: x = black[k] ? harmonics(run - 4, 4000) : harmonics(run - 5, 3300); break;
                case 60: x = (float) (120 - 2 * n) * 100; break;
                case 61: { static const float e[12] = { 0, 0, 200, 200, 400, 700, 500, 900, 700, 900, 1000, 1200 }; x = e[k] - 100.f * (float) k; break; }
                case 62: { static const float e[12] = { 0, 50, 300, 350, 500, 600, 650, 700, 750, 1000, 1050, 1200 }; x = e[k] - 100.f * (float) k; break; }
                default: x = (float) (black[k] ? 100 * run + 100 : 100 * run) + (float) 3600 - (float) key; break;
            }
        }
        c[(size_t) n] = x;
    }
    return c;
}

// The names of the 267 preset waves: 1-155 of the SY99, 156-267 the SY77's 112. The sounds under them are our own (Waves.h).
constexpr int kPresetWaves = 267, kSy77First = 155;
inline const char* const kWaveNames[kPresetWaves] = {
    "Piano", "Trumpet", "Mute Tp 1", "Mute Tp 2", "Horn", "Flugel", "Trombone", "Tuba", "Brass", "BrsFall", "Tenor 1", "Tenor 2",
    "Alto sax", "Baritone", "Soprano", "Tenors", "Flute", "Clarinet", "Piccolo", "Reed Wv", "Bassoon", "Recorder", "MtReedWv", "PanFlute",
    "Violin", "Cello", "ContraBs", "Pizz", "SzctPizz", "Strings 1", "Strings 2", "StringsL", "StringsR", "Organ 1", "Organ 2", "E.P Wv1",
    "E.P Wv2", "Clavi 1", "Clavi 2", "Celesta", "Harpsi", "Pipe Wv", "Anlg Brs1", "Anlg Brs2", "Anlg Brs3", "Pad 1", "Pad 2", "AnlgBass",
    "FrtsSyn", "Chorus", "Chorus L", "Chorus R", "Itopia", "Choir", "OohChoir", "Vibe", "Marimba", "Tubular", "Xylophon", "Glocken",
    "SteelDrm", "HandBell", "Shamisen", "Koto", "Harp", "Sitar", "E.Bass 1", "E.Bass 2", "E.Bass 3", "ThmpBass", "SlapBass", "Fretless",
    "WoodBass", "QtrSteel", "GtrNylon", "12String", "Eg Sngl", "Eg Humbk", "Eg Harm1", "Eg Harm2", "Eg Mute", "Eg Comp", "Eg Dist", "Eg Pluck1",
    "Eg Pluck2", "BD1", "BD2", "BD3", "BD4", "BD5", "BD6", "BD7", "BD8", "SD 1", "SD 2", "SD 3",
    "SD 4", "SD 5", "SD 6", "SD 7", "SD 8", "SD 9", "SD Side", "Tom 1", "Tom 2", "Tom 3", "Tom 4", "Tom 5",
    "Tom 6", "HH Foot", "HH light", "HH mid", "HH heavy", "HH open", "HHclAnlg", "HHopAnlg", "Crash", "Ride", "Choke", "Claps 1",
    "Claps 2", "Cowbell 1", "Cowbell 2", "Tambrn", "Shaker", "FngrSnap", "AnlgPerc", "NoisePrc", "Scratch", "Agogo", "Berimbau", "Bongo",
    "Cabassa", "CgaHi", "CgaHiSlp", "Cga Lo", "CgaLoSlp", "Clave", "Guiro 1", "Guiro 2", "Maracas", "SD Roll", "Tabla Hi", "Tabla Lo",
    "Temple", "Timbale 1", "Timbale 2", "Timpani", "Whistle", "BellTree", "BD Wv", "SD Wv", "Toms Wv", "Cymbal Wv", "Drum Wv", "Piano",
    "Trumpet", "Mute Tp", "Horn", "Flugel", "Trombone", "Brass", "Flute", "Clarinet", "Tenor Sax", "Alto Sax", "GtrSteel", "Eg Sngl",
    "Eg Humbk", "Eg Harmo", "Eg Mute", "E.Bass", "Thumping", "Popping", "Fretless", "Wood Bass", "Shamisen", "Koto", "Violin", "Pizz",
    "Strings", "AnlgBass", "Anlg Brs", "Chorus", "Itopia", "Vib", "Marimba", "Tubular", "Cele Wv", "HarpsiWv", "E.P Wv", "Pipe Wv",
    "Organ Wv", "Tuba Wv", "Picco Wv", "S.Sax Wv", "Basson Wv", "Reco Wv", "MuteTpWv", "Gut Wv", "12Str Wv", "Bass Wv", "Cello Wv", "ContraWv",
    "Xylo Wv", "Glock Wv", "Harp Wv", "Sitar Wv", "StlDrmWv", "MtReedWv", "Oh Attack", "Anlg Saw1", "Anlg Saw2", "Digital 1", "Digital 2", "Digital 3",
    "Pulse 10", "Pulse 25", "Pulse 50", "Tri", "Piano Np", "E.P Np", "Vibe NP", "Dmp Piano", "Bottle1", "Bottle 2", "Bottle 3", "Tube",
    "Vocal Ga", "Vocal Ba", "Sax Trans", "Bow Trans", "Bulb", "Tear", "Bamboo", "Cup Echo", "Digi Atk", "Temp Ra", "Giri", "Water",
    "Steam", "Narrow", "Airy", "Styroll", "Noise", "Bell Mix", "Haaa", "BD1", "BD2", "BD3", "BD4", "SD1",
    "SD2", "SD3", "SD roll", "Rim", "Tom 1", "Tom 2", "HHclosed", "HH Open", "Crash", "Ride", "Claps", "Cowbell",
    "Tambrn", "Shaker", "Anlg Perc" };
} // namespace kg
