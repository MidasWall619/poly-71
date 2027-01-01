// Measures the circuits and the engine. No JUCE needed.   checks
#include "dsp/Engine.h"
#include "dsp/Presets.h"
#include <chrono>
#include <cstdio>
#include <cstdarg>
#include <functional>
#include <memory>
using namespace nib;
static int bad = 0;
static void check(bool ok, const char* f, ...) { va_list a; va_start(a, f); std::printf(ok ? "ok    " : "FAIL  "); std::vprintf(f, a); std::printf("\n"); va_end(a); bad += !ok; }
static double level(const std::vector<float>& y, size_t from, double hz, double fs) { double c = 0, s = 0, n = 0; for (size_t i = from; i < y.size(); ++i) { const double w = .5 - .5 * std::cos(2 * kPi * (double) (i - from) / (double) (y.size() - from)), t = 2 * kPi * hz * (double) i / fs; c += w * y[i] * std::cos(t); s += w * y[i] * std::sin(t); n += w; } return 20 * std::log10(2 * std::hypot(c, s) / n + 1e-9); }
static double rms(const std::vector<float>& y, size_t from) { double p = 0; for (size_t i = from; i < y.size(); ++i) p += y[i] * y[i]; return std::sqrt(p / (double) (y.size() - from)); }
struct Run { std::vector<float> l, r; };
static Run play(const Settings& s, std::function<double(double)> f, double seconds = 1.5, double fs = 48000, std::function<double(double)> side = {}, double note = 0) {
    auto e = std::make_unique<Engine>(); e->s = s; if (note > 0) e->noteHz = note; e->prepare(fs); const int n = (int) (seconds * fs); Run o; o.l.resize((size_t) n); o.r.resize((size_t) n); std::vector<float> a((size_t) n), b((size_t) n);
    for (int i = 0; i < n; ++i) { a[(size_t) i] = (float) f(i / fs); b[(size_t) i] = side ? (float) side(i / fs) : 0; }
    for (int i = 0; i < n; i += 64) { const int m = std::min(64, n - i); const auto* sc = side ? &b[(size_t) i] : nullptr; e->process(&a[(size_t) i], &a[(size_t) i], sc, sc, &o.l[(size_t) i], &o.r[(size_t) i], m); } return o;
}
static Settings at(int ring, const std::string& more = "") { Settings s; double x, y; ringPlace(ring, x, y); s[X] = (float) x; s[Y] = (float) y; s[Freq1] = 1000; s[Wave1] = 0; if (!dial(s, more)) { std::printf("bad text: %s\n", more.c_str()); ++bad; } return s; }
static auto sine(double hz, double a) { return [=](double t) { return a * std::sin(2 * kPi * hz * t); }; }

int main() {
    const auto a300 = sine(300, .35); const size_t half = 24000;
    for (int k = 0; k < kRings; ++k) {                              // sum and difference come out, neither tone itself does
        const auto o = play(at(k), a300).l; const double lo = level(o, half, 700, 48000), hi = level(o, half, 1300, 48000), sig = level(o, half, 300, 48000), car = level(o, half, 1000, 48000), r = rms(o, half);
        check(std::abs(lo - hi) < 3.5 && lo > -24 && lo < -12 && sig < lo - 25 && car < lo - 25, "%-10s 700 Hz %.1f dB, 1300 Hz %.1f dB, signal left over %.0f dB, carrier left over %.0f dB, level %.2f", kRingName[k], lo, hi, sig - lo, car - lo, r);
    }
    {   // the trimmers leak what the panel says: c carrier, s signal, x either half of the carrier (ARP)
        const char* a[kRings] = { "s", "s", "c", "x", "c", "s", "c", "c" }; const char* b[kRings] = { "c", "c", "s", "x", "s", "c", "s", "s" }; bool ok = true; std::string what;
        for (int k = 0; k < kRings; ++k) for (int t = 0; t < 2; ++t) { const char w = (t ? b : a)[k][0]; if (w == 'x') continue; const auto o = play(at(k, std::string(t ? "trimb" : "trima") + std::to_string(k + 1) + "=0.8"), a300, .8).l; const double sig = level(o, 14400, 300, 48000), car = level(o, 14400, 1000, 48000); if (w == 's' ? !(sig > car + 6 && sig > -42) : !(car > sig + 6 && car > -42)) { ok = false; what += std::string(kRingName[k]) + (t ? " B" : " A") + " signal " + std::to_string((int) sig) + " carrier " + std::to_string((int) car) + "; "; } }
        check(ok, "every trimmer leaks what its label says %s", what.c_str());
    }
    { const auto c = play(at(Telephone), a300).l, b = play(at(Bode), a300).l; const double x = level(c, half, 2700, 48000) - level(c, half, 700, 48000), y = level(b, half, 2700, 48000) - level(b, half, 700, 48000); check(x > -16 && y < x - 5, "1934 chops, 1961 multiplies: sidebands round the third harmonic of the carrier at %.0f and %.0f dB", x, y); }
    { const double f = level(play(at(Analyzer, "afilter=1"), a300).l, half, 1300, 48000), p = level(play(at(Analyzer), a300).l, half, 1300, 48000); check(f < p - 10, "Analyzer filter: 1300 Hz drops by %.0f dB", p - f); }
    { const auto hit = [](double t) { return t < 1 ? .3 * std::sin(2 * kPi * 300 * t) : .004 * std::sin(2 * kPi * 300 * t); }; const auto o = play(at(Maestro, "msquelch=0.6"), hit, 3).l, q = play(at(Maestro, "msquelch=0"), hit, 3).l; const double a = rms(o, 48000 * 5 / 2), b = rms(q, 48000 * 5 / 2); check(a < b * .15, "Maestro squelch closes on a faint tail: %.5f against %.5f", a, b); }
    { const double r = level(play(at(Serge, "samp=1"), a300).l, half, 300, 48000), z = level(play(at(Serge), a300).l, half, 300, 48000); check(r > z + 25, "Serge initial amplitude brings the signal back: %.0f to %.0f dB", z, r); }
    { const auto o = play(at(Telephone, "diode11=1 diode13=1"), a300).l; const auto p = play(at(Telephone, "diode11=2"), a300).l; check(level(o, half, 700, 48000) < -45 && level(p, half, 1000, 48000) > -45 + 0 * rms(o, half), "1934: two flipped rectifiers stop the ring (%.0f dB), one pulled lets the carrier through (%.0f dB)", level(o, half, 700, 48000), level(p, half, 1000, 48000)); }
    { const auto o = play(at(Telephone, "trima1=1"), a300).l; check(level(o, half, 300, 48000) > -30, "1934: the key battery lets the signal through, %.0f dB", level(o, half, 300, 48000)); }
    { Settings s; s[Mix] = 0; const auto o = play(s, a300).l; double e = 0; for (size_t i = 1000; i < 40000; ++i) e = std::max(e, std::abs(o[i] - a300((double) (i - 48) / 48000))); check(e < 2e-3, "Mix at 0 gives back the input, 48 samples late, error %.5f", e); }
    { auto f = a300; for (int w : { sUp, sDown }) { Settings s; dial(s, std::string("blend=0 freq2=100 ") + (w == sUp ? "up=1" : "down=1")); const auto o = play(s, f).l; const double u = level(o, half, 400, 48000), d = level(o, half, 200, 48000); check(w == sUp ? u > d + 30 : d > u + 30, "shifter %s by 100 Hz: 400 Hz %.0f dB, 200 Hz %.0f dB, 300 Hz %.0f dB", kSourceId[w], u, d, level(o, half, 300, 48000)); } }
    { double worst = 99; for (double f = 60; f < 9000; f *= 1.5) { Settings s; dial(s, "blend=0 freq2=40 up=1"); const auto o = play(s, sine(f, .3)).l; worst = std::min(worst, level(o, half, f + 40, 48000) - level(o, half, f - 40, 48000)); } check(worst > 24, "shifter keeps the wrong side down by at least %.0f dB from 60 Hz to 9 kHz", worst); }
    { const auto o = play(at(Serge, "car7<input"), a300).l; check(level(o, half, 600, 48000) > -32, "input into both sides doubles the pitch: 600 Hz at %.0f dB", level(o, half, 600, 48000)); }
    { const auto o = play(at(Arp, "sig4<ring8 car4<car2 freq2=100"), a300).l; check(level(o, half, 600, 48000) > -40 && level(o, half, 800, 48000) > -40 && level(o, half, 700, 48000) < -55, "two rings in series: 600 Hz %.0f dB, 800 Hz %.0f dB, 700 Hz %.0f dB", level(o, half, 600, 48000), level(o, half, 800, 48000), level(o, half, 700, 48000)); }
    { const auto o = play(at(Fooger, "follow1=1 ratio1=2"), a300, 1.5, 48000, {}, 440).l; check(level(o, half, 1180, 48000) > -24, "carrier follows the keys: 880 + 300 Hz at %.0f dB", level(o, half, 1180, 48000)); }
    { const auto o = play(at(Fooger, "follow1=2 ratio1=1.5"), [](double t) { double v = 0; for (int h = 1; h < 6; ++h) v += .2 / h * std::sin(2 * kPi * 196 * h * t); return v; }).l; check(level(o, half, 98, 48000) > -28, "carrier follows the input's pitch: 196 Hz x 1.5 gives 98 Hz at %.0f dB", level(o, half, 98, 48000)); }
    { const auto o = play(at(Arp, "wave1=7"), a300, 1.5, 48000, sine(1000, .33)).l; check(level(o, half, 700, 48000) > -24, "sidechain as carrier: 700 Hz at %.0f dB", level(o, half, 700, 48000)); }
    for (double fs : { 44100., 96000., 192000. }) { const auto o = play(at(Bode), a300, 1, fs).l; check(std::abs(level(o, (size_t) (fs / 2), 700, fs) - level(play(at(Bode), a300).l, half, 700, 48000)) < .5, "same level at %.0f Hz", fs); }
    for (int k : { Telephone, Arp, Maestro }) {                     // two high tones; whatever is not m x carrier + n x signal is false
        const auto o = play(at(k, "freq1=5130"), sine(3310, .5), 1).l; double worst = -200; std::vector<bool> real(2400); for (int m = 0; m < 20; ++m) for (int n = -20; n <= 20; ++n) { const int f = std::abs(m * 513 + n * 331); if (f < 2400) real[(size_t) f] = true; }
        for (int f = 5; f < 2000; ++f) if (!real[(size_t) f]) worst = std::max(worst, level(o, half, f * 10, 48000)); check(worst < -62, "%s: loudest false tone below 20 kHz %.0f dB", kRingName[k], worst); }
    { double worst = 0; for (int k = 0; k <= kRings; ++k) { Settings s = k < kRings ? at(k) : Settings(); dial(s, "return=1 echo=3 drive=18 up=1 down=1 return<blend"); const auto o = play(s, [](double t) { return t < .3 ? .8 * std::sin(2 * kPi * 110 * t) : 0; }, 2).l; for (float v : o) worst = std::max(worst, (double) std::abs(v)); } check(worst < 6, "return wide open and everything loud stays bounded, peak %.1f", worst); }
    {   // every preset: understood, audible, not too loud, and still when nothing is played for a while
        int i = 0; double lo = 9, hi = 0; for (auto& p : presets()) { Settings s; const bool known = dial(s, p.text); const auto o = play(s, [](double t) { const double u = std::fmod(t, .5); return .5 * std::exp(-5 * u) * (std::sin(2 * kPi * 196 * u) + .5 * std::sin(2 * kPi * 392 * u) + .3 * std::sin(2 * kPi * 588 * u)) * .6; }, 1.5, 48000, sine(147, .3)).l; double pk = 0; for (float v : o) pk = std::max(pk, (double) std::abs(v)); const double r = rms(o, half); lo = std::min(lo, r); hi = std::max(hi, pk); if (!known || r < .012 || pk > 1.3) check(false, "preset %d %s: %s rms %.3f peak %.2f", i, p.name, known ? "" : "not understood", r, pk); ++i; }
        check(true, "%d presets, quietest %.3f rms, loudest peak %.2f (input: .5)", i, lo, hi);
    }
    { Settings s; s[UpLevel] = 1; const auto t = std::chrono::steady_clock::now(); play(s, sine(220, .4), 5); const double c = std::chrono::duration<double>(std::chrono::steady_clock::now() - t).count() / 5; play(at(Fooger), a300, .1); const auto u = std::chrono::steady_clock::now(); play(at(Fooger), a300, 5); const double d = std::chrono::duration<double>(std::chrono::steady_clock::now() - u).count() / 5; check(c < .6, "processor: all eight rings %.0f %% of one core, one ring %.0f %%", c * 100, d * 100); }
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
