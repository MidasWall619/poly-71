// The eight ring modulators. Each takes a signal and a carrier, both about -1 to 1, turns them into the volts its circuit works with, and gives back
// the ring's output at the same scale. Part names (R8, pin 9 ...) are those of the drawings listed in the README.
#pragma once
#include "Bends.h"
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
        in.flux = out.flux = other.flux = 0; for (int i = 0; i < kParts; ++i) bent.v[i] = kPart[w][i].stock; cores();
        v[0] = v[1] = v[2] = 0; build(0, 0);
    }
    void parts(int metal, const int (&way)[4]) { type = &table(metal); push = wiring == BodeWay ? (metal == 2 ? 2.6 : metal == 3 ? 8.0 : 1.0) : 1.0; for (int i = 0; i < 4; ++i) d[i] = way[i] == 0 ? 1 : way[i] == 1 ? -1 : 0; any = d[0] || d[1] || d[2] || d[3]; }
    void swap(const double (&v2)[kParts]) { for (int i = 0; i < kParts; ++i) bent.v[i] = v2[i]; cores(); build(balP, balQ); }
    Bent bent;
    void balance(double p, double q) { if (std::abs(p - balP) > 1e-5 || std::abs(q - balQ) > 1e-5) build(p, q); }
    double operator()(double x, double c, Trims t) {
        if (wiring == Cowan) { const double a = bent.at(0, in(x * kCowanIn), bent.v[0]), b = bent.at(1, c * kCowanCarrier + t.a * 1.2, bent.v[1]), y = bent.at(2, volts(a, b), 300); return bent.at(3, out(y), 300) * kCowanOut; }
        const double a = bent.at(0, in(x * kBodeIn) * push, bent.v[0]), b = bent.at(1, other(c * kBodeCarrier) * push, bent.v[1]), y = bent.at(2, volts(a, b), 1500); return bent.at(3, y, 1500) * kBodeOut / push;
    }
    // The bare circuit between the transformers: volts behind the signal winding and behind the carrier, volts at the load.
    double volts(double x, double c) {
        x = std::clamp(x, -200.0, 200.0); c = std::clamp(c, -200.0, 200.0); double j[3]; for (int i = 0; i < 3; ++i) j[i] = px[i] * x + pc[i] * c;
        if (any) for (int it = 0; it < 12; ++it) {
            const double dv[4] = { v[0] - v[2], v[2] - v[1], v[1], -v[0] }; double f[3], m[3][3];
            for (int r = 0; r < 3; ++r) { f[r] = -j[r]; for (int s = 0; s < 3; ++s) { m[r][s] = g[r][s]; f[r] += g[r][s] * v[s]; } }
            static constexpr int from[4] = { 0, 2, 1, 3 }, to[4] = { 2, 1, 3, 0 };
            for (int k = 0; k < 4; ++k) if (d[k]) { double i, s; type->at(dv[k] * d[k], i, s); i *= d[k]; const int p = from[k], q = to[k];
                if (p < 3) { f[p] += i; m[p][p] += s; } if (q < 3) { f[q] -= i; m[q][q] += s; } if (p < 3 && q < 3) { m[p][q] -= s; m[q][p] -= s; } }
            const double err = solve(m, f); if (err < 2e-6) break;
        } else { double m[3][3], f[3]; for (int r = 0; r < 3; ++r) { f[r] = -j[r]; for (int s = 0; s < 3; ++s) { m[r][s] = g[r][s]; f[r] += g[r][s] * v[s]; } } solve(m, f); }
        if (!std::isfinite(v[0] + v[1] + v[2])) v[0] = v[1] = v[2] = 0;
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
    void cores() {
        auto low = [&](int i, double ohms) { return std::min(ohms / (2 * kPi * bent.v[i]), .1 / dt); };
        if (wiring == Cowan) { in.set(low(4, 600), 9000, .55, dt); out.set(low(5, 600), 9000, .5, dt); } else { in.set(low(5, 600), 19000, 1.1, dt); other.set(low(5, 600), 19000, 1.1, dt); }
    }
    void build(double p, double q) {
        balP = p; balQ = q; double r[kParts]; for (int i = 0; i < kParts; ++i) r[i] = std::clamp(bent.v[i], 1.0, 1e7);
        double G[6][6] {}, Jx[6] {}, Jc[6] {};
        auto stamp = [&](double c, std::array<double, 6> u, double* e, double volts) { for (int i = 0; i < 6; ++i) for (int k = 0; k < 6; ++k) G[i][k] += c * u[(size_t) i] * u[(size_t) k]; if (e) for (int i = 0; i < 6; ++i) e[i] += c * volts * u[(size_t) i]; };
        // node order: a1 a2 b1 wa wb b2
        const double la = .5 * (1 + .2 * p), lb = .5 * (1 + .2 * q); stamp(1e-9, { 1, 0, 0, 0, 0, -1 }, nullptr, 0);
        if (wiring == Cowan) {          // 600 ohm lines; the carrier sits between the middles of the windings, each 30 ohms
            stamp(1 / r[0], { 1, -1, 0, 0, 0, 0 }, Jx, 1); stamp(1 / r[3], { 0, 0, 1, 0, 0, -1 }, nullptr, 0);
            stamp(1 / r[2], { la, 1 - la, 0, -1, 0, 0 }, nullptr, 0); stamp(1 / r[2], { 0, 0, lb, 0, -1, 1 - lb }, nullptr, 0); stamp(1 / r[1], { 0, 0, 0, 1, -1, 0 }, Jc, 1);
        } else {                        // both tones on the windings, sound from between the sliders of the two pots, 1k each, into 10k
            stamp(1 / r[0], { 1, -1, 0, 0, 0, 0 }, Jx, 1); stamp(1 / r[1], { 0, 0, 1, 0, 0, -1 }, Jc, 1); stamp(1 / r[2], { 1, -1, 0, 0, 0, 0 }, nullptr, 0); stamp(1 / r[3], { 0, 0, 1, 0, 0, -1 }, nullptr, 0);
            stamp(4 / r[2], { la, 1 - la, 0, -1, 0, 0 }, nullptr, 0); stamp(4 / r[3], { 0, 0, lb, 0, -1, 1 - lb }, nullptr, 0); stamp(1 / r[4], { 0, 0, 0, 1, -1, 0 }, nullptr, 0);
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
    HighPass inA, inB, out; double last = 0, dt = 1e-5, gainA = 0, gainB = 0, degen = 0, load = 0; Bent bent;
    void prepare(double step) { dt = step; out.set(1 / (2 * kPi * 16e-6 * 6200), dt); last = inA.s = inB.s = out.s = 0; double v[kParts]; for (int i = 0; i < kParts; ++i) v[i] = kPart[2][i].stock; swap(v); }
    void swap(const double (&v)[kParts]) { for (int i = 0; i < kParts; ++i) bent.v[i] = v[i]; inA.set(1 / (2 * kPi * v[0] * 7300), dt); inB.set(1 / (2 * kPi * v[2] * 8700), dt); gainA = .064117 * 7270 / (v[1] + 470); gainB = .28278 * 9500 / (v[3] + 2700); degen = .13998 * (2 * v[4] + 180) / 2180; load = 5.593 * v[5] / 47e3; }
    double operator()(double x, double c, Trims t) {
        const double a = inA(x * 1.1), b0 = inB(c * .42), base = bent.at(0, gainA * a, 440), b = bent.at(1, gainB * b0, 1900); double z = last;
        for (int it = 0; it < 12; ++it) { const double u = th((b - degen * z) / (2 * kVt)), d = (z - u) / (1 + degen / (2 * kVt) * (1 - u * u)); z -= d; if (std::abs(d) < 1e-7) break; } last = z = std::clamp(z, -1.0, 1.0);
        const double top = 5.6 * bent.supply, p = bent.at(2, rail(-load * bent.supply * th(base / (2 * kVt)) * z, 12 * bent.supply), 19e3);
        return -bent.at(3, out(std::clamp(p * (1 - .0064 * p), -top, top) + (.0035 + .6 * t.b) * a + (.004 + .6 * t.a) * b0), 1200) * kOut;
    }
    static constexpr double kOut = 0.2762;
};

// ---- 1970: ARP 4014 ---- a pair of NPN and a pair of PNP transistors, one for each half of the carrier, each with its own null trimmer.
struct ArpRing {
    HighPass acX, acY; LowPass top; bool dc = false; double dt = 1e-5, divide = 0, gain = 0; Bent bent;
    void prepare(double step) { dt = step; acX.s = acY.s = top.s = 0; double v[kParts]; for (int i = 0; i < kParts; ++i) v[i] = kPart[3][i].stock; swap(v); }
    void swap(const double (&v)[kParts]) { for (int i = 0; i < kParts; ++i) bent.v[i] = v[i]; acX.set(1 / (2 * kPi * v[0] * (v[1] + v[2])), dt); acY.set(1 / (2 * kPi * v[3] * (v[4] + 220)), dt); divide = v[2] / (v[1] + v[2]); gain = 1 / (1 / v[5] + 1 / 150.6e3); top.set(1 / (2 * kPi * 50e-12 * gain), dt); }
    double operator()(double x, double c, Trims t) {
        double vx = x * 7, vy = c * 5; const double hx = acX(vx), hy = acY(vy); if (!dc) { vx = hx; vy = hy; }
        const double base = std::clamp(bent.at(0, vx * divide, 220), -5.0, 5.0), iy = rail(bent.at(1, vy, bent.v[4]), 15) / (bent.v[4] + 220);          // R30 47k into R3 220; R32 18k into A1
        const double most = .8e-3 * bent.supply, dead = .6e-6, tail = std::clamp(iy > dead ? iy - dead : iy < -dead ? iy + dead : 0, -most, most);     // what R10 (1M) takes before the pairs wake up; what A1 can give through R8
        const double off = (tail > 0 ? t.a : t.b) * .0068;                                          // POS / NEG NULL: 15 V through 1.5M into 680 ohms
        const double y = bent.at(2, tail * th((base + off) / (2 * kVt)) * 82e3, 82e3); return bent.at(3, rail(top(y * gain / 82e3), 13.5 * bent.supply), 1000) * kOut;      // R16 180k, gain trimmer
    }
    static constexpr double kOut = 0.0859;
};

// ---- 1971: Oberheim's RM-1A for Maestro ---- a 1495 multiplier between two op-amps, and a JFET that shorts the output while nobody plays.
struct MaestroRing {
    HighPass in, mid; double gate = 0, up = 0, down = 0, squelch = .35, open = 1, dt = 1e-5, pre1 = 13, post = 48, load = 3300, share = .909; Bent bent;
    void prepare(double step) { dt = step; mid.set(1 / (2 * kPi * 20e-6 * 94e3), dt); gate = in.s = mid.s = 0; double v[kParts]; for (int i = 0; i < kParts; ++i) v[i] = kPart[4][i].stock; swap(v); }
    void swap(const double (&v)[kParts]) { for (int i = 0; i < kParts; ++i) bent.v[i] = v[i]; in.set(1 / (2 * kPi * v[0] * 50e3), dt); pre1 = 13 * (1 + v[1] / 1000) / 48; share = v[3] / (v[3] + 1e3); up = 1 - std::exp(-dt / (1e3 * share * v[2])); down = 1 - std::exp(-dt / (v[3] * v[2])); load = std::min(v[4], 1e6); post = 1 + v[5] / 1000; }
    double operator()(double x, double c, Trims t) {
        const double s = bent.supply, pre = bent.at(0, rail(in(x) * pre1, 13 * s), 300);
        // rectifier, x10, and a peak holder of 20 uF: 20 ms up through 1k, 200 ms down through 10k
        const double want = std::min(13.0 * s, 10 * std::abs(pre) + (1 - 1.6 * squelch) * 4); if ((want - .6) * share > gate) gate += up * ((want - .6) * share - gate); else gate -= down * gate;
        const double fet = 1 - std::max(gate, 0.0) / 3.4; open = fet > 0 ? 1 / (1 + 47e3 * fet / 420) : 1;       // 2N4360 against 47k
        const double vx = rail(pre * .723, 12 * s) + t.a * .6, vy = rail(bent.at(1, c * 2.05, 23e3), 12 * s) + t.b * .25;                 // pins 4 and 9 against the null trimmers on 8 and 12
        const double chip = rail(vx * vy / (10e3 * 10e3 * 1.2e-3 * s) * load, 6 * s); return bent.at(3, rail(bent.at(2, mid(chip) * open, 30e3) * post, 13 * s), 10e3) * kOut;
    }
    static constexpr double kOut = 0.0472;
};

// ---- 1973: Electro-Harmonix Frequency Analyzer ---- 741 preamplifier, AD533 multiplier, and a switchable filter that keeps the low tones only.
struct AnalyzerRing {
    HighPass in; LowPass rc, rc2; Biquad bump; bool filter = false; double dt = 1e-5, pre1 = 47.8; Bent bent;
    void prepare(double step) { dt = step; in.s = rc.s = rc2.s = 0; bump = {}; double v[kParts]; for (int i = 0; i < kParts; ++i) v[i] = kPart[5][i].stock; swap(v); }
    void swap(const double (&v)[kParts]) {
        for (int i = 0; i < kParts; ++i) bent.v[i] = v[i]; pre1 = 1 + v[0] / 4700; in.set(1 / (2 * kPi * v[1] * 4.7e3), dt); rc.set(1 / (2 * kPi * 1e3 * v[2]), dt);
        const double r = std::min(v[3], 1e7), q = std::min(v[5], 1e7), k = std::min(v[4], 1e-3), a = r * k, b = q * k; rc2.set(1 / (2 * kPi * r * k), dt); bump.set(1, a + 2 * b, a * b, 1, 2 * b, a * b, dt);
    }
    double operator()(double x, double c, Trims t) {
        const double s = bent.supply, pre = bent.at(0, rail(in(x * .34) * pre1, 13.2 * s), 300), vx = rail(pre, 11 * s) + t.b * 1.0, vy = rail(bent.at(1, c * 1.65, 23e3), 11 * s) + t.a * .2, y = bent.at(2, rail(vx * vy / 10 * (1 + .004 * vx), 12 * s), 1000);
        const double low = rc2(y), f = rail(bump(low) * 2.436, 13.2 * s), plain = rc(y) * .91; return bent.at(3, filter ? f : plain, 1000) * kOut;
    }
    static constexpr double kOut = 0.5832;
};

// ---- 1970s: Serge ---- one 3080 whose current the carrier steers, minus the untouched signal. Only one of the two paths bends, so the difference shows.
struct SergeRing {
    HighPass inX, inY; double amp = 0, dt = 1e-5, divX = 0, divY = 0, ratio = 1; Bent bent;
    void prepare(double step) { dt = step; inX.s = inY.s = 0; double v[kParts]; for (int i = 0; i < kParts; ++i) v[i] = kPart[6][i].stock; swap(v); }
    void swap(const double (&v)[kParts]) { for (int i = 0; i < kParts; ++i) bent.v[i] = v[i]; inX.set(1 / (2 * kPi * v[0] * 68e3), dt); inY.set(1 / (2 * kPi * v[2] * 48e3), dt); divX = 330 / (v[1] + 330); divY = 1000 / (v[3] + 1000); ratio = 2200 / v[4] * v[5] / 68e3 / (330 / 68330.0); }
    double operator()(double x, double c, Trims t) {
        const double s = bent.supply, vx = inX(x * 8), vy = inY(c * 2.6), base = bent.at(0, vx * divX, 330) + t.a * .004, steer = bent.at(1, vy * divY, 1000) + t.b * .02 + amp * .12;
        const double ota = bent.at(2, 2 * kVt * th(base / (2 * kVt)) * std::min(ratio, 1e5) * s * (1 + th(steer / (2 * kVt))), 5e3); return bent.at(3, rail(ota - vx, 10.5 * s), 330) * kOut;
    }
    static constexpr double kOut = 0.1820;
};

// ---- 1998: moogerfooger MF-102 ---- no drawing is public. Built from the owner's manual: a drive stage that bends gently, a transconductance ring, clean at low level.
// Its six parts are therefore ours too: what such a circuit must have somewhere.
struct FoogerRing {
    HighPass in, inC; LowPass top; double dt = 1e-5, drive = 1.5, sigR = 1, carR = 1; Bent bent;
    void prepare(double step) { dt = step; in.s = inC.s = top.s = 0; double v[kParts]; for (int i = 0; i < kParts; ++i) v[i] = kPart[7][i].stock; swap(v); }
    void swap(const double (&v)[kParts]) { for (int i = 0; i < kParts; ++i) bent.v[i] = v[i]; in.set(.6e-6 / v[0], dt); drive = std::min(1.5 * v[1] / 10e3, 1e4); sigR = 10e3 / v[2]; inC.set(1.6e-7 / v[3], dt); carR = 10e3 / v[4]; top.set(6e4 * 1e-9 / v[5], dt); }
    double operator()(double x, double c, Trims t) {
        const double s = bent.supply, u = s * (th(in(x) * drive / s + .03) - .03), sig = th(bent.at(0, u, 2000) * sigR * .7 + t.a * .15) / .7, car = th(bent.at(1, inC(c), 2000) * carR * .55 + t.b * .1) / .5;
        return bent.at(3, rail(top(bent.at(2, sig * car * s, 2000)), 8 * s), 600) * kOut;
    }
    static constexpr double kOut = 0.8575;
};
}
