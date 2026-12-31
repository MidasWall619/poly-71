#pragma once
#include "VoiceChip.h"
#include <array>
#include <string>
#include <vector>
// What a sound is made of, in the instrument's own data layout, so that voice
// data sent by a real MK1 or EX20 can be used as it is.
namespace ex20 {

using Wave = std::array<u8, 212>;

struct Layer {
    std::array<u8, 16> icb {};   // how the layer is played, routed and transposed
    std::array<u8, 10> vcf {};   // filter settings
    std::array<u8, 44> ampl {};  // loudness program
    std::array<u8, 32> freq {};  // pitch program
    Wave wave {};                // level, four waves, offsets

    int  dynamicsMode() const { return icb[5] & 15; }
    int  zone() const { return icb[5] >> 4 & 7; }
    bool fixedPitch() const { return icb[5] & 0x80; }
    int  transpose() const { return (int8_t) icb[7]; }
    int  detune() const { return (int8_t) icb[8]; }
    bool formant() const { return wave[0] & 0x80; }
};

struct Sound {
    std::string name = "INIT";
    std::vector<Layer> layers;
    float volume = 1;            // evens out our own sounds; 1 for loaded ones
};

// Key velocity as the main processor sees it. Three curves; the reciprocal of
// the result falls almost evenly, reaching full level at velocity 110.
inline int velocityCurve(int curve, int vel) {
    static const float c[3][5] = {
        { 10.5376f, -15.2028f, 11.1379f, -8.7407f, 3.2502f },
        { 35.4896f, -99.2064f, 144.6145f, -119.7685f, 39.8427f },
        { 71.7524f, -243.1123f, 364.1565f, -269.9915f, 78.1925f }
    };
    const float x = (float) std::clamp(vel, 0, 110) / 110.0f; const float* p = c[std::clamp(curve, 0, 2)];
    const float r = p[0] + x * (p[1] + x * (p[2] + x * (p[3] + x * p[4])));
    return std::clamp((int) std::lround(255.0f / std::max(1.0f, r)), 0, 255);
}

// Loudness of a layer for a velocity: shape in bits 0-1, and in bits 2-3 whether
// the layer sounds always, only for soft notes, or only for hard ones.
inline int layerDynamics(int mode, int v) {
    constexpr int split = 0x6e;
    const int shape = mode & 3, when = mode >> 2 & 3;
    if (when == 0) return v >> shape;
    if (shape == 0) {
        if (when == 3) return 255;
        const int d = (when == 1 ? 255 - v : v) - split;
        return std::clamp(d * 4, 0, 255);
    }
    int a = v;
    if (shape != 3) { const int d = (shape == 1 ? 0xf3 : 0xfc) - v; a = d <= 0 ? 255 : 255 - ((d * d + 128) >> 8); }
    if (when == 1) return a < split ? a : a == split ? 0 : 0;
    if (when == 2) return a > split ? a : 0;
    return a;
}

inline int zoneOfNote(int n) { return n <= 6 ? 3 : n <= 18 ? 4 : n <= 30 ? 5 : n <= 42 ? 6 : 7; }

// Period after detuning. The machine drops a carry on large detunes; kept.
inline int detuned(int period, int detune) {
    if (detune == 0) return period;
    const int d = std::abs(detune);
    u16 v = (u16) ((period * d >> 8) + 3); v >>= 1;
    v = (u16) ((v >> 9) << 8 | (v & 0xff) >> 1);
    return (detune > 0 ? period + v : period - v) & 0xfff;
}

// The loudness side of a voice: envelope converter value and the byte that opens the gate.
struct Loudness {
    Program prog; u16 level = 0, out = 0; u8 gate = 0; int boost = 0; bool active = false; int voiceNo = 0;

    void start(const u8* ampl, int keyByte, int dyn, u16 lvl, bool fixedRelease) {
        prog.load(ampl, 44, false); if (!fixedRelease && (prog.mem[1] & 0x80) && prog.mem[1] != 0xff) prog.mem[1] &= 0x7f;
        prog.begin(keyByte, dyn); level = lvl; boost = 0xf1; active = true;
    }
    void release(int dyn) { if (active && prog.hasRelease()) { prog.jumpTo(prog.mem[1], dyn); boost = 1; } }
    void kill() { active = false; out = 0; gate = 0; }
    void tick() {
        if (!active) { gate = 0; out = 0; return; }
        if (boost >= 0x10) boost -= 0x10;
        const u32 d = prog.tick();
        const u32 L = level >> 8;                       // the machine only ever uses the upper byte of the level
        out = (u16) ((d >> 8) * L + (((d >> 8) * L + (d & 255) * L + 0xff) >> 8));
        const int g = (out >> 8) + boost; const u32 w = std::min(g, 255) << 8 | (out & 255);
        if (w < 0x110) { kill(); gate = 0xff; return; }
        gate = (u8) ((w - 0x110) >> 8);
    }
};
}
