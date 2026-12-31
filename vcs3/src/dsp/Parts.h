#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>
#include "Tables.h"

// Building blocks for the VCS 3 circuits. All voltages in volts, currents in amperes, times in seconds.
// Component names (R178, Q59 ...) are those of the EMS drawings VCS3/CCT 2 to 11.
namespace vcs {

inline constexpr double kVt = 0.02586;                 // 27 degrees C, as in the simulations
inline constexpr double kPi = 3.14159265358979323846;

// tanh to about 1e-4, by continued fraction
inline double quickTanh(double x) { if (x > 4.97) return 1; if (x < -4.97) return -1; const double y = x * x; return x * (135135 + y * (17325 + y * (378 + y))) / (135135 + y * (62370 + y * (3150 + y * 28))); }

// Rotary "log" pot: 12 % of the track at half turn.
inline double logTaper(double knob) { const double x = std::clamp(knob / 10, 0.0, 1.0); return (std::pow(53.8, x) - 1) / 52.8; }

// A curve given at even steps. average(a, b) is its exact mean between two inputs, which keeps sharp folds free of aliasing.
class Curve {
public:
    template <size_t N> Curve(const double (&y)[N], double x0, double dx) : f(y, y + N), start(x0), step(dx) {
        area.resize(N, 0.0); for (size_t i = 1; i < N; ++i) area[i] = area[i - 1] + 0.5 * (f[i] + f[i - 1]) * step;
    }
    double at(double x) const {
        const double p = (x - start) / step; if (p <= 0) return f.front(); if (p >= (double) f.size() - 1) return f.back();
        const auto i = (size_t) p; return f[i] + (f[i + 1] - f[i]) * (p - (double) i);
    }
    double slope(double x) const {
        const double p = (x - start) / step; if (p <= 0 || p >= (double) f.size() - 1) return 0;
        const auto i = (size_t) p; return (f[i + 1] - f[i]) / step;
    }
    double average(double a, double b) const { return std::abs(b - a) < 1e-4 ? at(0.5 * (a + b)) : (integral(b) - integral(a)) / (b - a); }
private:
    double integral(double x) const {
        const double p = (x - start) / step; if (p <= 0) return f.front() * (x - start);
        if (p >= (double) f.size() - 1) return area.back() + f.back() * (x - start - step * (double) (f.size() - 1));
        const auto i = (size_t) p; const double u = p - (double) i; return area[i] + step * u * (f[i] + 0.5 * u * (f[i + 1] - f[i]));
    }
    std::vector<double> f, area; double start, step;
};

struct HighPass { double k = 0, s = 0; void set(double tau, double dt) { k = dt / (tau + dt); } double operator()(double x) { s += k * (x - s); return x - s; } };
struct LowPass  { double k = 1, s = 0; void set(double tau, double dt) { k = dt / (tau + dt); } double operator()(double x) { s += k * (x - s); return s; } };

struct Noise {                                          // gaussian, unit variance
    uint32_t a; explicit Noise(uint32_t seed = 1) : a(seed * 2654435761u | 1u) {}
    double flat() { a ^= a << 13; a ^= a >> 17; a ^= a << 5; return (double) a / 4294967296.0; }
    double operator()() { double s = 0; for (int i = 0; i < 6; ++i) s += flat(); return (s - 3) * 1.41421356; }
};

// Anti-log converter (Q59 to Q63 and their copies): the second transistor of the pair carries ref * exp(-v / Vt),
// until the tail resistor has no more current to give.
inline double antilog(double ref, double v, double tail) { const double e = std::exp(std::clamp(-v / kVt, -40.0, 40.0)), i = ref * e; return i + ref < tail ? i : tail * e / (1 + e); }

// The oscillator core: a capacitor charged by the converter, discharged by a transistor once it reaches the upper threshold.
struct Ramp {
    double low = 0, high = 1, cap = 1e-9, fall = 1e6;   // thresholds, C, discharge rate in V/s
    double v = 0; bool falling = false;
    void reset() { v = low; falling = false; }
    // Calls segment(from, to, share of the step) for every straight piece of the wave.
    template <class F> void step(double current, double dt, F&& segment) {
        double left = dt; const double up = current / cap;
        for (int guard = 0; left > 0 && guard < 16; ++guard) {
            const double from = v; double t;
            if (falling) { t = std::max(0.0, (v - low) / fall); if (t <= left) { v = low; falling = false; } else { t = left; v -= fall * left; } }
            else         { t = std::max(0.0, (high - v) / up);  if (t <= left) { v = high; falling = true; } else { t = left; v += up * left; } }
            segment(from, v, t / dt); left -= t;
        }
    }
    double period(double current) const { return (high - low) * (cap / current + 1 / fall); }
    double currentFor(double hz) const { return cap * (high - low) / (1 / hz - (high - low) / fall); }
};

// The passive tone control used twice for the outputs and once, slightly rearranged, for the noise:
// a treble path (C to the output) and a bass path (C to ground) with a 10k pot whose slider is grounded.
class Tone {
public:
    // knob 0 = low, 5 = flat, 10 = high. load: resistance from the output to ground.
    void set(double knob, bool noise, double load, double dt) {
        const double g = 1 / 2700.0, c = 2 * 47e-9 / dt, x = std::clamp(knob / 10, 0.0, 1.0);
        const double treble = 1 / (10e3 * x + 1), bass = 1 / (10e3 * (1 - x) + 1), drive = noise ? 1.0 : 0.96;
        // nodes: 0 treble, 1 bass, 2 output
        double m[3][3] = { { g + treble + c, 0, -c }, { 0, 2 * g + bass + c, -g }, { -c, -g, g + c + 1 / load } }, inv[3][3];
        invert(m, inv);
        for (int i = 0; i < 3; ++i) { in[i] = (inv[i][0] + inv[i][1]) * g * drive; h1[i] = inv[i][0] - inv[i][2]; h2[i] = inv[i][1]; } cap = c;
    }
    double operator()(double x) {
        double n[3]; for (int i = 0; i < 3; ++i) n[i] = in[i] * x + h1[i] * s1 + h2[i] * s2;
        s1 = 2 * cap * (n[0] - n[2]) - s1; s2 = 2 * cap * n[1] - s2; return n[2];
    }
    void reset() { s1 = s2 = 0; }
private:
    static void invert(const double (&a)[3][3], double (&o)[3][3]) {
        const double d = a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
        for (int i = 0; i < 3; ++i) for (int j = 0; j < 3; ++j) { const int p = (j + 1) % 3, q = (j + 2) % 3, r = (i + 1) % 3, s = (i + 2) % 3; o[i][j] = (a[p][r] * a[q][s] - a[p][s] * a[q][r]) / d; }
    }
    double in[3] {}, h1[3] {}, h2[3] {}, cap = 0, s1 = 0, s2 = 0;
};

// Triode-region junction FET used as a variable resistor: drain current for a voltage v across it.
inline double fet(double beta, double over, double v) { if (over <= 0) return 0; return 2 * beta * (v < over ? over * v - 0.5 * v * v : 0.5 * over * over); }

// Spring line. Two springs, each a loop of delay and dispersion, driven with constant current as Q8 and IC1 do.
class Springs {
public:
    void prepare(double rate) {
        const double length[2] = { 0.0331, 0.0407 };
        for (int i = 0; i < 2; ++i) {
            auto& s = spring[i]; s.stretch = std::max(1, (int) std::floor(rate / 2 / 4300)); s.delay.assign((size_t) (length[i] * rate) + 1, 0.0);
            for (auto& a : s.ap) a.fill(0);
            s.at = 0; s.ring = 0; s.damp.set(1 / (2 * kPi * 5200), 1 / rate); s.dc.set(1 / (2 * kPi * 70), 1 / rate); s.back = 0;
        }
        for (auto& f : top) f.set(1 / (2 * kPi * 4300), 1 / rate);
    }
    double operator()(double x) {
        double out = 0;
        for (int i = 0; i < 2; ++i) {
            auto& s = spring[i]; double y = s.delay[s.at]; s.delay[s.at] = x - s.back; if (++s.at >= s.delay.size()) s.at = 0;
            const int now = s.ring, old = (now - s.stretch) & 15; double prev = s.ap[0][(size_t) old]; s.ap[0][(size_t) now] = y;
            for (size_t k = 0; k < kStages; ++k) { const double tail = s.ap[k + 1][(size_t) old]; const double o = 0.62 * (y - tail) + prev; prev = tail; s.ap[k + 1][(size_t) now] = o; y = o; }
            s.ring = (now + 1) & 15; y = s.dc(s.damp(y)); s.back = 0.885 * y; out += y * (i ? 0.9 : 1.0);
        }
        return top[1](top[0](out)) * 0.6;
    }
private:
    static constexpr size_t kStages = 36;
    struct Spring { std::vector<double> delay; size_t at = 0; std::array<std::array<double, 16>, kStages + 1> ap {}; int ring = 0, stretch = 5; LowPass damp; HighPass dc; double back = 0; } spring[2];
    LowPass top[2];
};

// Linear-phase filter that brings the oversampled signal back to the host rate, and the host's input up.
class Resampler {
public:
    void prepare(int factor) {
        n = factor; const int taps = 54 * n; h.assign((size_t) taps, 0.0); double sum = 0;
        auto bessel = [](double x) { double s = 1, t = 1; for (int k = 1; k < 30; ++k) { t *= x / 2 / k; s += t * t; } return s; };
        for (int i = 0; i < taps; ++i) { const double t = i - (taps - 1) / 2.0, w = 2 * t / (taps - 1), x = 2 * 0.5 / n * 0.955; const double sinc = std::abs(t) < 1e-9 ? x : std::sin(kPi * x * t) / (kPi * t); h[(size_t) i] = sinc * bessel(7.5 * std::sqrt(std::max(0.0, 1 - w * w))) / bessel(7.5); sum += h[(size_t) i]; }
        for (auto& v : h) v /= sum;
        for (auto& l : line) l.assign((size_t) taps * 2, 0.0);
        up.assign(108, 0.0); at = 0; upAt = 0;
    }
    int latency() const { return 27; }
    void push(double l, double r) { const auto t = h.size(); line[0][at] = line[0][at + t] = l; line[1][at] = line[1][at + t] = r; if (++at >= t) at = 0; }
    double take(int side) const { const double* p = line[side].data() + at; double s = 0; for (size_t i = 0; i < h.size(); ++i) s += p[i] * h[i]; return s; }
    void feed(double x) { up[(size_t) upAt] = up[(size_t) upAt + 54] = x; if (++upAt >= 54) upAt = 0; if (std::abs(x) > 1e-9) loud = 60; else if (loud) --loud; }
    double read(int phase) const { if (!loud) return 0; const double* p = up.data() + upAt; double s = 0; for (int i = 0; i < 54; ++i) s += p[53 - i] * h[(size_t) (i * n + phase)]; return s * n; }
private:
    int n = 4, upAt = 0, loud = 0; size_t at = 0; std::vector<double> h, line[2], up;
};
}
