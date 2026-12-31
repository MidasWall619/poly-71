// The added 16-step sequencer: pattern storage, timing and conversion from notes. No JUCE in here.
#pragma once
#include "Rhythms.h"
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <vector>

namespace rk {

enum Row { rSnare, rSmall, rMid, rBig, rKick, rCymbal, rClosed, rOpen, kRows };
constexpr int kSteps = 16, kSlots = 4;
inline constexpr int kRowNote[kRows] = {38, 50, 47, 43, 36, 49, 42, 46};   // General MIDI drum notes
inline int rowForNote(int n) {
    switch (n) {
        case 35: case 36: return rKick;
        case 37: case 38: case 39: case 40: return rSnare;
        case 41: case 43: return rBig;
        case 45: case 47: return rMid;
        case 48: case 50: return rSmall;
        case 42: case 44: return rClosed;
        case 46: return rOpen;
        case 49: case 51: case 52: case 53: case 55: case 57: case 59: return rCymbal;
        default: return -1;
    }
}
inline constexpr int kRates = 5;
inline constexpr double kRateBeats[kRates] = {.5, 1.0 / 3, .25, 1.0 / 6, .125};      // 1/8, 1/8T, 1/16, 1/16T, 1/32

// Written by the editor, read by the audio thread, one small atomic at a time.
struct Pattern {
    std::array<std::array<std::atomic<uint8_t>, kSteps>, kRows> vel{};
    std::atomic<int> length{kSteps}, rate{2};
    double stepBeats() const { return kRateBeats[std::clamp(rate.load(), 0, kRates - 1)]; }
    int steps() const { return std::clamp(length.load(), 1, kSteps); }
    double beats() const { return steps() * stepBeats(); }
    bool empty() const { for (auto& r : vel) for (auto& v : r) if (v.load()) return false; return true; }
    void clear() { for (auto& r : vel) for (auto& v : r) v = 0; }
};
using Bank = std::array<Pattern, kSlots>;

// Swing delays every second step by up to half a step (0 = straight, 1 = the off-beat step arrives half a step late).
inline double stepTime(int step, double stepBeats, double swing) { return (step + (step & 1 ? .5 * swing : 0.0)) * stepBeats; }

// Calls fn(slot, step, beatOffset) for every step of slots first..first+count-1, played in a loop, that falls in [b0, b1).
template <class F> void scanBank(const Bank& bank, int first, int count, double swing, double b0, double b1, F&& fn) {
    double total = 0;
    for (int i = 0; i < count; ++i) total += bank[(size_t)(first + i)].beats();
    if (total <= 0 || b1 <= b0) return;
    const double c0 = std::floor(b0 / total) - 1, c1 = std::floor(b1 / total);
    for (double c = c0; c <= c1; ++c) {
        double at = c * total;
        for (int i = 0; i < count; ++i) {
            const auto& p = bank[(size_t)(first + i)]; const double d = p.stepBeats();
            for (int s = 0; s < p.steps(); ++s) { const double t = at + stepTime(s, d, swing); if (t >= b0 && t < b1) fn(first + i, s, t - b0); }
            at += p.beats();
        }
    }
}
template <class F> void scanRhythm(const Rhythm& r, double b0, double b1, F&& fn) {
    const double d = 1.0 / r.stepsPerBeat; const int n = r.length();
    for (double k = std::ceil(b0 / d); k * d < b1; ++k) { const int s = (int)(k - std::floor(k / n) * n); fn(s, std::max(0.0, k * d - b0)); }
}

// ---- Notes to patterns ---------------------------------------------------------------------------------------------------
struct Note { double beat; int row, velocity; };
// Chooses the step size that fits best, then fills up to four slots from `first`. Returns the number of slots used.
inline int notesToBank(const std::vector<Note>& notes, double lengthBeats, Bank& bank, int first) {
    if (notes.empty()) return 0;
    int best = 2; double bestErr = 1e9;
    for (int r : {2, 1, 3, 4, 0}) {                      // 1/16 wins ties; finer grids must earn their place
        const double d = kRateBeats[r]; double e = 0;
        for (auto& n : notes) { const double x = n.beat / d; e += std::abs(x - std::round(x)) * d; }
        e = e / (double)notes.size() + (r == 2 ? 0 : r == 0 ? .02 : .006);
        if (e < bestErr - 1e-9) { bestErr = e; best = r; }
    }
    const double d = kRateBeats[best]; const int perSlot = (best == 1 || best == 3) ? 12 : 16;
    double last = 0; for (auto& n : notes) last = std::max(last, n.beat);
    const int steps = std::max((int)std::lround(last / d) + 1, (int)std::ceil(lengthBeats / d - .01));
    const int used = std::clamp((steps + perSlot - 1) / perSlot, 1, kSlots - first);
    for (int i = 0; i < used; ++i) {
        auto& p = bank[(size_t)(first + i)]; p.clear(); p.rate = best;
        const int left = steps - i * perSlot; p.length = std::clamp(left, 1, perSlot);
    }
    for (auto& n : notes) {
        const int s = (int)std::lround(n.beat / d), slot = s / perSlot;
        if (s < 0 || slot >= used || n.row < 0) continue;
        auto& v = bank[(size_t)(first + slot)].vel[(size_t)n.row][(size_t)(s % perSlot)];
        v = (uint8_t)std::max<int>(v.load(), std::clamp(n.velocity, 1, 127));
    }
    return used;
}
inline std::vector<Note> rhythmNotes(const Rhythm& r, int velocity) {
    std::vector<Note> out;
    for (int s = 0; s < r.length(); ++s) for (int v = 0; v < 7; ++v) {
        const char c = r.at(v, s); if (c != '.') out.push_back({(double)s / r.stepsPerBeat, c == 'o' ? (int)rOpen : v, velocity});
    }
    return out;
}
// A factory rhythm keeps its own step size, one bar in each slot (the waltz: two bars of six steps in each).
inline int rhythmToBank(const Rhythm& r, Bank& bank, int first) {
    const int bar = r.stepsPerBeat * r.beatsPerBar, per = bar <= 8 ? 2 * bar : bar, used = std::min(r.length() / per, kSlots - first);
    for (int i = 0; i < used; ++i) { auto& p = bank[(size_t)(first + i)]; p.clear(); p.length = per; p.rate = r.stepsPerBeat == 4 ? 2 : r.stepsPerBeat == 3 ? 1 : 0; }
    for (auto& n : rhythmNotes(r, 100)) { const int s = (int)std::lround(n.beat * r.stepsPerBeat); if (s / per < used) bank[(size_t)(first + s / per)].vel[(size_t)n.row][(size_t)(s % per)] = (uint8_t)n.velocity; }
    return used;
}
} // namespace rk
