// Electro-Harmonix Polychorus, factory drawing EC7000 (New Sensor Corp., reference dated 12/12/97).
// Part numbers in the comments are the ones on that drawing. Signals are AC around the 7.5 V bias.
#pragma once
#include "Circuit.h"
#include <atomic>

namespace pc {

enum Mode { DoubleTrack, Chorus, Flange, FilterMatrix };     // S2 positions 1-4

struct Knobs {
    double rate = 0.3, width = 0.5, tune = 0.4, feedback = 0;  // all linear pots, 0..1
    int mode = Chorus;
    bool sweepFilter = true, on = true;
};

// U7 A-C (LFO), U7 D (tune), P2 (width), S2, U9 and C37/C36: everything that sets the clock voltage.
class Sweep {
public:
    static constexpr double vRef = 15.0 * 18 / 38, vHigh = 13.5, vLow = 0.02;
    // R47 / C35 slope in V/s per volt across P1, for a knob position 0..1
    static double slopePerVolt(double x) { const double lo = x * 10e3 + 10, hi = (1 - x) * 10e3 + 1e-3; return lo / 10010.0 / (3.9e3 + par(lo, hi)) / 4.7e-6; }
    static double periodSeconds(double x) { const double span = (vHigh - vLow) * 27 / 30; return span / slopePerVolt(x) * (1 / (vHigh - vRef) + 1 / (vRef - vLow)); }
    void prepare(double fs_) { fs = fs_; }
    void reset(double lfoStart = 7.4, bool rising = true) { tri = lfoStart; high = !rising; cv = c36 = -1; }
    void set(const Knobs& k) {
        mode = k.mode;
        // Rate: P1 with R46 at its foot feeds the integrator R47 / C35.
        slope = slopePerVolt(k.rate) / fs;
        // Tune: R50, R51 || P3, R52, with R53 + R54 hanging between the top rail and the tune buffer.
        const double p = par(13e3, 50e3), a = (k.tune * p + 1.1e3) / (p + 1.1e3);   // tune voltage / top voltage
        top = 15.0 / 1.8e3 / (1 / 1.8e3 + 1 / (p + 1.1e3) + (1 - a) / 81.8e3);
        tuneV = a * top;
        // Width crossfades from the tune voltage to the sweep, through R49 (and R48 with the sweep filter in).
        width = k.width;
        const double rs = 500e3 * width * (1 - width) + (k.sweepFilter ? par(100e3, 2.2e6) : 100e3);
        const double gt = 1 / rs, gb = mode == Chorus ? 1 / 1.5e6 : 0;             // R55 pulls up in CHORUS only
        cap = k.sweepFilter ? 2.67e-6 : 0.47e-6;
        wGain = gt / (gt + gb); wTop = gb / (gt + gb) * top;
        coef = 1 - std::exp(-(gt + gb) / (cap * fs));
        direct = mode == FilterMatrix ? tuneV : (tuneV * 75 + top * 6.8) / 81.8;    // U9 follower in DOUBLE TRACK
        slew = 0.02 / cap / fs;                                                      // op-amp current limit into C37
        if (k.sweepFilter != filter && cv >= 0) { if (k.sweepFilter) cv = (0.47 * cv + 2.2 * c36) / 2.67; filter = k.sweepFilter; }
        filter = k.sweepFilter;
        c36Coef = 1 - std::exp(-1 / (2.2e6 * 2.2e-6 * fs));
    }
    double process() {
        tri -= ((high ? vHigh : vLow) - vRef) * slope;
        // Schmitt trigger U7 A: R44 from its own output, R45 from the triangle.
        const double vp = ((high ? vHigh : vLow) * 27 + tri * 30) / 57;
        if (high && vp < vRef) high = false; else if (!high && vp > vRef) high = true;
        tri = clampd(tri, vLow, vHigh);
        const double wiper = tuneV + width * (tri - tuneV);
        const bool swept = mode == Chorus || mode == Flange;
        const double target = swept ? wiper * wGain + wTop : direct;
        if (cv < 0) cv = c36 = target;
        if (swept) cv += (target - cv) * coef; else cv += clampd(target - cv, -slew, slew);
        if (filter) c36 = cv; else c36 += (wiper - c36) * c36Coef;                   // R48 keeps C36 charged
        return cv;
    }
    double tri = 7.4, tuneV = 0, top = 0;
private:
    double fs = 96000, slope = 0, width = 0, coef = 0, wGain = 1, wTop = 0, direct = 0, slew = 0, cap = 1e-6, cv = -1, c36 = -1, c36Coef = 0;
    int mode = 0; bool high = false, filter = false;
};

// Q2 charges C38 until the LM311 trips at the clock voltage; D7 empties it; the 4013 divides by two.
struct Clock {
    static constexpr double c38 = 68e-12, vRestart = 0.65, tReset = 0.35e-6;       // restart level and reset time inferred
    static double current() {                                                       // TRIM8: 100 us at TP1, TUNE full up
        const double p = par(13e3, 50e3), top = 15 * (p + 1.1e3) / (p + 2.9e3);
        return c38 * (top - vRestart) / (50e-6 - tReset);
    }
    static double period(double v) { static const double i = current(); return 2 * (c38 * std::max(v - vRestart, 0.05) / i + tReset); }
};

class Unit {
public:
    void prepare(double fs_, double lfoStart = 7.4, bool rising = true) {
        fs = fs_; start = lfoStart; up = rising;
        input.clear();                                 // C1 R2 into U1 A is handled as a gain, a low cut and a high cut
        input.R(1, 2, 680e3); input.C(2, 0, 27e-12); input.solve(fs, {2});
        inHp.set(390e3, 33e-9, fs);
        emph.clear();                                  // U1 B: current through R10, R9 || C5, C6 sets the boost
        emph.R(1, 2, 10e3); emph.R(2, 3, 20e3); emph.C(2, 3, 15e-9); emph.C(3, 4, 4.7e-6); emph.R(4, 0, 1e-1); emph.solve(fs, {4});
        c7.set(20e3, 1e-6, fs); c23.set(20e3, 1e-6, fs); c31.set(100e3, 1e-6, fs);
        aa.clear();                                    // R11 C12, then U3 A with R14 R15 C14 C15
        aa.R(1, 2, 1e3); aa.C(2, 0, 39e-9); aa.R(2, 3, 18e3); aa.C(3, 5, 5e-9); aa.R(3, 4, 18e3); aa.C(4, 0, 1.2e-9); aa.follower(4, 5); aa.solve(fs, {5});
        for (int i = 0; i < 2; ++i) {                  // gain trim, C18/C19, U3 B with R25 R26 C20 C21, then R27 C22
            const double pot = i ? 50e3 : 200e3, pull = i ? 62e3 : 200e3, x = (1 - trim[i]) * (pot + pull) / pot;
            auto& n = post[i]; n.clear();
            n.R(1, 2, par(pot * x, pot * (1 - x) + pull)); n.C(2, 3, 10e-9); n.R(3, 0, 1.1e6); n.R(3, 4, 180e3); n.C(4, 6, 330e-12);
            n.R(4, 5, 220e3); n.C(5, 0, 100e-12); n.follower(5, 6); n.R(6, 7, 360); n.C(7, 0, 68e-9); n.R(7, 0, par(10e3, 20e3));
            n.solve(fs, {7});
        }
        env = 1 - std::exp(-1 / (10e3 * 1e-6 * fs));   // C10 / C26 with the 10 k inside the NE570
        smooth = 1 - std::exp(-kStep / (0.015 * fs));
        fade = 1 / (0.005 * fs);
        led = std::exp(-1 / (0.05 * fs));
        sweep.prepare(fs);
        reset();
    }
    void reset() {
        for (Network* n : {&input, &emph, &aa, &post[0], &post[1], &mix}) n->reset();
        for (HighPass* h : {&inHp, &c7, &c23, &c31}) h->reset();
        long_.reset(); short_.reset(); sweep.reset(start, up);
        cur = k; fbSolved = -1; eC = eX = 0; ledCap = lamp = 0; count = 0; sel = k.mode >= Flange ? 1 : 0; wetOn = k.on ? 1 : 0;
        control();
    }
    // vin: volts at the input jack. main and stereo: volts at the two output jacks.
    void process(double vin, double& mainOut, double& stereoOut) {
        if (--count <= 0) control();
        const double a = clampd(-input.process(inHp.process(vin) * (680.0 / 390)), -kSwing, kSwing);       // node A, U1 A

        // Clock and delay lines. Both chips run all the time; S2-B picks one.
        const double tp1 = Clock::period(sweep.process());
        period = tp1;
        const double ticks = 1 / (tp1 * fs);
        const double y0 = post[0].process(trim[0] * long_.process(toBbd, ticks)), y1 = post[1].process(trim[1] * short_.process(toBbd, ticks));
        const double want = k.mode >= Flange ? 1 : 0;
        sel += clampd(want - sel, -fade, fade);
        const double y = y0 + sel * (y1 - y0);

        // Expander, NE570 half 2: 29.1 k of feedback instead of 20 k makes it 3.3 dB hotter.
        const double e = clampd(-c23.process(y) * (eX + kFloor) * 2 * 29.1e3 / kCell, -kSwing, kSwing);
        eX += (std::fabs(y) - eX) * env;

        // De-emphasis, MIX trim, FEEDBACK pot with its bright cap, and both output mixers, solved together.
        const double u[2] = {a, e}; double o[3];
        mix.process(u, o);

        const double p5 = o[0];
        const double b = clampd(p5 + 30e3 * emph.process(p5) / 1e-1, -kSwing, kSwing);                     // U1 B
        // Compressor, NE570 half 1.
        const double c = clampd(-c7.process(b) * kCell / (2 * 20e3) / (eC + kFloor), -5.6, 5.6);
        eC += (std::fabs(c) - eC) * env;
        toBbd = clampd(aa.process(c), -kSwing, kSwing);

        // Overload lamp: C34 and D1 clamp the signal onto Q1's base.
        const double vb = (toBbd - ledCap) * 12.0 / 22;
        const double ib = vb > 0.62 ? (vb - 0.62) / 5.5e3 : (vb < -0.6 ? (vb + 0.6) / 5.5e3 : 0);
        ledCap += ((toBbd - ledCap) / 22e3 + ib) / (1e-6 * fs);
        lamp = std::max(lamp * led, clampd(ib * 400 / 0.01, 0, 1));

        // U6 inverts the wet signal; its + input only sees node A below 1.6 Hz (R34, C31).
        const double u6 = clampd(2 * (a - c31.process(a)) - o[1], -kSwing, kSwing);
        const double w = wetOn += clampd((k.on ? 1.0 : 0.0) - wetOn, -fade, fade);
        mainOut = vin + w * (0.5 * (a + u6) - vin);
        stereoOut = vin + w * (o[2] - vin);
    }
    Knobs k;
    double period = 1e-4, lamp = 0;                    // clock period at TP1, overload lamp 0..1
    double delaySeconds() const { return period * (k.mode >= Flange ? 128 : 1024); }
    const Sweep& lfo() const { return sweep; }
    double wet = 0;
private:
    static constexpr int kStep = 16;
    static constexpr double kSwing = 6.0;              // TL072 / 5534 on a single 15 V supply
    static constexpr double kCell = 10e3 * 20e3 * 140e-6;   // NE570: R1 R2 IB
    static constexpr double kFloor = 0.003;            // rectifier error that ends the 2:1 law at low level
    static constexpr double kMixTrim = 300;            // TRIM7
    // Gain trims 3 and 6: wet equals dry at 400 mVp-p, 400 Hz with FEEDBACK at zero.
    static constexpr double trim[2] = {0.938, 0.930};

    void control() {
        count = kStep;
        auto go = [&](double& x, double t) { x += (t - x) * smooth; if (std::fabs(t - x) < 1e-5) x = t; };
        go(cur.rate, k.rate); go(cur.width, k.width); go(cur.tune, k.tune); go(cur.feedback, k.feedback);
        cur.mode = k.mode; cur.sweepFilter = k.sweepFilter;
        sweep.set(cur);
        if (cur.feedback == fbSolved) return;
        fbSolved = cur.feedback;
        auto& n = mix; n.clear();                      // 1: node A, 2: expander output, 6: wet bus, 7: feedback wiper, 9: U1 B +
        n.R(2, 3, 510); n.C(3, 4, 0.22e-6); n.R(4, 0, 510); n.C(3, 5, 2.2e-6); n.R(5, 6, kMixTrim);
        n.C(6, 7, 3.3e-9); n.R(6, 7, 50e3 * (1 - fbSolved) + 1); n.R(7, 0, 50e3 * fbSolved + 1);
        n.C(7, 8, 1e-6); n.R(8, 9, 100e3); n.R(1, 9, 100e3);
        n.C(6, 10, 1e-6); n.R(10, 0, 100e3);           // R38 into U6's virtual ground
        n.R(6, 11, 10e3); n.R(11, 12, 10e3); n.C(12, 1, 2.2e-6);
        n.solve(fs, {9, 10, 11});
    }

    Network input, emph, aa, post[2], mix{2};
    HighPass inHp, c7, c23, c31;
    Bbd long_{2048, 0.15}, short_{256, 0.02};          // MN3008, MN3009
    Sweep sweep; Knobs cur;
    double fs = 96000, start = 7.4, env = 0, smooth = 0, fade = 0, led = 0, fbSolved = -1, eC = 0, eX = 0, toBbd = 0, ledCap = 0, sel = 0, wetOn = 1;
    int count = 0; bool up = true;
};

enum OutputMode { BothJacks, MainOnly, TwoPedals };

struct Settings { Knobs k; double inputDb = 0, outputDb = 0; int output = BothJacks; };

// Host-rate wrapper. 0 dBFS is 2 V at the jack, so the factory test signal (400 mVp-p) is a -20 dBFS sine.
class Engine {
public:
    static constexpr double kVolts = 2.0;
    void prepare(double sr) {
        over = sr < 80000; fs = sr;
        for (int i = 0; i < 2; ++i) { u[i].k = s.k; u[i].prepare(over ? 2 * sr : sr, i ? 7.4 : 7.4, i == 0); }
        for (auto& h : hb) h.reset();
        gIn = db(s.inputDb); gOut = db(s.outputDb); two = s.output == TwoPedals;
    }
    int latency() const { return over ? Halfband::latency : 0; }
    void process(const float* inL, const float* inR, float* l, float* r, int n) {
        for (auto& x : u) x.k = s.k;
        const double ti = db(s.inputDb), to = db(s.outputDb), c = 1 - std::exp(-1 / (0.01 * fs));
        const bool pair = s.output == TwoPedals;
        if (pair && !two) { hb[1].reset(); hb[3].reset(); u[1].reset(); }
        two = pair;
        for (int i = 0; i < n; ++i) {
            gIn += (ti - gIn) * c; gOut += (to - gOut) * c;
            const double x0 = inL[i], x1 = inR[i];
            double a, b, t;
            if (pair) { a = one(0, x0, t); b = one(1, x1, t); }
            else { a = one(0, 0.5 * (x0 + x1), t); b = s.output == MainOnly ? a : t; }
            l[i] = (float)(a * gOut); r[i] = (float)(b * gOut);
        }
        lamp = (float)std::max(u[0].lamp, pair ? u[1].lamp : 0.0); delay = (float)u[0].delaySeconds(); clock = (float)(1 / u[0].period);
    }
    Settings s;
    std::atomic<float> lamp{0}, delay{0}, clock{0};
private:
    static double db(double x) { return std::pow(10.0, x / 20); }
    double one(int i, double x, double& stereo) {
        x *= gIn * kVolts;
        double m0, m1, s0, s1;
        if (!over) { u[i].process(x, m0, s0); stereo = s0 / kVolts; return m0 / kVolts; }
        double a, b; hb[i].up(x, a, b);
        u[i].process(a, m0, s0); u[i].process(b, m1, s1);
        const double m = hb[2 + i].down(m0, m1);
        stereo = i == 0 ? hb[4].down(s0, s1) / kVolts : 0;
        return m / kVolts;
    }
    Unit u[2]; Halfband hb[5]; bool over = true, two = false; double fs = 48000, gIn = 1, gOut = 1;
};

} // namespace pc
