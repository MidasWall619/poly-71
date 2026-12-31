// Measures the model against the figures on the EC7000 drawing and against hand calculations from its part values.
#include "dsp/Polychorus.h"
#include <cstdio>
#include <memory>
using namespace pc;
static int bad = 0;
static void check(const char* what, double v, double lo, double hi, const char* unit) {
    const bool ok = v >= lo && v <= hi; bad += !ok;
    std::printf("%-58s %9.3f %-4s (%g to %g) %s\n", what, v, unit, lo, hi, ok ? "ok" : "MISSED");
}
constexpr double fs = 96000;
static std::unique_ptr<Unit> unit(Knobs k) { auto u = std::make_unique<Unit>(); u->k = k; u->prepare(fs); return u; }
struct Amp { double dry, wet, main, stereo; };
static Amp tone(Unit& u, double f, double volts, double settle = 0.6) {   // amplitude at f, by correlation
    double m[2] = {}, s[2] = {}; const int n0 = (int)(settle * fs), cyc = (int)(0.2 * f) + 1, n = (int)(cyc * fs / f);
    for (int i = 0; i < n0 + n; ++i) { double a, b; const double p = 2 * kPi * f * i / fs; u.process(volts * std::sin(p), a, b);
        if (i >= n0) { m[0] += a * std::sin(p); m[1] += a * std::cos(p); s[0] += b * std::sin(p); s[1] += b * std::cos(p); } }
    auto mag = [&](double x, double y) { return 2 * std::hypot(x, y) / n; };
    return {mag(m[0] + s[0], m[1] + s[1]), mag(s[0] - m[0], s[1] - m[1]), mag(m[0], m[1]), mag(s[0], s[1])};
}
static Knobs K(int mode, double tune, double width = 0, double rate = 0, double fb = 0) { Knobs k; k.mode = mode; k.tune = tune; k.width = width; k.rate = rate; k.feedback = fb; k.sweepFilter = false; return k; }
static double db(double x) { return 20 * std::log10(x + 1e-12); }

int main() {
    { auto u = unit(K(FilterMatrix, 1)); tone(*u, 400, .2, .1); check("TP1 period, factory adjustment", u->period * 1e6, 99.5, 100.5, "us"); }
    { auto u = unit(K(FilterMatrix, 0)); tone(*u, 400, .2, .1); check("TP1 period, TUNE at minimum", u->period * 1e6, 3, 8, "us"); check("shortest flange delay", u->delaySeconds() * 1e3, .4, 1, "ms"); }
    check("clock charging current (TRIM8 allows 13.5 to 27.5)", Clock::current() * 1e6, 13.5, 27.5, "uA");
    { auto u = unit(K(DoubleTrack, 1)); double a, b, pk = 0; int at = 0;            // measure the echo itself
      for (int i = 0; i < 96000; ++i) { const double t = (i - 48000) / fs; u->process(.3 * std::exp(-t * t / 2 / 2e-7), a, b); if (i > 50000 && std::fabs(b - a) > pk) { pk = std::fabs(b - a); at = i; } }
      check("longest double-track echo, measured", (at - 48000) / fs * 1e3, 101, 104, "ms"); }
    for (int m : {DoubleTrack, FilterMatrix}) { auto u = unit(K(m, 1)); auto t = tone(*u, 400, .2); check(m ? "wet against dry, MN3009, 400 mVpp 400 Hz" : "wet against dry, MN3008, 400 mVpp 400 Hz", db(t.wet / t.dry), -.3, .3, "dB"); }
    { auto u = unit(K(FilterMatrix, .3)); auto lo = tone(*u, 400, .002, 1.5); check("compander tracking at -40 dB", db(lo.wet / lo.dry), -2.5, 1, "dB"); }
    { auto u = unit(K(FilterMatrix, .2)); double r = tone(*u, 400, .1).wet; for (double f : {60., 200., 1000., 2000., 3000., 4000., 5000., 6000., 8000.}) std::printf("   wet at %5.0f Hz %7.1f dB\n", f, db(tone(*u, f, .1).wet / r)); check("wet path at 8 kHz", db(tone(*u, 8000, .1).wet / r), -60, -15, "dB"); }
    { auto u = unit(K(FilterMatrix, .5)); double T = 0; tone(*u, 400, .1, .1); T = u->delaySeconds(); std::printf("   delay %.2f ms\n", T * 1e3);
      double best = 1e9, bf = 0, sAt = 0; for (double f = .8 / T; f < 1.2 / T; f += 1) { auto t = tone(*u, f, .1, .1); if (t.main < best) { best = t.main; bf = f; sAt = t.stereo; } }
      check("first comb notch of MAIN times the delay", bf * T, .9, 1.02, "x"); check("notch depth", db(best / sAt), -80, -18, "dB"); }
    { Sweep s; s.prepare(fs); for (double r : {0., .5, 1.}) { Knobs k = K(Flange, .5, 1, r); s.set(k); double lo = 99, hi = 0; int turns = 0; double prev = s.tri, dir = 0; int first = 0, last = 0; const int n = (int)(fs * (r == 0 ? 160 : 8));
        for (int i = 0; i < n; ++i) { s.process(); const double d = s.tri - prev; prev = s.tri; if (d > 0 && dir < 0) { if (!turns) first = i; else last = i; ++turns; } dir = d; if (turns) { lo = std::min(lo, s.tri); hi = std::max(hi, s.tri); } }
        const double T = (last - first) / fs / std::max(1, turns - 1); char t[64]; std::snprintf(t, 64, "sweep period, RATE at %.0f%%", r * 100); check(t, T, r == 0 ? 60 : r == 1 ? .06 : .1, r == 0 ? 80 : r == 1 ? .072 : .4, "s");
        if (r == 1) { check("triangle low point (hand calculation 1.35)", lo, 1.3, 1.4, "V"); check("triangle high point (hand calculation 13.48)", hi, 13.4, 13.5, "V"); } } }
    { auto ring = [&](int m, double fb) { auto u = unit(K(m, .3, 0, 0, fb)); double a, b, e = 0; for (int i = 0; i < 6 * 96000; ++i) { u->process(i < 4800 ? .2 * std::sin(2 * kPi * 700 * i / fs) : 0, a, b); if (i > 5 * 96000) e = std::max(e, std::fabs(a)); } return db(e); };
      for (int m : {DoubleTrack, FilterMatrix}) { for (double f : {.5, .8, .9, .95, 1.}) std::printf("   mode %d feedback %.2f: level after 5 s %6.1f dBV\n", m, f, ring(m, f));
        check("FEEDBACK at 80% dies away", ring(m, .8), -300, -50, "dBV"); check("FEEDBACK at full oscillates", ring(m, 1), -30, 14, "dBV"); } }
    { Knobs k = K(Chorus, .4); k.on = false; auto u = unit(k); double a, b, e = 0; for (int i = 0; i < 9600; ++i) { const double x = std::sin(i * .1); u->process(x, a, b); e = std::max({e, std::fabs(a - x), std::fabs(b - x)}); } check("bypass error", e, 0, 1e-9, "V"); }
    for (double sr : {44100., 48000., 88200., 96000., 192000.}) for (int out = 0; out < 3; ++out) {
        auto e = std::make_unique<Engine>(); e->s.k = K(Chorus, .5, .7, .7, .95); e->s.output = out; e->prepare(sr); std::vector<float> x(256), l(256), r(256); uint32_t z = 1; double pk = 0;
        for (int b = 0; b < (int)(sr / 256); ++b) { e->s.k.mode = (b / 40) % 4; e->s.k.sweepFilter = (b / 17) % 2; e->s.k.feedback = .5 + .45 * std::sin(b * .1); for (auto& v : x) { z ^= z << 13; z ^= z >> 17; z ^= z << 5; v = .3f * (float)(int32_t)z / 2147483648.f; }
            e->process(x.data(), x.data(), l.data(), r.data(), 256); for (int i = 0; i < 256; ++i) { pk = std::max({pk, (double)std::fabs(l[i]), (double)std::fabs(r[i])}); if (l[i] != l[i] || r[i] != r[i]) pk = 1e9; } }
        char t[80]; std::snprintf(t, 80, "peak at %.0f Hz, output mode %d, everything moving", sr, out); check(t, pk, .02, 3, "FS"); }
    std::printf(bad ? "\n%d checks missed\n" : "\nall checks passed\n", bad);
    return bad ? 1 : 0;
}
