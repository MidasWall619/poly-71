// Measures the model against hand calculation from the schematic and the figures printed in the owner's manual.
#include "dsp/Engine.h"
#include <complex>
#include <cstdio>
#include <memory>
using namespace qp; using Cx = std::complex<double>;
static int bad = 0;
static void check(bool ok, const char* what, double got = 0, double want = 0) { std::printf("%s  %-74s %10.4g  %10.4g\n", ok ? "ok  " : "FAIL", what, got, want); bad += !ok; }

// The same circuit solved on paper: complex impedances, no code shared with the model.
static Cx paper(double f, double fb, double cellOhms, bool on) {
    const Cx s(0, 2 * kPi * f); auto P = [](Cx a, Cx b) { return a * b / (a + b); };
    const Cx in = s * 390e3 * .047e-6 / (1. + s * 390e3 * .047e-6), zf = P(4.7e3, 1. / (s * .001e-6)), z6 = P(4.7e3, 1. / (s * .0033e-6));
    const Cx tr = s * .0068e-6 * P(cellOhms, 220e3); Cx six = 1; for (int i = 0; i < 6; ++i) six *= (tr - 1.) / (tr + 1.);
    const double a = 10e3 * (1 - fb), b = 10e3 * fb;
    const Cx low = P(b + 1e-3, 6.2e3 + z6), arm = a + 1e-3 + low, load = P(4.7e3, arm);
    const Cx j = load / (load + 1. / (s * .47e-6)), p = j * low / arm * z6 / (6.2e3 + z6), g = 1. + zf / 4.7e3;
    const Cx x = -zf / 4.7e3 * in / (1. - g * p * six), inv = -(x * six * j) * zf / 4.7e3;
    const Cx zw = (on ? 400. : 20e6) + 6.9e3 + 4.7e3 + 1. / (s * .15e-6);
    return (in / 12e3 + inv / zw) / (1. / 12e3 + 1. / zw + s * 470e-12);
}
static Cx measure(Phasor& p, double fs, double f, double amp = .01) {
    const int cyc = std::max(4, (int)(f * .06)), n = (int)(cyc * fs / f + .5), lead = (int)(.25 * fs); Cx a = 0; const double w = 2 * kPi * cyc / n;
    for (int i = -lead; i < n; ++i) { const double y = p.process(amp * std::cos(w * i)); if (i >= 0) a += y * std::polar(1., -w * i); }
    return a * 2. / (n * amp);
}
int main() {
    std::printf("%-6s%-74s %10s  %10s\n", "", "", "model", "expected");
    { double worst = 0;
      for (double fb : {0., .5, 1.}) for (double r : {3e3, 25e3, 1e6}) for (bool on : {true, false}) {
        const double fs = 768e3; Phasor p; p.prepare(fs); p.setFeedback(fb); double g[6]; for (auto& x : g) x = 1 / r; p.setCells(g, on ? Phasor::kWetOn : Phasor::kWetOff);
        for (double f : {40., 170., 700., 1500., 4000., 11000.}) worst = std::max(worst, std::abs(measure(p, fs, f) - paper(f, fb, r, on)));
      } check(worst < .01, "largest error against the circuit on paper, 108 points (gain)", worst, 0); }
    { double worst = 0; for (double r : {3e3, 25e3}) { Phasor p; p.prepare(96e3); p.setFeedback(1); double g[6]; for (auto& x : g) x = 1 / r; p.setCells(g, Phasor::kWetOn); for (double f : {170., 700., 1500., 4000.}) worst = std::max(worst, std::abs(20 * std::log10(std::abs(measure(p, 96e3, f)) / std::abs(paper(f, 1, r, true))))); }
      check(worst < 1, "same at the plugin's own rate, feedback on 10, to 4 kHz (dB)", worst, 0); }
    { const double r = 25e3, fc = 1 / (2 * kPi * .0068e-6 * par(r, 220e3)); int notches = 0; double pr = 1, pr2 = 1, deepest = 1; for (double f = 60; f < 15000; f *= 1.002) { const double m = std::abs(paper(f, 0, r, true)); if (pr < pr2 && pr < m && pr < .25) { ++notches; std::printf("      notch at %.0f Hz, %.1f dB\n", f, 20 * std::log10(pr)); deepest = std::min(deepest, pr); } pr2 = pr; pr = m; }
      check(notches == 3, "notches from six stages", notches, 3); Phasor p; p.prepare(192e3); p.setFeedback(0); double g[6]; for (auto& x : g) x = 1 / r; p.setCells(g, Phasor::kWetOn); const double d = 20 * std::log10(std::abs(measure(p, 192e3, fc))); check(d < -20, "at the stages' own corner frequency the middle notch is at least this deep (dB)", d, -20); }
    { double lo = 0, hi = -100; for (double f = 20; f <= 15000; f *= 1.05) { const double m = 20 * std::log10(std::abs(paper(f, 0, 25e3, false))); lo = std::min(lo, m); hi = std::max(hi, m); } check(lo > -1.2 && hi < .1, "manual: bypassed level within 1 dB, 20 Hz to 15 kHz (C15 costs more above)", lo, -1); }
    { const double a = SweepGenerator::hertz(SweepGenerator::slope1(0, false, 0)), b = SweepGenerator::hertz(SweepGenerator::slope1(1, false, 0)), c = SweepGenerator::hertz(SweepGenerator::slope2(0)), d = SweepGenerator::hertz(SweepGenerator::slope2(1));
      check(a > .08 && a < .12, "manual: slowest sweep, generator 1 (Hz)", a, .1); check(b > 17 && b < 24, "manual: fastest sweep, generator 1 (Hz)", b, 18); check(c > .08 && c < .12, "manual: slowest sweep, generator 2 (Hz)", c, .1); check(d > 17 && d < 24, "manual: fastest sweep, generator 2 (Hz)", d, 18);
      const double e = SweepGenerator::hertz(SweepGenerator::slope1(1, true, 0)); check(e < .15, "manual: rate on PED with no pedal is very slow (Hz)", e, .1); }
    for (int g = 0; g < 2; ++g) { SweepGenerator s; s.prepare(g == 0, 48e3); s.reset(); const double sl = g ? SweepGenerator::slope2(.6) : SweepGenerator::slope1(.6, false, 0); double pk = 0, c0 = 0, c90 = 0, sq = 0; int up = 0; bool was = true; const int n = 48000 * 8; for (int i = 0; i < n; ++i) { s.step(sl, false); pk = std::max(pk, s.out0); sq = std::max(sq, std::fabs(s.out90)); const bool now = s.out0 > 0; up += now && !was; was = now; c0 += s.out0 * s.out0; c90 += s.out0 * s.out90; }
      const double top = g ? pk * 10560 / (10560 + s.source()) : pk; check(std::fabs(up / 8. - SweepGenerator::hertz(sl)) < .2, g ? "generator 2: cycles counted (Hz)" : "generator 1: cycles counted (Hz)", up / 8., SweepGenerator::hertz(sl)); check(std::fabs(top - kSweepPeak) < .05, "   sweep at the top of the DEPTH pot (V)", top, kSweepPeak); check(std::fabs(c90 / c0) < .02, "   overlap of the quarter-cycle wave (0 = exactly 90 degrees)", c90 / c0, 0); }
    { Lamp l; const double dark = l.milliamps(l.drive(-kSweepPeak, 0, 1, false, false)), mid = l.milliamps(l.drive(0, 0, 0, false, false)), top = l.milliamps(l.drive(kSweepPeak, 0, 1, false, false)); auto fc = [](double ma) { return (Cell::steady(ma) + 1 / 220e3) / (2 * kPi * .0068e-6); };
      check(l.biasVolts() > 3.5 && l.biasVolts() < 11.5, "BIAS trimmer lands inside its real range, 3.5 to 11.5 V", l.biasVolts(), 7.5); check(dark < .1, "lamp at the dark end of a full sweep (mA)", dark, .06); check(top > 5 && top < 12, "lamp at the bright end (mA)", top, 9); std::printf("      stage corner frequency: %.0f Hz dark, %.0f Hz at rest, %.0f Hz bright\n", fc(dark), fc(mid), fc(top)); }
    { // whole unit: silence in, silence out; loud and resonant stays bounded; phasor routing
      auto e = std::make_unique<Engine>(); std::vector<float> l(48000), r(48000), a(48000), b(48000); auto run = [&](int secs) { double pk = 0; for (int k = 0; k < secs; ++k) { e->process(l.data(), r.data(), a.data(), b.data(), 48000); for (int i = 0; i < 48000; ++i) pk = std::max({pk, (double)std::fabs(a[i]), (double)std::fabs(b[i])}); } return pk; };
      e->s.quad = true; for (int p = 0; p < 4; ++p) { e->s.ph[p].feedback = 1; e->s.ph[p].depth = 1; e->s.ph[p].input = Previous; e->s.gen[p].rate = 1; e->s.ph[p].source = p; } e->s.gen[2].square = true; e->prepare(48000); const double q = run(2); check(q < 1e-6, "four phasors, full feedback, no input: peak", q, 0);
      uint32_t z = 1; for (int i = 0; i < 48000; ++i) { z = z * 1664525u + 1013904223u; l[i] = r[i] = (float)((int32_t)z / 2147483648.0); } const double loud = run(3); check(loud > .1 && loud < 3.4, "full-scale noise stays inside the 13.5 V rails", loud, 3.375); std::fill(l.begin(), l.end(), 0.f); r = l; run(2); const double tail = run(1); check(tail < 1e-5, "and dies away afterwards", tail, 0);
      e->s.quad = false; e->s.ph[1].input = InA; check(e->s.pan(0) == -1 && e->s.pan(1) == 1, "Bi-Phase, B from IN A: A left, B right"); e->s.ph[1].input = Previous; check(!e->s.isOutput(0) && e->s.pan(1) == 0, "Bi-Phase, B from OUT A: B in the middle"); }
    { auto e = std::make_unique<Engine>(); e->s.bypass = true; e->prepare(48000); std::vector<float> x(4800), a(4800), b(4800); for (int i = 0; i < 4800; ++i) x[i] = (float)std::sin(i * .1); e->process(x.data(), x.data(), a.data(), b.data(), 4800); double w = 0; for (int i = 100; i < 4800; ++i) w = std::max(w, (double)std::fabs(a[i] - x[i - e->latency()])); check(w == 0, "host bypass returns the track untouched", w, 0); }
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
