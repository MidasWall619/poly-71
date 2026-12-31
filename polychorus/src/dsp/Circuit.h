// Building blocks for the Polychorus model. Volts, ohms and farads throughout.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

namespace pc {

constexpr double kPi = 3.14159265358979323846;
inline double clampd(double x, double lo, double hi) { return x < lo ? lo : (x > hi ? hi : x); }
inline double par(double a, double b) { return a * b / (a + b); }

// Linear network by nodal analysis with trapezoidal capacitors: the wiring on the schematic is the filter.
// Node 0 is ground; nodes 1..nin are driven by voltage sources. Capacitor state survives a re-solve,
// so a potentiometer can move while sound passes.
class Network {
public:
    explicit Network(int inputs = 1) : nin(inputs), nodes(inputs + 1) {}
    void clear() { rs.clear(); cs.clear(); fs_.clear(); nodes = nin + 1; }
    void R(int a, int b, double r) { rs.push_back({a, b, r}); grow(a, b); }
    void C(int a, int b, double c) { cs.push_back({a, b, c}); grow(a, b); }
    void follower(int in, int out) { fs_.push_back({in, out, 0}); grow(in, out); }
    void solve(double fs, const std::vector<int>& outs) {
        const int nv = nodes - 1, n = nv + nin + (int)fs_.size(), nc = (int)cs.size(), no = (int)outs.size();
        m.assign((size_t)(n * n), 0.0);
        auto at = [&](int r, int c) -> double& { return m[(size_t)(r * n + c)]; };
        auto stamp = [&](int a, int b, double y) {
            if (a) at(a - 1, a - 1) += y;
            if (b) at(b - 1, b - 1) += y;
            if (a && b) { at(a - 1, b - 1) -= y; at(b - 1, a - 1) -= y; }
        };
        for (auto& r : rs) stamp(r.a, r.b, 1.0 / r.v);
        g.clear();
        for (auto& c : cs) { g.push_back(2.0 * c.v * fs); stamp(c.a, c.b, g.back()); }
        int k = nv;
        for (int i = 0; i < nin; ++i, ++k) { at(i, k) = 1; at(k, i) = 1; }
        for (auto& f : fs_) { at(f.b - 1, k) = 1; at(k, f.b - 1) = 1; at(k, f.a - 1) -= 1; ++k; }
        invert(n);
        auto I = [&](int node, int c) { return node ? inv[(size_t)((node - 1) * n + c)] : 0.0; };
        auto col = [&](int node, int j) { const auto& c = cs[(size_t)j]; return (c.a ? I(node, c.a - 1) : 0) - (c.b ? I(node, c.b - 1) : 0); };
        A.resize((size_t)(nc * nc)); B.resize((size_t)(nc * nin)); Co.resize((size_t)(no * nc)); D.resize((size_t)(no * nin));
        for (int i = 0; i < nc; ++i) {
            const auto& c = cs[(size_t)i];
            for (int j = 0; j < nc; ++j) A[(size_t)(i * nc + j)] = col(c.a, j) - col(c.b, j);
            for (int j = 0; j < nin; ++j) B[(size_t)(i * nin + j)] = I(c.a, nv + j) - I(c.b, nv + j);
        }
        for (int o = 0; o < no; ++o) {
            for (int j = 0; j < nc; ++j) Co[(size_t)(o * nc + j)] = col(outs[(size_t)o], j);
            for (int j = 0; j < nin; ++j) D[(size_t)(o * nin + j)] = I(outs[(size_t)o], nv + j);
        }
        if ((int)h.size() != nc) h.assign((size_t)nc, 0);
        vc.assign((size_t)nc, 0);
    }
    void reset() { std::fill(h.begin(), h.end(), 0.0); }
    void process(const double* u, double* y) {
        const int nc = (int)cs.size(), no = (int)D.size() / nin;
        for (int o = 0; o < no; ++o) {
            double s = 0;
            for (int j = 0; j < nin; ++j) s += D[(size_t)(o * nin + j)] * u[j];
            for (int j = 0; j < nc; ++j) s += Co[(size_t)(o * nc + j)] * h[(size_t)j];
            y[o] = s;
        }
        for (int i = 0; i < nc; ++i) {
            double v = 0;
            for (int j = 0; j < nin; ++j) v += B[(size_t)(i * nin + j)] * u[j];
            for (int j = 0; j < nc; ++j) v += A[(size_t)(i * nc + j)] * h[(size_t)j];
            vc[(size_t)i] = v;
        }
        for (int i = 0; i < nc; ++i) h[(size_t)i] = 2.0 * g[(size_t)i] * vc[(size_t)i] - h[(size_t)i];
    }
    double process(double u) { double y = 0; process(&u, &y); return y; }
private:
    struct El { int a, b; double v; };
    void grow(int a, int b) { nodes = std::max(nodes, std::max(a, b) + 1); }
    void invert(int n) {
        inv.assign((size_t)(n * n), 0.0);
        for (int i = 0; i < n; ++i) inv[(size_t)(i * n + i)] = 1;
        for (int c = 0; c < n; ++c) {
            int p = c;
            for (int i = c + 1; i < n; ++i) if (std::fabs(m[(size_t)(i * n + c)]) > std::fabs(m[(size_t)(p * n + c)])) p = i;
            if (p != c) for (int j = 0; j < n; ++j) { std::swap(m[(size_t)(c * n + j)], m[(size_t)(p * n + j)]); std::swap(inv[(size_t)(c * n + j)], inv[(size_t)(p * n + j)]); }
            const double d = 1.0 / m[(size_t)(c * n + c)];
            for (int j = 0; j < n; ++j) { m[(size_t)(c * n + j)] *= d; inv[(size_t)(c * n + j)] *= d; }
            for (int i = 0; i < n; ++i) if (i != c) {
                const double f = m[(size_t)(i * n + c)];
                if (f != 0) for (int j = 0; j < n; ++j) { m[(size_t)(i * n + j)] -= f * m[(size_t)(c * n + j)]; inv[(size_t)(i * n + j)] -= f * inv[(size_t)(c * n + j)]; }
            }
        }
    }
    int nin, nodes;
    std::vector<El> rs, cs, fs_;
    std::vector<double> A, B, Co, D, g, h, vc, m, inv;
};

class HighPass {   // coupling capacitor into a resistance
public:
    void set(double r, double c, double fs) { const double k = 2 * fs * r * c; b = k / (k + 1); a = (k - 1) / (k + 1); }
    void reset() { x1 = y1 = 0; }
    double process(double x) { y1 = b * (x - x1) + a * y1; x1 = x; return y1; }
private:
    double a = 0, b = 1, x1 = 0, y1 = 0;
};

// Bucket-brigade line, stepped by its own clock. Each clock tick samples the input at that instant and
// steps the held output, so aliasing at slow clocks, the staircase and pitch bend during sweeps come
// from the mechanism itself. One sample occupies two stages: delay = stages / 2 clock periods.
class Bbd {
public:
    Bbd(int stages, double smear) : half(stages / 2), k(smear) { size_t n = 1; while (n < (size_t)half + 8) n <<= 1; buf.assign(n, 0.0); mask = n - 1; }
    void reset() { std::fill(buf.begin(), buf.end(), 0.0); phase = hold = last = 0; }
    double process(double x, double ticks) {           // ticks: clock periods in this sample
        const double start = phase;
        double t0 = 0, acc = 0;
        phase += ticks;
        while (phase >= 1.0) {
            phase -= 1.0;
            ++done;
            const double t = clampd((done - start) / ticks, 0.0, 1.0);
            acc += hold * (t - t0); t0 = t;
            buf[w & mask] = saturate(last + (x - last) * t);
            // charge left behind at each transfer smears neighbouring buckets
            const size_t c = w - (size_t)half;
            hold = (1 - k) * buf[c & mask] + 0.5 * k * (buf[(c + 1) & mask] + buf[(c - 1) & mask]);
            ++w;
        }
        done = 0;
        last = x;
        return acc + hold * (1 - t0);
    }
private:
    // 0.5% distortion at 0.78 V rms, limiting near 3 V peak.
    static double saturate(double x) { x = clampd(x, -3.8, 3.8); return x - 0.016 * x * x * x; }
    int half; double k; std::vector<double> buf; size_t mask = 0, w = 1u << 20; double phase = 0, hold = 0, last = 0, done = 0;
};

// 2x resampler (63-tap half-band), used when the host runs at 44.1 or 48 kHz.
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

} // namespace pc
