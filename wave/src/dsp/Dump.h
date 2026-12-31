// Programs from an owner's own PPG Wave 2.2 or 2.3: a SysEx dump (system V8), a memory image, or a recording of a data
// cassette. Nothing of PPG's is in here, only how the bytes are arranged. The arrangement was checked on a real cassette
// against the list of programs in the owner's manual.
#pragma once
#include "Program.h"
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <vector>

namespace wave {
constexpr size_t kDumpBytes = 5120;                          // 100 programs of 51 bytes, and 20 bytes to spare
using Bytes = std::vector<uint8_t>;

// One program: table 5 bits, keyboard mode 4, split 6, then 196 bits for each group. The lowest bit comes first.
struct Field { int id, bits, times; };
constexpr int kNone = -1, kSem = 1000;
inline const std::vector<Field>& groupFields() {
    static const std::vector<Field> f { { LfoRate, 5, 2 }, { WavesOsc, 6, 1 }, { Cutoff, 6, 1 }, { Env1Vcf, 5, 2 }, { Env1Waves, 5, 2 }, { Emphasis, 4, 4 }, { Env2Loud, 5, 2 }, { A1, 4, 4 }, { A2, 4, 4 }, { D1, 5, 2 }, { D2, 5, 2 }, { S1, 6, 1 }, { S2, 6, 1 }, { R1, 5, 2 }, { R2, 5, 2 },
        { LfoDelay, 4, 4 }, { A3, 4, 4 }, { LfoShape, 2, 16 }, { D3, 5, 2 }, { ModDepth, 5, 2 }, { Att3, 5, 2 }, { WavesSub, 6, 1 },
        { VL, 1, 1 }, { VF, 1, 1 }, { TF, 1, 1 }, { MW, 1, 1 }, { TW, 1, 1 }, { UW, 1, 1 }, { kNone, 1, 1 }, { MS, 1, 1 }, { MO, 1, 1 }, { MF, 1, 1 }, { ML, 1, 1 }, { kNone, 1, 1 }, { TL, 1, 1 }, { TM, 1, 1 }, { EO, 1, 1 }, { ES, 1, 1 },
        { KF, 3, 1 }, { KL, 3, 1 }, { KW, 3, 1 }, { Detu, 3, 1 }, { SW, 2, 1 }, { BD, 3, 1 }, { BI, 2, 1 }, { kSem, 6, 1 }, { kSem + 1, 6, 1 }, { kSem + 2, 6, 1 }, { kSem + 3, 6, 1 }, { kSem + 4, 6, 1 }, { kSem + 5, 6, 1 }, { kSem + 6, 6, 1 }, { kSem + 7, 6, 1 }, { kNone, 6, 1 } };
    return f;
}
inline std::vector<Program> readPrograms(const Bytes& d) {
    std::vector<Program> out; if (d.size() != kDumpBytes) return out;
    int marks = 0; for (size_t i = 0x119f; i < kDumpBytes; i += 32) marks += d[i] == 0x55; const int count = marks > 2 ? 87 : 100;   // a 2.3 keeps its combinations behind program 86, each with this mark
    int odd = 0; for (int n = 0; n < count; ++n) for (int bit : { 15 + 113, 15 + 118, 211 + 113, 211 + 118 }) { const size_t at = (size_t) (n * 51 * 8 + bit); odd += d[at / 8] >> (at % 8) & 1; }
    if (odd > 20) return out;                                // these bits are never used; the first Wave 2 arranges its programs differently
    for (int n = 0; n < count; ++n) {
        size_t at = (size_t) n * 51 * 8; const auto take = [&](int bits) { int v = 0; for (int i = 0; i < bits; ++i, ++at) v |= (d[at / 8] >> (at % 8) & 1) << i; return v; };
        char name[24]; snprintf(name, sizeof name, "PPG %02d", n); Program p(name); p.s[TableNo] = take(5); p.s[Keyb] = std::min(8, take(4)); p.s[Split] = std::clamp(36 + take(6), 24, 96); int sem[2][8] {};
        for (size_t g = 0; g < 2; ++g) for (auto& f : groupFields()) { const int v = take(f.bits) * f.times; if (f.id >= kSem) sem[g][f.id - kSem] = v; else if (f.id >= 0) p.g[g][(size_t) f.id] = v; }
        // the machine calls 8 foot 12, we call it 24; group A tunes voices 1, 3, 5, 7 and group B the others
        const auto tune = [&](int a, int b) { for (size_t i = 0; i < 8; ++i) p.s[Sem1 + i] = std::min(60, sem[i & 1 ? b : a][i] + 12); };
        if (p.s[Keyb] > 0) { tune(0, 1); out.push_back(p); continue; }
        p.name += " A"; tune(0, 0); out.push_back(p); if (p.g[0] == p.g[1] && std::equal(sem[0], sem[0] + 8, sem[1])) continue;
        p.name.back() = 'B'; p.s[Sound] = 1; tune(1, 1); out.push_back(p);   // in mode 0 the groups are two sounds
    }
    return out;
}

// The 5120 bytes from a SysEx file, a cassette image or a memory image. Empty if it is none of them.
inline Bytes findPrograms(const uint8_t* d, size_t n) {
    const auto part = [&](const uint8_t* p) { return Bytes(p, p + kDumpBytes); };
    for (size_t i = 0; i + 4 < n; ++i) if (d[i] == 0xf0 && d[i + 1] == 0x29 && d[i + 2] == 0x01 && (d[i + 3] == 0x0d || d[i + 3] == 0x0b)) {
        Bytes b; const size_t skip = d[i + 3] == 0x0b ? 0x400 : 0; for (size_t k = i + 4; k + 1 < n && d[k] < 0x80 && d[k + 1] < 0x80 && b.size() < skip + kDumpBytes; k += 2) b.push_back((uint8_t) ((d[k] & 15) << 4 | (d[k + 1] & 15)));
        return b.size() == skip + kDumpBytes ? part(b.data() + skip) : Bytes();
    }
    if (n >= kDumpBytes + 5 && n <= kDumpBytes + 64 && d[0] == 0x04 && d[1] == 0 && d[2] == 0x17 && d[3] == 0xff) { uint8_t sum = 0; for (size_t i = 0; i < kDumpBytes; ++i) sum = (uint8_t) (sum + d[4 + i]); return sum == d[4 + kDumpBytes] ? part(d + 4) : Bytes(); }
    if (n == kDumpBytes) return part(d); if (n == 0x4000) return part(d + 0x400); return {};
}

// A data cassette: a long high tone, then bits as stretches of two tones an octave apart, in turn. A short stretch is 0
// and a long one 1: 2 or 8 periods of the low tone, 8 or 20 of the high. The long tone also tells the tape's speed.
inline Bytes readCassette(const std::vector<float>& x, double fs) {
    std::vector<double> edge; float mean = 0, peak = 0; const float k = (float) std::min(1.0, 1 / (fs * .001)); for (float v : x) peak = std::max(peak, std::abs(v)); if (peak <= 0) return {};
    const float gate = peak * .06f; bool high = false; float last = 0; for (size_t i = 0; i < x.size(); ++i) { mean += k * (x[i] - mean); const float v = x[i] - mean; if (high ? v < -gate : v > gate) { high = !high; const float to = high ? gate : -gate; edge.push_back((double) i - (std::abs(v - last) > 1e-9f ? std::clamp((v - to) / (v - last), 0.f, 1.f) : 0.f)); } last = v; }
    std::vector<double> gap; for (size_t i = 1; i < edge.size(); ++i) gap.push_back(edge[i] - edge[i - 1]);
    for (size_t i = 0; i + 4000 < gap.size();) {              // two thousand even periods are the tone
        const double period = (edge[i + 400] - edge[i]) / 200; size_t j = i; while (j + 2 < gap.size() && std::abs(edge[j + 2] - edge[j] - period) < period * .3) ++j;
        if (j - i < 4000 || period < fs / 9000 || period > fs / 1500) { i = std::max(j, i + 1) + 1; continue; }
        const double half = (edge[j] - edge[i]) / (double) (j - i); Bytes b; int bits = 0; unsigned v = 0; bool low = false; double run = 0; bool first = true;
        const auto stretch = [&] { if (first) { first = false; return; } v = v << 1 | (run / half > (low ? 20 : 28)); if (++bits == 8) { b.push_back((uint8_t) v); v = 0; bits = 0; } };
        for (size_t q = i; q < gap.size() && b.size() < kDumpBytes + 6; ++q) { const bool isLow = gap[q] > half * 1.5; if (isLow != low && !(q + 1 < gap.size() && (gap[q + 1] > half * 1.5) == low)) { stretch(); low = isLow; run = 0; } run += gap[q]; } stretch();
        const auto found = findPrograms(b.data(), b.size()); if (!found.empty()) return found; i = j + 1;
    }
    return {};
}
}
