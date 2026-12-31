// Delay-line sections. Clock periods and LFO timings are the values printed at the test points.
#pragma once
#include "Circuit.h"

namespace voc {

struct Lfo {
    double p = 0, inc = 0;
    void set(double seconds, double fs, double phase) { inc = 1.0 / (seconds * fs); p = phase; }
    double phase() { p += inc; if (p >= 1) p -= 1; return p; }
    double tri() { const double x = phase(); return x < 0.5 ? 4 * x - 1 : 3 - 4 * x; }
    double sine() { return std::sin(2 * kPi * phase()); }
};

struct EnsembleInputs { double vocoder = 0, human = 0, strings = 0, organ = 0; };
struct EnsembleSwitches { bool vocoder = true, human = true; int organ = 2; };   // organ: 0 dry, 1 vibrato, 2 ensemble

// ETH16 (VP-330): 2:1 compressor, vibrato BBDs, four 512-stage BBDs in two stereo pairs, 1:2 expander.
class EnsembleVp {
public:
    void prepare(double fs) {
        for (auto& b : vib) b.prepare(fs, 256);
        for (auto& b : ens) b.prepare(fs, 512);
        for (auto& f : inLp) f.setLow(1.0 / (2 * kPi * 6.8e3 * .0033e-6), fs);
        for (auto& f : vibLp) setSallenKey(f, 22e3, 22e3, .0022e-6, 330e-12, fs);
        for (int i = 0; i < 4; ++i) { setSallenKey(lpA[i], 15e3, 22e3, 680e-12, 560e-12, fs); setSallenKey(lpB[i], 22e3, 22e3, .0015e-6, 220e-12, fs); }
        slow[0].set(3.9, fs, 0.1); slow[1].set(4.6, fs, 0.55); fast[0].set(0.150, fs, 0); fast[1].set(0.175, fs, 0.3);
        det.prepare(4.7e6 * .022e-6, 0, fs);
        compC = onePoleCoef(220e3 * .022e-6, fs); expC = onePoleCoef(4.7e-6 * par(27e3, 8.2e3), fs);
        reset();
    }
    void reset() {
        for (auto& b : vib) b.reset();
        for (auto& b : ens) b.reset();
        for (auto& f : inLp) f.reset();
        for (auto& f : vibLp) f.reset();
        for (int i = 0; i < 4; ++i) { lpA[i].reset(); lpB[i].reset(); } det.v = 0; vc = ve = 0; last = 0;
    }
    // vibrato: -1..1 (LFO x DEPTH). Clock 8-12 us at full depth.
    void process(const EnsembleInputs& in, const EnsembleSwitches& sw, double vibrato, double& l, double& r) {
        vc += (det.process(last, false) - vc) * compC;
        ve += (vc - ve) * expC;
        const double g = 1.0 / (vc + 0.05);
        const double x[4] = {in.vocoder * 32.4 * g, in.human * 16.2 * g, in.strings * 10.8 * g, in.organ * 16.2 * g};
        double y[4]; last = 0;
        for (int i = 0; i < 4; ++i) { y[i] = clampd(x[i], -kRail, kRail); last += std::fabs(y[i]); }
        const double tv = 10.0 + 2.0 * vibrato;
        double a = y[2] * (100.0 / 470), b = a, dry = 0;
        const int mode[4] = {sw.vocoder ? 2 : 1, sw.human ? 2 : 1, 0, sw.organ};
        static const int line[4] = {0, 1, -1, 2};
        for (int i = 0; i < 4; ++i) {
            if (line[i] < 0) continue;
            const int n = line[i];
            const double d = y[i] / 5.85;                                // 33 k into 6.8 k, then the 0.022 uF coupling cap
            const double v = vibLp[n].lp(vib[n].process(inLp[4 + n].lp(d), tv));
            if (mode[i] == 2) { a += d * (100.0 / 68); b += v; }
            else dry += (mode[i] == 1 ? v : d) * (100.0 / 47);
        }
        double o[2];
        for (int c = 0; c < 2; ++c) {
            const double tr = slow[c].tri(), sn = fast[c].sine();
            const double t1 = 10.3 - 5.0 * tr - 0.9 * sn, t2 = 10.0 + 5.0 * tr; // TP9/11: 4.4-16.2 us, TP10/12: 5-15 us
            const int k = 2 * c;
            const double e1 = lpB[k].lp(lpA[k].lp(ens[k].process(inLp[k].lp(a), t1)));
            const double e2 = lpB[k + 1].lp(lpA[k + 1].lp(ens[k + 1].process(inLp[k + 1].lp(b), t2)));
            o[c] = ota((e1 + e2 + dry) * 470.0 / 100e3, ve / 35.2e3, 66e3);
        }
        l = o[0]; r = o[1];
    }
private:
    Bbd vib[3], ens[4]; OnePole inLp[7]; TwoPole vibLp[3], lpA[4], lpB[4]; Lfo slow[2], fast[2]; PeakHold det;
    double compC = 0, expC = 0, vc = 0, ve = 0, last = 0;
};

// FL-19 (SVC-350): two dual 512-stage chips. Each chip's second half is fed from its first, and the
// channels take one short and one long tap each.
class EnsembleSvc {
public:
    void prepare(double fs) {
        for (auto& b : line) b.prepare(fs, 512);
        for (auto& f : inLp) f.setLow(1.0 / (2 * kPi * 6.8e3 * .001e-6), fs);
        for (auto& f : lp) setSallenKey(f, 22e3, 22e3, .0022e-6, 330e-12, fs);
        setSallenKey(pre, 22e3, 22e3, .0022e-6, 330e-12, fs);
        hp.setLow(62, fs); slow.set(4.4, fs, 0.2); fast.set(0.215, fs, 0); det.prepare(4.7e6 * .1e-6, 0, fs);
        reset();
    }
    void reset() { for (auto& b : line) b.reset();
        for (auto& f : inLp) f.reset();
        for (auto& f : lp) f.reset();
        pre.reset(); hp.reset(); det.v = 0;
    }
    void process(double x, bool ensemble, double iabc, double& l, double& r) {
        const double v = det.process(std::fabs(x), false);
        const double y = pre.lp(clampd(x * 11.1 / (v + 0.52), -kRail, kRail));   // R121 (1 M) makes this one bottom out
        const double b = hp.hp(y) * 0.28;
        const double m = 4.82 * slow.tri() + 0.68 * fast.sine();
        const double t[2] = {9.5 + m, 9.5 - m};                                  // 4-15 us at TP25 / TP29
        double s[2], n[2];
        for (int c = 0; c < 2; ++c) { s[c] = line[2 * c].process(inLp[2 * c].lp(b), t[c]); n[c] = line[2 * c + 1].process(inLp[2 * c + 1].lp(s[c]), t[c]); }
        constexpr double bypass = 0.0991 * 470 / 33.47e3;                        // R174 into R172, R160, R161
        const double s0 = lp[0].lp(s[0]), n0 = lp[1].lp(n[0]), s1 = lp[2].lp(s[1]), n1 = lp[3].lp(n[1]);
        const double eL = ensemble ? (s0 + n1) * 470 / 68e3 : y * bypass, eR = ensemble ? (n0 + s1) * 470 / 68e3 : y * bypass;
        l = clampd(ota(eL, iabc, 113e3), -kRail, kRail); r = clampd(ota(eR, iabc, 113e3), -kRail, kRail);
    }
private:
    Bbd line[4]; OnePole inLp[4], hp; TwoPole lp[4], pre; Lfo slow, fast; PeakHold det;
};

} // namespace voc
