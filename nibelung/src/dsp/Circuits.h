// The eight ring modulators. Each takes a signal and a carrier, both about -1 to 1, turns them into the volts its circuit works with, and gives back
// the ring's output at the same scale. Part names (R8, pin 9 ...) are those of the drawings listed in the README.
#pragma once
#include "Params.h"
#include "Parts.h"
namespace nib {
struct Trims { double a = 0, b = 0; };

// ---- 1934 and 1961: four rectifiers and two transformers ----
// Nodes: a1 a2 (ends of the first winding), b1 b2 (ends of the second), wa wb (their middles). Rectifiers run a1 > b1 > a2 > b2 > a1.
// Everything but the rectifiers is linear, so it is folded beforehand into three equations for a1, a2, b1 against b2, which Newton's method solves at every sample.
class DiodeRing {
public:
    enum Wiring { Cowan, BodeWay };      // where the carrier goes in and the sound comes out
    void prepare(Wiring w, double dt_) {
        wiring = w; dt = dt_;
        if (w == Cowan) { in.set(55, 9000, .55, dt); out.set(55, 9000, .5, dt); } else { in.set(14, 19000, 1.1, dt); other.set(14, 19000, 1.1, dt); }
        v[0] = v[1] = v[2] = 0; build(0, 0);
    }
    void parts(int metal, const int (&way)[4]) { type = &table(metal); push = wiring == BodeWay ? (metal == 2 ? 2.6 : metal == 3 ? 8.0 : 1.0) : 1.0; for (int i = 0; i < 4; ++i) d[i] = way[i] == 0 ? 1 : way[i] == 1 ? -1 : 0; any = d[0] || d[1] || d[2] || d[3]; }
    void balance(double p, double q) { if (std::abs(p - balP) > 1e-5 || std::abs(q - balQ) > 1e-5) build(p, q); }
    double operator()(double x, double c, Trims t) {
        if (wiring == Cowan) return out(volts(in(x * kCowanIn), c * kCowanCarrier + t.a * 1.2)) * kCowanOut;
        return volts(in(x * kBodeIn) * push, other(c * kBodeCarrier) * push) * kBodeOut / push;
    }
    // The bare circuit between the transformers: volts behind the signal winding and behind the carrier, volts at the load.
    double volts(double x, double c) {
        double j[3]; for (int i = 0; i < 3; ++i) j[i] = px[i] * x + pc[i] * c;
        if (any) for (int it = 0; it < 12; ++it) {
            const double dv[4] = { v[0] - v[2], v[2] - v[1], v[1], -v[0] }; double f[3], m[3][3];
            for (int r = 0; r < 3; ++r) { f[r] = -j[r]; for (int s = 0; s < 3; ++s) { m[r][s] = g[r][s]; f[r] += g[r][s] * v[s]; } }
            static constexpr int from[4] = { 0, 2, 1, 3 }, to[4] = { 2, 1, 3, 0 };
            for (int k = 0; k < 4; ++k) if (d[k]) { double i, s; type->at(dv[k] * d[k], i, s); i *= d[k]; const int p = from[k], q = to[k];
                if (p < 3) { f[p] += i; m[p][p] += s; } if (q < 3) { f[q] -= i; m[q][q] += s; } if (p < 3 && q < 3) { m[p][q] -= s; m[q][p] -= s; } }
            const double err = solve(m, f); if (err < 2e-6) break;
        } else { double m[3][3], f[3]; for (int r = 0; r < 3; ++r) { f[r] = -j[r]; for (int s = 0; s < 3; ++s) { m[r][s] = g[r][s]; f[r] += g[r][s] * v[s]; } } solve(m, f); }
        return wiring == Cowan ? v[2] : ov[0] * v[0] + ov[1] * v[1] + ov[2] * v[2] + ox * x + oc * c;
    }
private:
    static constexpr double kCowanIn = 1.1, kCowanCarrier = 2.2, kBodeIn = 1.0, kBodeCarrier = .6;
public:
    static constexpr double kCowanOut = 2.439, kBodeOut = -3.797;
private:
    static const Rectifier& table(int metal) {
        static const Rectifier copper(4e-6, 2.1, 180, 60e3), germanium(2e-7, 1.3, 8, 800e3), silicon(2.52e-9, 1.752, .57, 1e9), led(1e-17, 1.9, 4, 1e9);
        return metal == 0 ? copper : metal == 1 ? germanium : metal == 2 ? silicon : led;
    }
    double solve(const double (&m)[3][3], const double (&f)[3]) {
        const double c0 = m[1][1] * m[2][2] - m[1][2] * m[2][1], c1 = m[1][2] * m[2][0] - m[1][0] * m[2][2], c2 = m[1][0] * m[2][1] - m[1][1] * m[2][0], q = 1 / (m[0][0] * c0 + m[0][1] * c1 + m[0][2] * c2);
        double s[3]; s[0] = q * (f[0] * c0 + f[1] * (m[0][2] * m[2][1] - m[0][1] * m[2][2]) + f[2] * (m[0][1] * m[1][2] - m[0][2] * m[1][1]));
        s[1] = q * (f[0] * c1 + f[1] * (m[0][0] * m[2][2] - m[0][2] * m[2][0]) + f[2] * (m[0][2] * m[1][0] - m[0][0] * m[1][2]));
        s[2] = q * (f[0] * c2 + f[1] * (m[0][1] * m[2][0] - m[0][0] * m[2][1]) + f[2] * (m[0][0] * m[1][1] - m[0][1] * m[1][0]));
        double e = 0; for (int i = 0; i < 3; ++i) { const double step = std::clamp(s[i], -.4, .4); v[i] -= step; e = std::max(e, std::abs(s[i])); } return e;
    }
    void build(double p, double q) {
        balP = p; balQ = q; double G[6][6] {}, Jx[6] {}, Jc[6] {};
        auto stamp = [&](double c, std::array<double, 6> u, double* e, double volts) { for (int i = 0; i < 6; ++i) for (int k = 0; k < 6; ++k) G[i][k] += c * u[(size_t) i] * u[(size_t) k]; if (e) for (int i = 0; i < 6; ++i) e[i] += c * volts * u[(size_t) i]; };
        // node order: a1 a2 b1 wa wb b2
        const double la = .5 * (1 + .2 * p), lb = .5 * (1 + .2 * q); stamp(1e-9, { 1, 0, 0, 0, 0, -1 }, nullptr, 0);
        if (wiring == Cowan) {          // 600 ohm lines; the carrier sits between the middles of the windings, each 30 ohms
            stamp(1 / 600.0, { 1, -1, 0, 0, 0, 0 }, Jx, 1); stamp(1 / 600.0, { 0, 0, 1, 0, 0, -1 }, nullptr, 0);
            stamp(1 / 30.0, { la, 1 - la, 0, -1, 0, 0 }, nullptr, 0); stamp(1 / 30.0, { 0, 0, lb, 0, -1, 1 - lb }, nullptr, 0); stamp(1 / 600.0, { 0, 0, 0, 1, -1, 0 }, Jc, 1);
        } else {                        // both tones on the windings, sound from between the sliders of the two pots, 1k each, into 10k
            stamp(1 / 600.0, { 1, -1, 0, 0, 0, 0 }, Jx, 1); stamp(1 / 600.0, { 0, 0, 1, 0, 0, -1 }, Jc, 1); stamp(1 / 1000.0, { 1, -1, 0, 0, 0, 0 }, nullptr, 0); stamp(1 / 1000.0, { 0, 0, 1, 0, 0, -1 }, nullptr, 0);
            stamp(1 / 250.0, { la, 1 - la, 0, -1, 0, 0 }, nullptr, 0); stamp(1 / 250.0, { 0, 0, lb, 0, -1, 1 - lb }, nullptr, 0); stamp(1 / 10000.0, { 0, 0, 0, 1, -1, 0 }, nullptr, 0);
        }
        const double det = G[3][3] * G[4][4] - G[3][4] * G[4][3], i33 = G[4][4] / det, i44 = G[3][3] / det, i34 = -G[3][4] / det; double k[3][2];
        for (int n = 0; n < 3; ++n) { k[n][0] = G[n][3] * i33 + G[n][4] * i34; k[n][1] = G[n][3] * i34 + G[n][4] * i44; }
        for (int n = 0; n < 3; ++n) { for (int m = 0; m < 3; ++m) g[n][m] = G[n][m] - k[n][0] * G[3][m] - k[n][1] * G[4][m]; px[n] = Jx[n] - k[n][0] * Jx[3] - k[n][1] * Jx[4]; pc[n] = Jc[n] - k[n][0] * Jc[3] - k[n][1] * Jc[4]; }
        // wb - wa as the loads see it
        const double ra = i34 - i33, rb = i44 - i34; for (int n = 0; n < 3; ++n) ov[n] = -(ra * G[3][n] + rb * G[4][n]); ox = ra * Jx[3] + rb * Jx[4]; oc = ra * Jc[3] + rb * Jc[4];
    }
    Wiring wiring = Cowan; double dt = 1e-5; Transformer in, other, out; const Rectifier* type = &table(0); int d[4] { 1, 1, 1, 1 }; bool any = true;
    double v[3] {}, g[3][3] {}, px[3] {}, pc[3] {}, ov[3] {}, ox = 0, oc = 0, balP = 9, balQ = 9, push = 1;      // push: silicon and LEDs need more volts before they open, so both tones are turned up for them
};

// ---- 1969: EMS VCS 3, CCT 6 ---- four transistors cross-coupled over two. Formula fitted in Deodar against a full simulation of the drawing.
struct VcsRing {
    HighPass inA, inB, out; double last = 0;
    void prepare(double dt) { inA.set(1 / (2 * kPi * 2.5e-6 * 7300), dt); inB.set(1 / (2 * kPi * 2.5e-6 * 8700), dt); out.set(1 / (2 * kPi * 16e-6 * 6200), dt); last = 0; }
    double operator()(double x, double c, Trims t) {
        const double a = inA(x * 1.1), b0 = inB(c * .42), b = .28278 * b0; double z = last;
        for (int it = 0; it < 6; ++it) { const double u = th((b - .13998 * z) / (2 * kVt)), d = (z - u) / (1 + .13998 / (2 * kVt) * (1 - u * u)); z -= d; if (std::abs(d) < 1e-7) break; } last = z;
        const double p = -5.593 * th(.064117 * a / (2 * kVt)) * z;
        return -out(std::clamp(p * (1 - .0064 * p), -5.6, 5.6) + (.0035 + .6 * t.b) * a + (.004 + .6 * t.a) * b0) * kOut;
    }
    static constexpr double kOut = 0.2762;
};

// ---- 1970: ARP 4014 ---- a pair of NPN and a pair of PNP transistors, one for each half of the carrier, each with its own null trimmer.
struct ArpRing {
    HighPass acX, acY; LowPass top; bool dc = false;
    void prepare(double dt) { acX.set(1 / (2 * kPi * 5e-6 * 47220), dt); acY.set(1 / (2 * kPi * 5e-6 * 18220), dt); top.set(1 / (2 * kPi * 50e-12 * 82e3), dt); }
    double operator()(double x, double c, Trims t) {
        double vx = x * 7, vy = c * 5; const double hx = acX(vx), hy = acY(vy); if (!dc) { vx = hx; vy = hy; }
        const double base = vx * .004660, iy = rail(vy, 15) / 18220.0;                             // R30 47k into R3 220; R32 18k into A1
        const double dead = .6e-6, tail = iy > dead ? iy - dead : iy < -dead ? iy + dead : 0;       // what R10 (1M) takes before the pairs wake up
        const double off = (tail > 0 ? t.a : t.b) * .0068;                                          // POS / NEG NULL: 15 V through 1.5M into 680 ohms
        return rail(top(82e3 * tail * th((base + off) / (2 * kVt))), 13.5) * kOut;                   // R16 180k, gain trimmer
    }
    static constexpr double kOut = 0.0859;
};

// ---- 1971: Oberheim's RM-1A for Maestro ---- a 1495 multiplier between two op-amps, and a JFET that shorts the output while nobody plays.
struct MaestroRing {
    HighPass in, mid; double gate = 0, up = 0, down = 0, squelch = .35, open = 1;
    void prepare(double dt) { in.set(1 / (2 * kPi * .33e-6 * 50e3), dt); mid.set(1 / (2 * kPi * 20e-6 * 94e3), dt); up = dt / (1e3 * 20e-6); down = dt / (10e3 * 20e-6); gate = 0; }
    double operator()(double x, double c, Trims t) {
        const double pre = rail(in(x) * 13, 13);
        // rectifier, x10, and a peak holder of 20 uF: 20 ms up through 1k, 200 ms down through 10k
        const double want = std::min(13.0, 10 * std::abs(pre) + (1 - 1.6 * squelch) * 4); if (want - .6 > gate) gate += up * (want - .6 - gate); gate -= down * gate;
        const double fet = 1 - std::max(gate, 0.0) / 3.4; open = fet > 0 ? 1 / (1 + 47e3 * fet / 420) : 1;       // 2N4360 against 47k
        const double vx = rail(pre * .723, 12) + t.a * .6, vy = rail(c * 2.05, 12) + t.b * .25;                 // pins 4 and 9 against the null trimmers on 8 and 12
        const double chip = vx * vy / (10e3 * 10e3 * 1.2e-3) * 3.3e3; return rail(mid(chip) * open * 48, 13) * kOut;
    }
    static constexpr double kOut = 0.0472;
};

// ---- 1973: Electro-Harmonix Frequency Analyzer ---- 741 preamplifier, AD533 multiplier, and a switchable filter that keeps the low tones only.
struct AnalyzerRing {
    HighPass in; LowPass rc, rc2; Biquad bump; bool filter = false;
    void prepare(double dt) { in.set(1 / (2 * kPi * 10e-6 * 4.7e3), dt); rc.set(1 / (2 * kPi * 1e3 * .1e-6), dt); rc2.set(1 / (2 * kPi * 33e3 * .1e-6), dt); const double a = 33e3 * .1e-6, b = 4.7e3 * .1e-6; bump.set(1, a + 2 * b, a * b, 1, 2 * b, a * b, dt); }
    double operator()(double x, double c, Trims t) {
        const double pre = rail(in(x * .34) * 47.8, 13.2), vx = rail(pre, 11) + t.b * 1.0, vy = c * 1.65 + t.a * .2, y = vx * vy / 10 * (1 + .004 * vx);
        const double low = rc2(y), f = rail(bump(low) * 2.436, 13.2), plain = rc(y) * .91; return (filter ? f : plain) * kOut;
    }
    static constexpr double kOut = 0.5832;
};

// ---- 1970s: Serge ---- one 3080 whose current the carrier steers, minus the untouched signal. Only one of the two paths bends, so the difference shows.
struct SergeRing {
    HighPass inX, inY; double amp = 0;
    void prepare(double dt) { inX.set(1 / (2 * kPi * .47e-6 * 68e3), dt); inY.set(1 / (2 * kPi * .47e-6 * 48e3), dt); }
    double operator()(double x, double c, Trims t) {
        const double vx = inX(x * 8), vy = inY(c * 2.6), base = vx * .004829 + t.a * .004, steer = vy * .020833 + t.b * .02 + amp * .12;
        const double ota = 2 * kVt * th(base / (2 * kVt)) / .004829 * (1 + th(steer / (2 * kVt))); return rail(ota - vx, 10.5) * kOut;
    }
    static constexpr double kOut = 0.1820;
};

// ---- 1998: moogerfooger MF-102 ---- no drawing is public. Built from the owner's manual: a drive stage that bends gently, a transconductance ring, clean at low level.
struct FoogerRing {
    HighPass in;
    void prepare(double dt) { in.set(6, dt); }
    double operator()(double x, double c, Trims t) {
        const double u = th(in(x) * 1.5 + .03) - .03, sig = th(u * .7 + t.a * .15) / .7, car = th(c * .55 + t.b * .1) / .5; return sig * car * kOut;
    }
    static constexpr double kOut = 0.8575;
};
}
