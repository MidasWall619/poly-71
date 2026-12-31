// RECORD/PLAYBACK: four tracks of key presses, counted in beats, that play while more are added.
#pragma once
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>
#include <algorithm>
namespace ads {
struct Keypress { double beat = 0; uint8_t manual = 0, note = 60; bool on = true; float velocity = 1; };
class Recorder {
public:
    enum State { Stopped, Playing, Paused, Armed, Recording }; static constexpr int kTracks = 4; static constexpr size_t kMost = 8192;
    std::array<std::vector<Keypress>, kTracks> track; std::array<bool, kTracks> mute {}; double length = 0; int into = 0; bool repeat = false; int meter = 4; State state = Stopped; double at = 0;
    Recorder() { for (auto& t : track) t.reserve(kMost); }
    bool runs() const { return state == Playing || state == Recording; }
    bool empty() const { for (auto& t : track) if (!t.empty()) return false; return true; }
    template <class F> void play(F&& send) { quiet(send); at = state == Paused ? at : 0; state = empty() ? Stopped : Playing; }
    template <class F> void pause(F&& send) { if (state == Paused) state = Playing; else if (state == Playing) { quiet(send); state = Paused; } }
    // Waits for the first key when there is nothing to play along with.
    template <class F> void record(F&& send) { quiet(send); track[(size_t) into].clear(); at = 0; mute[(size_t) into] = false; if (empty()) { length = 0; state = Armed; } else state = Recording; }
    template <class F> void stop(F&& send) {
        if (state == Recording) { auto& t = track[(size_t) into]; for (int m = 0; m < 2; ++m) for (int n = 0; n < 128; ++n) if (open(t, m, n)) add({ at, (uint8_t) m, (uint8_t) n, false, 0 }); if (!t.empty() && at > length) length = std::max(1., std::ceil(at / meter - .06)) * meter; }
        quiet(send); state = Stopped; at = 0;
    }
    void erase() { track[(size_t) into].clear(); if (empty()) length = 0; }
    void bounce() { std::vector<Keypress> all; all.reserve(kMost); for (int i = 0; i < kTracks; ++i) { if (!mute[(size_t) i]) for (auto& p : track[(size_t) i]) if (all.size() < kMost) all.push_back(p); } std::stable_sort(all.begin(), all.end(), [](auto& a, auto& b) { return a.beat < b.beat; }); for (auto& t : track) t.clear(); track[0] = std::move(all); mute = {}; }
    void key(int manual, int note, bool on, float velocity) { if (state == Armed && on) { state = Recording; at = 0; } if (state == Recording) add({ at, (uint8_t) manual, (uint8_t) note, on, velocity }); }
    // Moves on by this many beats; send(manual, note, on, velocity).
    template <class F> void run(double beats, F&& send) {
        if (!runs()) return; const double from = at; at += beats; const bool wrap = length > 0 && at >= length && (repeat || state == Playing); span(from, wrap ? length : at, send);
        if (wrap) { if (!repeat) { stop(send); return; } if (state == Recording) { auto& t = track[(size_t) into]; for (int m = 0; m < 2; ++m) for (int n = 0; n < 128; ++n) if (open(t, m, n)) add({ length - 1e-6, (uint8_t) m, (uint8_t) n, false, 0 }); } quiet(send); at -= length; span(0, at, send); }
    }
private:
    static bool open(const std::vector<Keypress>& t, int m, int n) { bool on = false; for (auto& p : t) if (p.manual == m && p.note == n) on = p.on; return on; }
    void add(const Keypress& p) { auto& t = track[(size_t) into]; if (t.size() < kMost) t.push_back(p); }
    template <class F> void span(double a, double b, F& send) { for (int i = 0; i < kTracks; ++i) if (!mute[(size_t) i] && !(state == Recording && i == into)) for (auto& p : track[(size_t) i]) if (p.beat >= a && p.beat < b) { sounding[p.manual][p.note] = p.on; send(p.manual, p.note, p.on, p.velocity); } }
    template <class F> void quiet(F& send) { for (int m = 0; m < 2; ++m) for (int n = 0; n < 128; ++n) if (sounding[m][n]) { sounding[m][n] = false; send(m, n, false, 0.f); } }
    bool sounding[2][128] {};
};
}
