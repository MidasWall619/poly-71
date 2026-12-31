// Circuit building blocks. Everything works in volts, ohms and farads taken from the
// Roland VP-330 (Oct 1980, 2nd edition) and SVC-350 (Dec 1979) service notes.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

namespace voc {

constexpr double kPi = 3.14159265358979323846;
constexpr double kVt2 = 0.052;          // 2*Vt: input range of a BA662 transconductance amp
constexpr double kRail = 13.5;          // op-amp output swing on +/-15 V

inline double clampd(double x, double lo, double hi) { return x < lo ? lo : (x > hi ? hi : x); }
inline double par(double a, double b) { return a * b / (a + b); }
// Audio-taper ("A") pot: about 15% of the resistance at mid travel.
inline double taperA(double x) { x = clampd(x, 0, 1); return x < 0.5 ? 0.3 * x : 0.15 + 1.7 * (x - 0.5); }
inline double onePoleCoef(double tau, double fs) { return tau <= 0 ? 1.0 : 1.0 - std::exp(-1.0 / (tau * fs)); }

// BA662: out = gm * R * vin, with the differential-pair tanh. iabc in amps.
inline double ota(double vin, double iabc, double rload) { return iabc * rload * std::tanh(vin / kVt2); }

// Linear network solved by nodal analysis with trapezoidal capacitors: the topology on the
// schematic is the filter. Node 0 is ground, node 1 is the driven input.
class Network {
public:
    void clear() { rs.clear(); cs.clear(); fs_.clear(); nodes = 2; }
    void R(int a, int b, double r) { rs.push_back({a, b, r}); grow(a, b); }
    void C(int a, int b, double c) { cs.push_back({a, b, c}); grow(a, b); }
    void follower(int in, int out) { fs_.push_back({in, out, 0}); grow(in, out); }
    void prepare(double fs, int outNode) {
        const int nv = nodes - 1, n = nv + 1 + (int)fs_.size();
        std::vector<double> m((size_t)(n * n), 0.0);
        auto at = [&](int r, int c) -> double& { return m[(size_t)(r * n + c)]; };
        auto stamp = [&](int a, int b, double g) {
            if (a) at(a - 1, a - 1) += g;
            if (b) at(b - 1, b - 1) += g;
            if (a && b) { at(a - 1, b - 1) -= g; at(b - 1, a - 1) -= g; }
        };
        for (auto& r : rs) stamp(r.a, r.b, 1.0 / r.v);
        g.clear();
        for (auto& c : cs) { g.push_back(2.0 * c.v * fs); stamp(c.a, c.b, g.back()); }
        int k = nv;
        at(0, k) = 1; at(k, 0) = 1; ++k;                      // input source on node 1
        for (auto& f : fs_) { at(f.b - 1, k) = 1; at(k, f.b - 1) = 1; at(k, f.a - 1) -= 1; ++k; }
        auto inv = invert(m, n);
        auto I = [&](int r, int c) { return inv[(size_t)(r * n + c)]; };
        const int nc = (int)cs.size();
        A.assign((size_t)(nc * nc), 0); B.assign((size_t)nc, 0); Co.assign((size_t)nc, 0);
        auto col = [&](int row, int j) {                       // node voltage per unit history current j
            double s = 0;
            if (cs[(size_t)j].a) s += I(row, cs[(size_t)j].a - 1);
            if (cs[(size_t)j].b) s -= I(row, cs[(size_t)j].b - 1);
            return s;
        };
        for (int i = 0; i < nc; ++i) {
            const auto& c = cs[(size_t)i];
            B[(size_t)i] = (c.a ? I(c.a - 1, nv) : 0) - (c.b ? I(c.b - 1, nv) : 0);
            for (int j = 0; j < nc; ++j)
                A[(size_t)(i * nc + j)] = (c.a ? col(c.a - 1, j) : 0) - (c.b ? col(c.b - 1, j) : 0);
        }
        for (int j = 0; j < nc; ++j) Co[(size_t)j] = col(outNode - 1, j);
        D = I(outNode - 1, nv);
        if (h.size() != cs.size()) h.assign(cs.size(), 0);
        vc.assign(cs.size(), 0);
    }
    void reset() { std::fill(h.begin(), h.end(), 0.0); }
    double process(double u) {
        const size_t nc = cs.size();
        double y = D * u;
        for (size_t j = 0; j < nc; ++j) y += Co[j] * h[j];
        for (size_t i = 0; i < nc; ++i) {
            double v = B[i] * u;
            for (size_t j = 0; j < nc; ++j) v += A[i * nc + j] * h[j];
            vc[i] = v;
        }
        for (size_t i = 0; i < nc; ++i) h[i] = 2.0 * g[i] * vc[i] - h[i];
        return y;
    }
private:
    struct El { int a, b; double v; };
    void grow(int a, int b) { nodes = std::max(nodes, std::max(a, b) + 1); }
    static std::vector<double> invert(std::vector<double> m, int n) {
        std::vector<double> r((size_t)(n * n), 0.0);
        for (int i = 0; i < n; ++i) r[(size_t)(i * n + i)] = 1;
        for (int c = 0; c < n; ++c) {
            int p = c;
            for (int i = c + 1; i < n; ++i)
                if (std::fabs(m[(size_t)(i * n + c)]) > std::fabs(m[(size_t)(p * n + c)])) p = i;
            if (p != c) for (int j = 0; j < n; ++j) { std::swap(m[(size_t)(c * n + j)], m[(size_t)(p * n + j)]); std::swap(r[(size_t)(c * n + j)], r[(size_t)(p * n + j)]); }
            const double d = m[(size_t)(c * n + c)];
            for (int j = 0; j < n; ++j) { m[(size_t)(c * n + j)] /= d; r[(size_t)(c * n + j)] /= d; }
            for (int i = 0; i < n; ++i) if (i != c) {
                const double f = m[(size_t)(i * n + c)];
                if (f != 0) for (int j = 0; j < n; ++j) { m[(size_t)(i * n + j)] -= f * m[(size_t)(c * n + j)]; r[(size_t)(i * n + j)] -= f * r[(size_t)(c * n + j)]; }
            }
        }
        return r;
    }
    std::vector<El> rs, cs, fs_;
    std::vector<double> A, B, Co, g, h, vc;
    double D = 0;
    int nodes = 2;
};

// Two-pole section (trapezoidal state variable, prewarped at f0).
class TwoPole {
public:
    void set(double f0, double q, double fs) {
        const double g = std::tan(kPi * std::min(f0, 0.49 * fs) / fs);
        k = 1.0 / q; a1 = 1.0 / (1.0 + g * (g + k)); a2 = g * a1; a3 = g * a2;
    }
    void reset() { s1 = s2 = 0; }
    double lp(double x) { tick(x); return v2; }
    double bp(double x) { tick(x); return k * v1; }           // unity gain at f0
private:
    void tick(double x) {
        const double v3 = x - s2;
        v1 = a1 * s1 + a2 * v3; v2 = s2 + a2 * s1 + a3 * v3;
        s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    }
    double k = 1, a1 = 0, a2 = 0, a3 = 0, s1 = 0, s2 = 0, v1 = 0, v2 = 0;
};

// Multiple-feedback band-pass used 34 times across the two machines:
// R1 in, R2 to ground, R3 feedback, two equal capacitors.
class MfbBandpass {
public:
    void set(double r1, double r2, double r3, double c, double fs) {
        const double rp = par(r1, r2);
        f0 = 1.0 / (2 * kPi * c * std::sqrt(rp * r3));
        q = 0.5 * std::sqrt(r3 / rp);
        gain = r3 / (2 * r1);
        bp.set(f0, q, fs);
    }
    void reset() { bp.reset(); }
    double process(double x) { return clampd(gain * bp.bp(x), -kRail, kRail); }
    double f0 = 0, q = 0, gain = 0;
private:
    TwoPole bp;
};

// Unity-gain Sallen-Key low-pass from its parts (cf = feedback cap, cg = cap to ground).
inline void setSallenKey(TwoPole& p, double r1, double r2, double cf, double cg, double fs) {
    const double w = std::sqrt(r1 * r2 * cf * cg);
    p.set(1.0 / (2 * kPi * w), w / (cg * (r1 + r2)), fs);
}

class OnePole {
public:
    void setLow(double f, double fs) { const double g = std::tan(kPi * std::min(f, 0.49 * fs) / fs); a = g / (1 + g); }
    void reset() { s = 0; }
    double lp(double x) { const double v = a * (x - s), y = v + s; s = y + v; return y; }
    double hp(double x) { return x - lp(x); }
private:
    double a = 0, s = 0;
};

// Tone control: series Rs into (C in series with a pot to ground).
class ToneShelf {
public:
    void set(double rs, double rpot, double c, double fs) {
        const double k = 2 * fs * c, d = 1 + k * (rs + rpot);
        b0 = (1 + k * rpot) / d; b1 = (1 - k * rpot) / d; a1 = (1 - k * (rs + rpot)) / d;
    }
    void reset() { z = 0; }
    double process(double x) { const double y = b0 * x + z; z = b1 * x - a1 * y; return y; }
private:
    double b0 = 1, b1 = 0, a1 = 0, z = 0;
};

// Bucket-brigade line: N stages clocked so that delay = stages * T (T as printed at the clock test
// points; a 4013 halves the clock and gives the two phases). Mild 3rd-order loss like the MN300x.
class Bbd {
public:
    void prepare(double fs_, int stages_) { fs = fs_; stages = stages_; size_t n = 1; while (n < (size_t)(0.024 * fs) + 8) n <<= 1; buf.assign(n, 0.f); mask = n - 1; }
    void reset() { std::fill(buf.begin(), buf.end(), 0.f); }
    double process(double x, double tMicro) {
        x = clampd(x, -3.8, 3.8); x -= 0.016 * x * x * x;
        buf[w & mask] = (float)x;
        const double d = clampd(stages * tMicro * 1e-6 * fs, 2.0, (double)mask - 4);
        const size_t di = (size_t)d; const double f = d - (double)di;
        const double y0 = buf[(w - di + 1) & mask], y1 = buf[(w - di) & mask], y2 = buf[(w - di - 1) & mask], y3 = buf[(w - di - 2) & mask];
        ++w;
        const double c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
        return ((c3 * f + c2) * f + c1) * f + y1;
    }
private:
    std::vector<float> buf; size_t mask = 0, w = 1u << 20; double fs = 96000; int stages = 512;
};

// Peak detector (op-amp + diode + cap): instant attack, RC release that can be opened (HOLD).
struct PeakHold {
    double v = 0, rel = 0, relHold = 0;
    void prepare(double tau, double tauHold, double fs) { rel = std::exp(-1.0 / (tau * fs)); relHold = tauHold > 0 ? std::exp(-1.0 / (tauHold * fs)) : 1.0; v = 0; }
    double process(double x, bool hold) { v *= hold ? relHold : rel; if (x > v) v = x; return v; }
};

// 2x resampler (63-tap half-band), so filters and gates run above 88 kHz.
class Halfband {
public:
    Halfband() {
        for (int i = 0; i < kHalf; ++i) {
            const int n = 2 * i + 1;                          // odd offsets from centre
            const double w = 0.42 + 0.5 * std::cos(kPi * n / (kC + 1)) + 0.08 * std::cos(2 * kPi * n / (kC + 1));
            c[(size_t)i] = std::sin(kPi * n / 2) / (kPi * n) * w;
        }
        double s = 0.5; for (double v : c) s += 2 * v;
        for (double& v : c) v /= s;
        mid = 0.5 / s;
        reset();
    }
    void reset() { z.fill(0); p = 0; }
    void up(double x, double& a, double& b) { a = 2 * step(x); b = 2 * step(0); }
    double down(double a, double b) { const double y = step(a); step(b); return y; }
    static constexpr int latency2x = 31;
private:
    static constexpr int kC = 31, kHalf = 16, kN = 64;
    double step(double x) {
        z[(size_t)p] = z[(size_t)(p + kN)] = x;
        const double* q = &z[(size_t)(p + kN - kC)];          // centre tap
        double y = mid * q[0];
        for (int i = 0; i < kHalf; ++i) { const int n = 2 * i + 1; y += c[(size_t)i] * (q[-n] + (n <= kC ? q[n] : 0)); }
        p = (p + 1) & (kN - 1);
        return y;
    }
    std::array<double, kHalf> c{}; double mid = 0.5; std::array<double, 2 * kN> z{}; int p = 0;
};

struct Noise { uint32_t s = 0x12345678u; double next() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (double)(int32_t)s / 2147483648.0; } };

} // namespace voc
