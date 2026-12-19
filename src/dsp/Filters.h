// Polymoog emulation - filter building blocks
#pragma once
#include <cmath>
#include <algorithm>
#include "ModeFilterCoefs.h"

namespace poly {

constexpr double kPi = 3.14159265358979323846;

// ---------------------------------------------------------------------------
// Biquad (transposed direct form II), double precision.
struct Biquad {
    double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
    double z1 = 0, z2 = 0;
    inline double process(double x) noexcept {
        double y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        return y;
    }
    void reset() noexcept { z1 = z2 = 0; }
};

// Discretise one analog section (b0 + b1 s + b2 s^2) / (1 + a1 s + a2 s^2)
// with the bilinear transform, pre-warped at the section's natural frequency.
inline Biquad bilinearSection(const modecoef::AnalogSOS& s, double fs) {
    double wn;
    if (s.a2 > 0) wn = 1.0 / std::sqrt(s.a2);
    else if (s.a1 > 0) wn = 1.0 / s.a1;
    else wn = 2.0 * kPi * 1000.0;
    wn = std::min(wn, 0.9 * kPi * fs);              // keep tan() finite
    const double K = wn / std::tan(wn / (2.0 * fs)); // pre-warped "2/T"
    const double K2 = K * K;
    const double A0 = 1.0 + s.a1 * K + s.a2 * K2;
    const double A1 = 2.0 - 2.0 * s.a2 * K2;
    const double A2 = 1.0 - s.a1 * K + s.a2 * K2;
    const double B0 = s.b0 + s.b1 * K + s.b2 * K2;
    const double B1 = 2.0 * s.b0 - 2.0 * s.b2 * K2;
    const double B2 = s.b0 - s.b1 * K + s.b2 * K2;
    Biquad q;
    q.b0 = B0 / A0; q.b1 = B1 / A0; q.b2 = B2 / A0;
    q.a1 = A1 / A0; q.a2 = A2 / A0;
    return q;
}

// ---------------------------------------------------------------------------
// Mode ("Master Preset Fixed") filter: one of the eight op-amp boards.
class ModeFilter {
public:
    void prepare(double fs) {
        for (int b = 0; b < 8; ++b) {
            const auto& brd = modecoef::kBoards[b];
            nsec[b] = brd.nsec;
            gain[b] = brd.gain;
            for (int i = 0; i < brd.nsec; ++i) sec[b][i] = bilinearSection(brd.sec[i], fs);
        }
    }
    void reset() { for (auto& bb : sec) for (auto& q : bb) q.reset(); }
    // Each board is run continuously so switching modes doesn't click from cold state.
    inline double process(int board, double x) noexcept {
        double y = x * gain[board];
        for (int i = 0; i < nsec[board]; ++i) y = sec[board][i].process(y);
        return y;
    }
private:
    Biquad sec[8][6];
    int nsec[8] = {};
    double gain[8] = {};
};

// ---------------------------------------------------------------------------
// State-variable filter, as on the Resonator board (#8): summer + two
// integrators, emphasis = damping feedback from the band-pass node.
// Implemented as a zero-delay-feedback (TPT) SVF.
class SVF {
public:
    void reset() { s1 = s2 = 0; }
    void set(double fc, double q, double fs) {
        fc = std::clamp(fc, 10.0, 0.45 * fs);
        g = std::tan(kPi * fc / fs);
        R2 = 1.0 / std::max(q, 0.3);
        h = 1.0 / (1.0 + R2 * g + g * g);
    }
    // mode: 0 = low-pass, 1 = band-pass, 2 = high-pass
    inline double process(double x, int mode) noexcept {
        const double hp = (x - (R2 + g) * s1 - s2) * h;
        const double v1 = g * hp;
        const double bp = v1 + s1; s1 = bp + v1;
        const double v2 = g * bp;
        const double lp = v2 + s2; s2 = lp + v2;
        return mode == 0 ? lp : (mode == 1 ? bp * std::sqrt(R2) : hp);
    }
private:
    double g = 0.1, R2 = 1.0, h = 1.0, s1 = 0, s2 = 0;
};

// ---------------------------------------------------------------------------
// Moog transistor ladder (VCF board, IC15/Q14/Q18-Q23), mono.
// Huovilainen-style nonlinear model, 2x oversampled. Emphasis is capped below
// self-oscillation, as on the Polymoog ("the VCF can't self-oscillate").
class LadderVCF {
public:
    void prepare(double fs_) { fs = fs_; reset(); }
    void reset() { for (auto& v : st) v = 0; for (auto& v : tst) v = 0; prevIn = 0; delay5 = 0; }
    inline double process(double x, double fc, double emph01, double resMax = 3.85) noexcept {
        const double fsOS = 2.0 * fs;
        fc = std::clamp(fc, 10.0, 0.42 * fs);
        const double f = fc / fsOS;
        // Huovilainen frequency/tuning correction
        const double fcr = 1.8730 * f * f * f + 0.4955 * f * f - 0.6490 * f + 0.9988;
        const double acr = -3.9364 * f * f + 1.8409 * f + 0.9968;
        const double g = 1.0 - std::exp(-2.0 * kPi * f * fcr);
        const double res = std::clamp(emph01, 0.0, 1.5) * resMax * acr; // < 4 -> no self-osc (stock)
        double y = 0;
        for (int os = 0; os < 2; ++os) {
            const double in = os == 0 ? 0.5 * (prevIn + x) : x;   // linear interp upsampling
            const double u = in - res * delay5;
            st[0] += g * (tanhApprox(u * kDrive) / kDrive - tst[0]);
            tst[0] = tanhApprox(st[0] * kDrive) / kDrive;
            st[1] += g * (tst[0] - tst[1]); tst[1] = tanhApprox(st[1] * kDrive) / kDrive;
            st[2] += g * (tst[1] - tst[2]); tst[2] = tanhApprox(st[2] * kDrive) / kDrive;
            st[3] += g * (tst[2] - tst[3]); tst[3] = tanhApprox(st[3] * kDrive) / kDrive;
            delay5 = 0.5 * (st[3] + d4);  // half-sample delay compensation
            d4 = st[3];
            y += st[3];
        }
        prevIn = x;
        // compensate pass-band loss with emphasis (Moog ladders lose ~ low end as Q rises)
        return 0.5 * y * (1.0 + 0.6 * res);
    }
private:
    static constexpr double kDrive = 1.2;
    static inline double tanhApprox(double v) noexcept {
        v = std::clamp(v, -3.0, 3.0);
        const double v2 = v * v;
        return v * (27.0 + v2) / (27.0 + 9.0 * v2);
    }
    double fs = 48000.0;
    double st[4] = {}, tst[4] = {};
    double prevIn = 0, delay5 = 0, d4 = 0;
};

// One-pole low-pass used for the per-key "articulator" filters and smoothing.
struct OnePole {
    float a = 1.f, z = 0.f;
    void setCutoff(double fc, double fs) {
        a = (float)(1.0 - std::exp(-2.0 * kPi * std::min(fc, 0.49 * fs) / fs));
    }
    inline float process(float x) noexcept { z += a * (x - z); return z; }
};

} // namespace poly
