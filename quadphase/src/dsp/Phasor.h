// Circuit model of the Mu-Tron Bi-Phase, from the factory drawings 77204 (board 1) and board 2.
// Volts, ohms, farads, seconds. Part numbers in the comments are the ones on the drawings; for phasor B, C and D
// the same circuit repeats with other numbers.
#pragma once
#include <algorithm>
#include <cmath>
#include <vector>

namespace qp {

inline double clampd(double x, double lo, double hi) { return x < lo ? lo : (x > hi ? hi : x); }
inline double par(double a, double b) { return a * b / (a + b); }

constexpr double kRail = 13.5;            // where a 4558 on +/-15 V stops
constexpr double kComp = 13.0;            // comparator swing (CR6, CR7 even out the two rails)
constexpr double kThreshold = kComp * 47e3 / 68e3;   // R74/R73, R90/R91: the triangle turns at +/-9 V

// ---- Sweep generators ---------------------------------------------------------------------------------------------
// Integrator and Schmitt trigger. "Sine" on the panel is this triangle; the lamp driver rounds it.
class SweepGenerator {
public:
    // Audio-taper RATE pot (inferred): 15% at the middle.
    static double taper(double x) { return (std::pow(32.1, x) - 1) / 31.1; }
    // Generator 1: voltage controlled. Current into Z12A sets the slope; R66/R69 = 39k/33k, CR1 cancels the bridge diodes.
    static double slope1(double rate, bool pedalRate, double pedal) {
        constexpr double trim = 0.50 / 390e3;                                  // R126, R67: sets the slowest speed
        double i;
        if (pedalRate) {                                                       // R82, R87, R89, R88 + CR8
            const double e = 9.37 * pedal * 430 / 5130.0, rs = par(4.7e3, 430);
            double lo = 0, hi = e / rs;
            for (int k = 0; k < 50; ++k) { const double m = 0.5 * (lo + hi), n = e - rs * m; (n / 10e3 + series(n, 560) > m ? lo : hi) = m; }
            i = 0.5 * (lo + hi);
        } else {
            const double x = taper(rate);                                      // R135 loaded by R65
            i = 15.0 * x / (1 + x * (1 - x) * 25e3 / 47e3) / 47e3;
        }
        return (i + trim) * (39.0 / 33.0) / 0.47e-6;                           // C33
    }
    // Generator 2: R136 picks off part of the comparator's square, R94 and C34 integrate it.
    static double slope2(double rate) {
        const double up = 25e3 * (1 - taper(rate)), lo = 25e3 * taper(rate) + 120;
        const double loaded = par(lo, 39e3);
        return kComp * loaded / (loaded + up) / 39e3 / 0.47e-6;
    }
    static double hertz(double slope) { return slope / (4 * kThreshold); }

    // The switch-position network. first: generator 1 (R75-R77, R128, C36, buffer Z15A). Otherwise generator 2 (R92, C35, R127).
    void prepare(bool first, double fs) {
        dt = 1 / fs; gen1 = first;
        const double tau = first ? par(120e3, kR77) * 0.47e-6 : par(10e3, kR127 + 10560) * 2.2e-6;
        k = 1 - std::exp(-dt / tau);
    }
    void reset() { v = 0; s = -1; f0 = f90 = 0; }
    void step(double slope, bool square) {
        v -= s * slope * dt;
        if (v * s <= -kThreshold) { v = -2 * s * kThreshold - v; s = -s; }
        const double q = -s * (kThreshold - std::fabs(v)), sq = v >= 0 ? 1.0 : -1.0;   // the same waves a quarter cycle early
        f0 += k * (s - f0); f90 += k * (sq - f90);
        if (gen1) {
            const double t = kR77 / (47e3 + kR77), r = kComp * kR77 / (120e3 + kR77);
            out0 = square ? r * f0 : t * v; out90 = square ? r * f90 : t * q;
        } else {
            const double r = kComp * (kR127 + 10560) / (10e3 + kR127 + 10560);
            out0 = square ? r * f0 : v; out90 = square ? r * f90 : q;
        }
    }
    double source() const { return gen1 ? 0 : kR127; }
    double out0 = 0, out90 = 0;                // open-circuit volts; out90 exists only in the Quad-Phase
    static constexpr double kR77 = 47e3 + 11e3;    // R77 + R128 at half
    static constexpr double kR127 = 8.55e3;        // trimmed so both generators sweep equally far
    static double diode(double i) { return 1.752 * 0.02585 * std::log(1 + i / 2.52e-9); }   // 1N4148
private:
    static double series(double e, double r) {  // current through a 1N4148 and a resistor
        if (e <= 0) return 0;
        double lo = 0, hi = e / r;
        for (int k = 0; k < 40; ++k) { const double m = 0.5 * (lo + hi); (m * r + diode(m) < e ? lo : hi) = m; }
        return 0.5 * (lo + hi);
    }
    double dt = 0, v = 0, s = -1, f0 = 0, f90 = 0, k = 0; bool gen1 = true;
    friend class Lamp;
};
constexpr double kSweepPeak = kThreshold * SweepGenerator::kR77 / (47e3 + SweepGenerator::kR77);   // top of a DEPTH pot, about 5 V

// ---- DEPTH pot, sweep reverser and lamp driver ----------------------------------------------------------------------
class Lamp {
public:
    Lamp() {
        // BIAS trim (R130/R131): set so the lamp just stays alight at the dark end of a full-depth sweep.
        bias = 0; bias = (0.02 - drive(-kSweepPeak, 0, 1, false, false)) / (drive0(0, 47e3, 1) - drive0(0, 47e3, 0));
        for (int i = 0; i < kN; ++i) table[i] = solve(kLo + i * kStep);
    }
    // Volts at the driver's + input. hasSync: the stage with the Z15B inverter hanging on its DEPTH pot.
    double drive(double volts, double rs, double depth, bool hasSync, bool reversed) const {
        const double lower = 560 + 10e3 * depth, upper = rs + 10e3 * (1 - depth);      // R137 + R96, R138 + R105
        double e = volts * lower / (lower + upper), r = par(lower, upper);
        if (hasSync) {
            const double load = reversed ? par(39e3, 47e3) : 39e3;                      // R106; R104 stands in for R97 in REV
            e *= load / (load + r); r = par(r, load);
            if (reversed) { e = -e; r = 0; }                                           // Z15B, R106 = R107
        }
        return drive0(e, r + 47e3, bias);
    }
    double milliamps(double vplus) const {
        const double x = clampd((vplus - kLo) / kStep, 0, kN - 1.001); const int i = (int)x; const double t = x - i;
        return table[i] * (1 - t) + table[i + 1] * t;
    }
    double biasVolts() const { return bias; }
private:
    static double drive0(double e, double r, double vb) {       // R97, R102, R103
        const double a = 1 / r, b = 1 / (47e3 + 2.5e3);
        return (e * a + vb * b) / (a + b + 1 / 3.9e3);
    }
    // Z7A and Q1 hold the - input at vplus. CR9 opens the gain from 4 to 26 as it conducts: the "sine" shaping.
    static double solve(double vplus) {
        if (vplus <= 0) return 0;
        const double id = SweepGenerator::series(vplus, 10e3);                         // R99, CR9
        double x = vplus + 220e3 * (vplus / 68e3 + id);                               // R98, R100
        x = std::min(x, kRail - 0.65 - 1.85);                                         // Q1 and the lamp need their share
        return 1e3 * (x / (220 + 1000) + (x - vplus) / 220e3);                        // R101 + R129
    }
    static constexpr int kN = 1024; static constexpr double kLo = -0.2, kStep = 1.7 / (kN - 1);
    double table[kN], bias;
};

// ---- Photocells -----------------------------------------------------------------------------------------------------
// No data sheet survives for the photo pods, so these are typical CdS figures: 25k at 1 mA, slope 0.9,
// 4 ms to brighten, slower to darken the darker it gets.
struct Cell {
    double g = 1e-7;                                        // siemens
    static double steady(double mA) { return (mA > 1e-6 ? std::pow(mA, 0.9) / 25e3 : 0) + 1e-7; }
    void step(double target, double dt) {
        const double tau = target > g ? 0.004 : 0.012 / std::sqrt(g * 1e3);
        g += (target - g) * (1 - std::exp(-dt / tau));
    }
};

// ---- One phasor -----------------------------------------------------------------------------------------------------
class Phasor {
public:
    void prepare(double fs) {
        dt = 1 / fs; h = 0.5 / fs;
        const double g4 = 0.001e-6 / h, g5 = 0.0033e-6 / h;
        gc4 = g4; gc5 = g5; gc12 = 0.47e-6 / h; gc14h = h / 0.15e-6; gc15 = 470e-12 / h;
        const double k1 = 2 * fs * 390e3 * 0.047e-6; hb = k1 / (k1 + 1); ha = (k1 - 1) / (k1 + 1);
        setFeedback(fb); reset();
    }
    void reset() { hx = hy = i4 = i5 = i12 = i13 = v14 = i15 = 0; for (double& x : s) x = 0; out = 0; }
    void setFeedback(double a) {                            // R133: 0 = wiper at ground
        fb = a;
        const double ra = 10e3 * (1 - a) + 1e-3, rb = 10e3 * a + 1e-3, r7 = 6.2e3;
        gp = 1 / (1 / r7 + 1 / 4.7e3 + gc5);                // node P: R7, R6, C5
        const double yw = 1 / ra + 1 / rb + (1 - gp / r7) / r7;
        wj = 1 / (ra * yw); wi = gp / (r7 * yw);            // W = wj J + wi i5
        yj = 1 / 4.7e3 + 1 / ra;                            // R26 and the top of the pot
        const double y = yj - wj / ra + gc12;
        jy = gc12 / y; ji5 = wi / ra / y; ji12 = -1 / y;    // J = jy y6 + ji5 i5 + ji12 i12
    }
    // cells: conductance of each photocell; wet: conductance of the footswitch cell PM1
    void setCells(const double* g, double wetCell) {
        prod = 1;
        for (int i = 0; i < 6; ++i) { k[i] = 1 / (1 + h / 0.0068e-6 * (g[i] + 1 / 220e3)); prod *= 2 * k[i] - 1; }
        rw = 1 / wetCell + kTrim + 4.7e3;
    }
    double process(double in) {
        const double vb = hb * (in - hx) + ha * hy; hx = in; hy = vb;      // C1, R1, buffer Z8A
        // The six stages are linear: y6 = prod x + b
        double b = 0; for (int i = 0; i < 6; ++i) b = (2 * k[i] - 1) * b - 2 * k[i] * s[i];
        // J (after C12) and P (Z8B + input) as functions of y6, then close the loop without a delay
        const double jh = ji5 * i5 + ji12 * i12, pj = gp / 6.2e3 * wj, ph = gp * (i5 + wi * i5 / 6.2e3);
        const double y4 = 1 / 4.7e3 + gc4, gain = 1 + 1 / (4.7e3 * y4);
        const double c0 = -vb / (4.7e3 * y4) + i4 / y4;                     // x8 = gain P + c0
        double x8 = (gain * (pj * (jy * b + jh) + ph) + c0) / (1 - gain * pj * jy * prod);
        x8 = clampd(x8, -kRail, kRail);
        double y = x8;
        for (int i = 0; i < 6; ++i) { const double vp = (y - s[i]) * k[i], o = clampd(2 * vp - y, -kRail, kRail); s[i] = 2 * (y - vp) - s[i]; y = o; }
        const double j = jy * y + jh, w = wj * j + wi * i5, p = gp * (w / 6.2e3 + i5);
        i12 = 2 * gc12 * (y - j) - i12;  i5 = 2 * gc5 * p - i5;
        i4 = 2 * gc4 * (x8 - p) - i4;
        // Z9B, R27, C13
        const double inv = clampd((-j / 4.7e3 + i13) / (1 / 4.7e3 + gc4), -kRail, kRail); i13 = 2 * gc4 * inv - i13;
        // mixing node: R31 from the dry side, the wet side through PM1, R123, C14, R29, and C15 to ground
        const double yw = 1 / (rw + gc14h), m = (vb / 12e3 + (inv - v14) * yw + i15) / (1 / 12e3 + yw + gc15);
        const double cur = (inv - v14 - m) * yw; v14 += 2 * gc14h * cur; i15 = 2 * gc15 * m - i15;
        return out = clampd(m, -kRail, kRail);
    }
    double out = 0;
    static constexpr double kWetOn = 1 / 400.0, kWetOff = 1 / 20e6;
private:
    static constexpr double kTrim = 12e3 - 4.7e3 - 400;     // R123 set for the deepest notches
    double dt = 0, h = 1, fb = 0, gc4 = 0, gc5 = 0, gc12 = 0, gc14h = 0, gc15 = 0, ha = 0, hb = 1;
    double gp = 0, wj = 0, wi = 0, yj = 0, jy = 0, ji5 = 0, ji12 = 0, prod = 1, rw = 12e3, k[6] = {}, s[6] = {};
    double hx = 0, hy = 0, i4 = 0, i5 = 0, i12 = 0, i13 = 0, v14 = 0, i15 = 0;
};

} // namespace qp
