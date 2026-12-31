// After the converters: 16-bit steps held for one sample, the smoothing filter, the output transformer, and the way to the host's rate.
#pragma once
#include "Oscillators.h"
namespace ads {
// The held steps and the filter as one table of the sound's shape between two samples. Linear phase.
class Smoother {
public:
    static constexpr int kTaps = 48, kPhases = 256;
    void prepare(double host, double clock, bool filter) {
        const double pi = 3.14159265358979323846, top = std::min(host * .5, 60000.); const int steps = 1200; std::vector<double> mag((size_t) steps + 1);
        for (int k = 0; k <= steps; ++k) {
            const double f = top * k / steps, x = pi * f / clock, held = x < 1e-9 ? 1 : std::sin(x) / x; double m = std::abs(held); if (filter) m /= std::sqrt(1 + std::pow(f / guess::kCorner, 2 * guess::kOrder));
            const double edge = .9 * top; if (f > edge) m *= .5 + .5 * std::cos(pi * (f - edge) / (top - edge)); mag[(size_t) k] = m;
        }
        table.assign((size_t) (kPhases + 1) * kTaps, 0.f);
        for (int p = 0; p <= kPhases; ++p) for (int i = 0; i < kTaps; ++i) {
            const double t = (i - kTaps / 2 + 1) - (double) p / kPhases; double s = 0; const double w = 2 * pi * t / clock * top / steps, c = 2 * std::cos(w); double a = std::cos(w), b = 1;       // cosines by recurrence
            s = .5 * mag[0]; for (int k = 1; k <= steps; ++k) { s += mag[(size_t) k] * a; const double n = c * a - b; b = a; a = n; }
            const double u = t / (kTaps / 2); table[(size_t) (p * kTaps + i)] = (float) (std::abs(u) >= 1 ? 0 : s * 2 * top / steps / clock * (.5 + .5 * std::cos(pi * u)));
        }
    }
    // x points at the sample before the wanted moment; frac is how far past it.
    float read(const float* x, double frac) const {
        const double p = frac * kPhases; const int i = std::min((int) p, kPhases - 1); const float m = (float) (p - i); const float* a = &table[(size_t) (i * kTaps)]; const float* b = a + kTaps; const float* s = x - (kTaps / 2 - 1); float y = 0;
        for (int k = 0; k < kTaps; ++k) y += s[k] * (a[k] + m * (b[k] - a[k])); return y;
    }
private:
    std::vector<float> table;
};
// Iron: the winding's resistance and a core whose current rises faster than its flux.
struct Transformer {
    double flux = 0, g = 0; void prepare(double rate) { g = 2 * 3.14159265358979323846 * guess::kCoreCorner / rate; flux = 0; }
    float run(float in) { const double y = in - (flux + guess::kCoreCurve * flux * flux * flux); flux = std::clamp(flux + g * y, -2., 2.); return (float) (std::isfinite(y) ? y : 0); }
};
}
