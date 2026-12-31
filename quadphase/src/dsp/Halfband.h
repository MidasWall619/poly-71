// 2x resampler (63-tap half-band), used when the host runs at 50 kHz or below.
#pragma once
#include <array>
#include <cmath>
namespace qp {
constexpr double kPi = 3.14159265358979323846;
class Halfband {
public:
    Halfband() {
        double s = 0.5;
        for (int i = 0; i < kHalf; ++i) {
            const int n = 2 * i + 1;
            const double w = 0.42 + 0.5 * std::cos(kPi * n / (kC + 1)) + 0.08 * std::cos(2 * kPi * n / (kC + 1));
            c[(size_t)i] = std::sin(kPi * n / 2) / (kPi * n) * w; s += 2 * c[(size_t)i];
        }
        for (double& v : c) v /= s;
        mid = 0.5 / s;
    }
    void reset() { z.fill(0); p = 0; }
    void up(double x, double& a, double& b) { a = 2 * step(x); b = 2 * step(0); }
    double down(double a, double b) { const double y = step(a); step(b); return y; }
    static constexpr int latency = 31;                 // up and down together, in host samples
private:
    static constexpr int kC = 31, kHalf = 16, kN = 64;
    double step(double x) {
        z[(size_t)p] = z[(size_t)(p + kN)] = x;
        const double* q = &z[(size_t)(p + kN - kC)];
        double y = mid * q[0];
        for (int i = 0; i < kHalf; ++i) { const int n = 2 * i + 1; y += c[(size_t)i] * (q[-n] + q[n]); }
        p = (p + 1) & (kN - 1);
        return y;
    }
    std::array<double, kHalf> c{}; double mid = 0.5; std::array<double, 2 * kN> z{}; int p = 0;
};
} // namespace qp
