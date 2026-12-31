// The digital oscillators, in whole numbers. From the ADS 100 spec sheet: 35.2 kHz, a 16-bit waveform table, 24-bit loudness and
// 32-bit pitch arithmetic; loudness moves 90 dB in 3 ms at the most and 192 s at the least, pitch 566 kHz/s and 4.3 Hz/s.
#pragma once
#include "Guesses.h"
#include "Sound.h"
namespace ads {
constexpr double kRate = 35200;
constexpr int kFull = 6758400;                               // full loudness: 192 seconds of the slowest step at 35.2 kHz (23 bits)
constexpr int kMaxAmpStep = 65536;                           // 16-bit speeds: 2.9 ms at the fastest
constexpr int kHz = 8192;                                    // pitch is counted in 1/8192 Hz: the slowest step, once a sample, is 4.3 Hz/s
constexpr int kMaxHzStep = 131072;                           // 17-bit speeds: 563 kHz/s at the fastest
constexpr int kTopHz = 17600 * kHz;

struct Tables {
    static constexpr int bits = 14; std::array<std::array<int16_t, (1 << bits) + 1>, kWaves> t;
    Tables() {
        const int n = 1 << bits; for (int i = 0; i <= n; ++i) {
            const double x = (double) (i % n) / n; auto put = [&](int w, double v) { t[(size_t) w][(size_t) i] = (int16_t) std::lround(32767 * v); };
            put(Sine, std::sin(2 * 3.14159265358979323846 * x)); put(Triangle, x < .25 ? 4 * x : x < .75 ? 2 - 4 * x : 4 * x - 4); put(Saw, x < .5 ? 2 * x : 2 * x - 2);
            put(Square, x < .5 ? 1 : -1); put(Pulse, x < guess::kPulseWidth ? 1 : -1); put(Noise, 0);
        }
    }
    static const Tables& get() { static const Tables x; return x; }
};

// One loudness or pitch register: a value, a goal and a step. The control processor hands it the next point when the time is up.
struct Ramp {
    int value = 0, goal = 0, step = 0;
    void go(int to, int samples, int maxStep) { goal = to; const int64_t far = std::abs((int64_t) to - value); step = far == 0 ? 0 : (int) std::clamp<int64_t>((far + samples / 2) / std::max(1, samples), 1, maxStep); }
    int next() { if (value < goal) value = std::min(goal, value + step); else if (value > goal) value = std::max(goal, value - step); return value; }
};
// Walks through the sixteen points.
struct Walker {
    enum Stage { Wait, Run, Held, Done }; Stage stage = Done; int at = 0, left = 0; bool released = false;
};
struct Run {
    uint32_t phase = 0, noiseStep = 0, seed = 1; int16_t out = 0, noise = 0; Ramp amp, hz; Walker a, f; uint32_t lastInc = 0; double scale = 1; double base = 440;
};
}
