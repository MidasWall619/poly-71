// Ten-band vocoder: FLH16C (VP-330) and FL-19 (SVC-350).
#pragma once
#include "Circuit.h"

namespace voc {

constexpr int kBands = 10;

struct VocoderModel {
    double anaC[kBands], synC[kBands];   // uF: filter capacitors
    double sumR[kBands];                 // ohms: summing resistors (de-emphasis)
    double preC;                         // uF: pre-emphasis capacitor
    double micTau, holdTau;              // s: compressor peak detector, held band detectors
    double pwmHz, triV;                  // VCA switching triangle
};

// VP-330: both banks share the same capacitors.
inline const VocoderModel& vp330Model() {
    static const VocoderModel m = {
        {.056, .039, .027, .018, .012, .0082, .0056, .0039, .0027, .0018},
        {.056, .039, .027, .018, .012, .0082, .0056, .0039, .0027, .0018},
        {56e3, 56e3, 56e3, 56e3, 68e3, 82e3, 100e3, 100e3, 100e3, 100e3}, .010, 4.7e6 * .1e-6, 2.5, 12500, 10.0};
    return m;
}
// SVC-350: the analyzer capacitors are one E-series step larger than the synthesizer's, so
// formants measured from the voice are played back about 20% higher.
inline const VocoderModel& svc350Model() {
    static const VocoderModel m = {
        {.068, .047, .033, .022, .015, .010, .0068, .0047, .0033, .0022},
        {.056, .039, .027, .018, .012, .0082, .0056, .0039, .0027, .0018},
        {56e3, 56e3, 56e3, 56e3, 68e3, 82e3, 100e3, 100e3, 100e3, 100e3}, .012, 4.7e6 * .047e-6, 8.5, 20000, 8.4};
    return m;
}

inline double faderLaw(double x) { return (1.0 + 10.0 * clampd(x, 0, 1)) / 11.0; }  // 10 k linear pot over 1 k: 0 to -20.8 dB

class Vocoder {
public:
    void prepare(const VocoderModel& model, bool svc_, double fs_) {
        m = model; svc = svc_; fs = fs_;
        for (int i = 0; i < kBands; ++i) {
            a1[i].set(33e3, 1.2e3, 220e3, m.anaC[i] * 1e-6, fs); a2[i].set(27e3, 1e3, 180e3, m.anaC[i] * 1e-6, fs);
            s1[i].set(svc ? 180e3 : 33e3, 1.2e3, 220e3, m.synC[i] * 1e-6, fs);
            s2[i].set(25.4e3, 1e3, 180e3, m.synC[i] * 1e-6, fs);   // 22 k + the mean source resistance of the 4066 switch
            det[i].prepare(470e3 * .022e-6, m.holdTau, fs);
            setSallenKey(smooth[i], 100e3, 100e3, .033e-6, .022e-6, fs);
            a1[i].reset(); a2[i].reset(); s1[i].reset(); s2[i].reset(); smooth[i].reset(); cv[i] = 0;
        }
        mic.prepare(m.micTau, 0, fs);
        pre.setLow(1.0 / (2 * kPi * 10e3 * m.preC * 1e-6), fs); pre.reset();
        hpf.clear();
        int in = 1;
        if (svc) { hpf.R(1, 2, 10e3); hpf.R(2, 0, 4.7e3); in = 2; }
        const int n = in + 1;                                      // 7-pole high-consonant filter
        hpf.C(in, n, .0022e-6); hpf.R(n, 0, 12e3); hpf.C(n, n + 1, .0022e-6); hpf.R(n + 1, n + 3, 10e3);
        hpf.C(n + 1, n + 2, .0022e-6); hpf.R(n + 2, 0, 33e3); hpf.follower(n + 2, n + 3);
        hpf.C(n + 3, n + 4, .0022e-6); hpf.R(n + 4, n + 6, 12e3); hpf.C(n + 4, n + 5, .0022e-6); hpf.R(n + 5, 0, 22e3); hpf.follower(n + 5, n + 6);
        hpf.C(n + 6, n + 7, .0022e-6); hpf.R(n + 7, n + 9, 6.8e3); hpf.C(n + 7, n + 8, .0022e-6); hpf.R(n + 8, 0, 47e3); hpf.follower(n + 8, n + 9);
        hpf.prepare(fs, n + 9); hpf.reset();
        hpLp.setLow(1.0 / (2 * kPi * 39.8e3 * .0022e-6), fs); hpLp.reset();
        avg = onePoleCoef(svc ? 150e3 * .1e-6 : 0.01, fs); gateC = onePoleCoef(0.047, fs); expC = onePoleCoef(0.020, fs);
        sd = gate = expV = 0; tri = 0;
    }

    struct Out { double bands = 0, consonant = 0; };

    // mod, car in volts. shift moves analysis band i onto synthesis band i+shift (0 = stock wiring).
    Out process(double mod, double car, bool hold, int shift) {
        micV = mic.process(std::fabs(mod), hold);
        double y = clampd(mod / (micV * 0.1 + 0.001), -kRail, kRail);   // BA662 in the feedback loop: gain = 1/level
        if (hold) y = 0;                                               // Q6 / Q1 shorts the analyzer feed
        const double e = clampd(1.5 * pre.hp(y), -kRail, kRail);
        const double hc = hpf.process(svc ? e : mod);

        sd += (3.2 * std::fabs(car) - sd) * avg;                       // musical sound detector
        const bool on = svc ? sd > 0.65 : sd > 0.06;
        gate += ((on ? 1.0 : 0.0) - gate) * gateC;
        carrierOn = on;

        tri += m.pwmHz / fs; if (tri >= 1) tri -= 1;
        const double c = std::cos(2 * kPi * tri);
        const double cs = clampd(car, -kRail, kRail);
        for (int i = 0; i < kBands; ++i) {
            const double x = a2[i].process(a1[i].process(e));
            cv[i] = std::max(0.0, smooth[i].lp(det[i].process(x - 0.5, hold)));
        }
        Out o;
        for (int i = 0; i < kBands; ++i) {
            const int j = i - shift;
            const double d = j < 0 || j >= kBands ? 0.0 : clampd(cv[j] / m.triV, 0, 1);
            // 4066 gate chopped by the comparator: average d plus the first switching harmonic
            const double sw = d + (d > 0 && d < 1 ? (2 / kPi) * std::sin(kPi * d) * c : 0.0);
            band[i] = s2[i].process(0.5 * sw * s1[i].process(cs));
        }
        o.consonant = svc ? hpLp.lp(hc * clampd(sd / m.triV, 0, 1)) : hc * gate;
        return o;
    }

    // VP-330: summing resistors into the expander, whose gain follows the mic level.
    double vpOutput(const double* fader) {
        double i = 0; for (int b = 0; b < kBands; ++b) i += faderLaw(fader[b]) * band[b] / m.sumR[b];
        const double iabc = std::min(micV / 18e3, 0.3e-3) * gate;
        return clampd(ota(i * 470.0, iabc, 110e3), -kRail, kRail);
    }
    // SVC-350: the 11 VOICE CHARACTER sliders, passive sum and make-up amplifier.
    double svcCharacter(const double* fader, double consonant) const {
        double i = faderLaw(fader[kBands]) * consonant / 100e3, g = 1 / 100e3 + 1 / 100e3;
        for (int b = 0; b < kBands; ++b) { i += faderLaw(fader[b]) * band[b] / m.sumR[b]; g += 1 / m.sumR[b]; }
        return clampd(67.7 * i / g, -kRail, kRail);
    }
    // SVC-350 expander control: mic level through 8.2 k / 4.7 uF, shorted by the noise killer when no carrier plays.
    double svcExpanderCurrent() {
        const double target = carrierOn ? micV * (18.0 / 26.2) : 0.0;
        expV += (target - expV) * (carrierOn ? expC : 1.0 - (1.0 - expC) * 0.99);
        return std::min(expV / 18e3, 0.3e-3);
    }

    double band[kBands] = {}, cv[kBands] = {}, micV = 0, gate = 0; bool carrierOn = false;
    MfbBandpass a1[kBands], a2[kBands], s1[kBands], s2[kBands];

private:
    VocoderModel m{}; bool svc = false; double fs = 96000;
    PeakHold mic, det[kBands]; TwoPole smooth[kBands]; OnePole pre, hpLp; Network hpf;
    double avg = 0, sd = 0, gateC = 0, expC = 0, expV = 0, tri = 0;
};

} // namespace voc
