// The analog half of a voice, and the step from the machine's clock to the host's sample rate.
#pragma once
#include "Tables.h"
#include <cstring>

namespace wave {
inline float soft(float x) { x = std::clamp(x, -3.f, 3.f); return x * (27 + x * x) / (27 + 9 * x * x); }

// SSM 2044: four one-pole stages, negative feedback from the last to the input. Turning the emphasis up therefore
// lowers the bass, as on the instrument. The differential input clips near +-50 mV.
struct Filter2044 {
    float s[4] {}, g = .1f, G = 0, k = 0, norm = 1;
    void reset() { std::memset(s, 0, sizeof s); }
    void set(double hz, float feedback, double fs) { g = (float) std::tan(kPi * std::min(hz, .45 * fs) / fs); G = g / (1 + g); k = feedback; norm = 1 / (1 + k * G * G * G * G); }
    float run(float x) {
        const float h = 1 - G; const float open = ((s[0] * h * G + s[1] * h) * G + s[2] * h) * G + s[3] * h;
        x = soft((x - k * open) * norm);
        for (float& z : s) { const float v = (x - z) * G; x = v + z; z = x + v; }
        return x;
    }
};

// Windowed-sinc reading of a stereo stream at the machine's rate.
class Resampler {
public:
    void prepare(double in, double out) {
        step = in / out; const double ratio = std::max(1.0, step); half = std::min(250, (int) std::ceil(24 * ratio)); width = 2 * half; const double cut = std::min(1.0, .955 / step); coef.assign((size_t) ((kPhases + 1) * width), 0);
        auto bessel = [](double x) { double s = 1, t = 1; for (int i = 1; i < 30; ++i) { t *= x / (2 * i); s += t * t; } return s; };
        for (int p = 0; p <= kPhases; ++p) { double sum = 0; auto* c = &coef[(size_t) (p * width)]; for (int i = 0; i < width; ++i) { const double t = i - half + 1 - (double) p / kPhases, u = t / half; const double w = std::abs(u) < 1 ? bessel(8 * std::sqrt(1 - u * u)) / bessel(8) : 0; const double v = (t == 0 ? cut : std::sin(kPi * cut * t) / (kPi * t)) * w; c[i] = (float) v; sum += v; } for (int i = 0; i < width; ++i) c[i] /= (float) sum; }
        for (auto& r : ring) r.assign((size_t) (2 * kSize), 0);
        at = 0; frac = 0;
    }
    int latencyIn() const { return half; }
    int needed() const { return (int) (frac + step); }                 // machine steps to run before the next host sample
    void push(float l, float r) { ring[0][at] = ring[0][at + kSize] = l; ring[1][at] = ring[1][at + kSize] = r; at = (at + 1) % kSize; }
    void pull(float& l, float& r) {
        frac += step; frac -= (int) frac; const double p = frac * kPhases; const int i = (int) p; const float f = (float) (p - i); const float *a = &coef[(size_t) (i * width)], *b = a + width; const size_t from = (at + kSize - (size_t) width) % kSize; const float *x = &ring[0][from], *y = &ring[1][from];
        float s0 = 0, s1 = 0; for (int n = 0; n < width; ++n) { const float c = a[n] + f * (b[n] - a[n]); s0 += c * x[n]; s1 += c * y[n]; } l = s0; r = s1;
    }
private:
    static constexpr int kPhases = 128; static constexpr size_t kSize = 512; double step = 1, frac = 0; int half = 1, width = 2; size_t at = 0; std::vector<float> coef, ring[2];
};
}
