// Building blocks. Volts, amperes, seconds.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>
namespace nib {
constexpr double kPi = 3.14159265358979323846, kVt = 0.02586;

// tanh to about 1e-4, by continued fraction
inline double th(double x) { if (x > 4.97) return 1; if (x < -4.97) return -1; const double y = x * x; return x * (135135 + y * (17325 + y * (378 + y))) / (135135 + y * (62370 + y * (3150 + y * 28))); }
// An op-amp output: straight up to 85 % of the rail, then round into it.
inline double rail(double v, double r) { const double u = std::abs(v) / r; if (u < .85) return v; return std::copysign(r * (.85 + .15 * th((u - .85) / .15)), v); }

struct HighPass { double k = 0, s = 0; void set(double hz, double dt) { const double w = 2 * kPi * hz * dt; k = w / (1 + w); } double operator()(double x) { s += k * (x - s); return x - s; } };
struct LowPass { double k = 1, s = 0; void set(double hz, double dt) { const double w = 2 * kPi * hz * dt; k = hz * dt > .3 ? 1 : w / (1 + w); } double operator()(double x) { s += k * (x - s); return s; } };
struct AllPass { double a = 0, z = 0; void set(double hz, double dt) { const double t = std::tan(kPi * hz * dt); a = (t - 1) / (t + 1); } double operator()(double x) { const double y = a * x + z; z = x - a * y; return y; } };
struct Biquad { double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0, z1 = 0, z2 = 0;
    // (n0 + n1 s + n2 s^2) / (d0 + d1 s + d2 s^2)
    void set(double n0, double n1, double n2, double d0, double d1, double d2, double dt) { const double c = 2 / dt, q = 1 / (d0 + d1 * c + d2 * c * c); b0 = (n0 + n1 * c + n2 * c * c) * q; b1 = 2 * (n0 - n2 * c * c) * q; b2 = (n0 - n1 * c + n2 * c * c) * q; a1 = 2 * (d0 - d2 * c * c) * q; a2 = (d0 - d1 * c + d2 * c * c) * q; }
    double operator()(double x) { const double y = b0 * x + z1; z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y; return y; } };

// A transformer: no direct current, a top corner, and a core that runs out of iron. The stored flux grows with level and with low notes;
// past "core" the magnetising current rises steeply, which thins and bends the bass.
struct Transformer { double k = 0, flux = 0, core = 1; LowPass top;
    void set(double low, double high, double coreVolts, double dt) { k = 2 * kPi * low * dt; core = 1 / (coreVolts * coreVolts); top.set(high, dt); }
    double operator()(double x) { const double y = x - flux; flux += y * std::min(.5, k * std::min(40.0, 1 + flux * flux * core)); return top(y); } };

// A rectifier, tabulated with its series resistance and its leakage: current and slope for a voltage across it.
class Rectifier {
public:
    Rectifier(double is, double n, double rs, double leak) {
        for (int i = 0; i < kN; ++i) {
            const double v = kLow + i * kStep, a = n * kVt; double d = std::min(v, a * std::log(1 + std::max(v, 0.0) / (rs * is) + 1));
            for (int it = 0; it < 60; ++it) { const double e = std::exp(std::min(d / a, 60.0)), f = is * (e - 1) + (d - v) / rs, g = is * e / a + 1 / rs, s = f / g; d -= std::clamp(s, -a * 2, a * 2); if (std::abs(s) < 1e-12) break; }
            cur[i] = (v - d) / rs + v / leak; }
        for (int i = 0; i < kN; ++i) slope[i] = (cur[std::min(i + 1, kN - 1)] - cur[std::max(i - 1, 0)]) / (kStep * (std::min(i + 1, kN - 1) - std::max(i - 1, 0)));
    }
    void at(double v, double& i, double& g) const {          // cubic between the points, straight outside
        const double p = (v - kLow) / kStep; if (p <= 0) { i = cur[0] + slope[0] * (v - kLow); g = slope[0]; return; } if (p >= kN - 1) { i = cur[kN - 1] + slope[kN - 1] * (v - kLow - kStep * (kN - 1)); g = slope[kN - 1]; return; }
        const int n = (int) p; const double t = p - n, a = cur[n], b = cur[n + 1], m0 = slope[n] * kStep, m1 = slope[n + 1] * kStep, c2 = 3 * (b - a) - 2 * m0 - m1, c3 = 2 * (a - b) + m0 + m1;
        i = a + t * (m0 + t * (c2 + t * c3)); g = (m0 + t * (2 * c2 + t * 3 * c3)) / kStep;
    }
private:
    static constexpr int kN = 1025; static constexpr double kLow = -2, kStep = 6.0 / (kN - 1); double cur[kN], slope[kN];
};

// Linear-phase filter between the host's rate and the inside rate. Up and down together delay by exactly 2 * kHalf host samples.
class Resampler {
public:
    static constexpr int kHalf = 24;
    void prepare(int factor) {
        n = factor; taps = 2 * kHalf * n + 1; h.assign((size_t) taps, 0.f); double sum = 0; std::vector<double> d((size_t) taps);
        auto bessel = [](double x) { double s = 1, t = 1; for (int k = 1; k < 30; ++k) { t *= x / 2 / k; s += t * t; } return s; };
        for (int i = 0; i < taps; ++i) { const double t = i - (taps - 1) / 2.0, w = 2 * t / (taps - 1), x = 0.95 / n, sinc = std::abs(t) < 1e-9 ? x : std::sin(kPi * x * t) / (kPi * t); d[(size_t) i] = sinc * bessel(7.5 * std::sqrt(std::max(0.0, 1 - w * w))) / bessel(7.5); sum += d[(size_t) i]; }
        for (int i = 0; i < taps; ++i) h[(size_t) i] = (float) (d[(size_t) i] / sum);
        // up: for each phase its own short filter, newest sample last
        len = 2 * kHalf + 1; phase.assign((size_t) (n * len), 0.f); for (int p = 0; p < n; ++p) for (int i = 0; i < len; ++i) { const int k = i * n + p; if (k < taps) phase[(size_t) (p * len + len - 1 - i)] = h[(size_t) k] * (float) n; }
        up.assign((size_t) len * 2, 0.f); down.assign((size_t) taps * 2, 0.f); a = b = 0; quiet = 0;
    }
    void feed(float x) { up[(size_t) a] = up[(size_t) (a + len)] = x; if (++a >= len) a = 0; quiet = std::abs(x) > 1e-9f ? 0 : quiet + 1; }
    double read(int p) const { return n == 1 ? up[(size_t) (a + len - 1 - kHalf)] : quiet > len ? 0 : dot(&phase[(size_t) (p * len)], &up[(size_t) a], len); }
    void push(double x) { down[(size_t) b] = down[(size_t) (b + taps)] = (float) x; if (++b >= taps) b = 0; }
    float take() const { return n == 1 ? down[(size_t) (b + taps - 1 - kHalf)] : dot(h.data(), &down[(size_t) b], taps); }
private:
    static float dot(const float* p, const float* q, int m) { float s[8] {}; int i = 0; for (; i + 8 <= m; i += 8) for (int k = 0; k < 8; ++k) s[k] += p[i + k] * q[i + k]; float t = 0; for (float v : s) t += v; for (; i < m; ++i) t += p[i] * q[i]; return t; }
    int n = 1, taps = 1, len = 1, a = 0, b = 0, quiet = 0; std::vector<float> h, phase, up, down;
};
}
