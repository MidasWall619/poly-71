// Measures the model against the drawings, the owner's manual and the museum recordings.
#include "dsp/Maestro.h"
#include <chrono>
#include <cstdio>
#include <memory>
using namespace ms;
static int bad = 0;
static void check(const char* what, bool ok, double got) { std::printf("%s  %-74s %.4g\n", ok ? "ok  " : "FAIL", what, got); bad += !ok; }
static constexpr double kFs = 48000;
static std::unique_ptr<Engine> make(int g, int r) { auto e = std::make_unique<Engine>(); e->c.group = g; e->c.reg = r; e->c.volume = 1; e->prepare(kFs); e->update(); return e; }
static std::vector<double> run(Engine& e, double s) { std::vector<double> x((size_t)(s * kFs)); for (auto& v : x) v = e.process(); return x; }
static double pp(const std::vector<double>& x) { const auto m = std::minmax_element(x.begin(), x.end()); return (*m.second - *m.first) / Engine::kOut; }
static double rms(const std::vector<double>& x) { double s = 0, m = 0; for (double v : x) m += v; m /= (double)x.size(); for (double v : x) s += (v - m) * (v - m); return std::sqrt(s / (double)x.size()) / Engine::kOut; }
static double cents(double hz, double want) { return 1200 * std::log2(hz / want); }
static double pitch(const std::vector<double>& x) {          // autocorrelation peak of a steady tone, refined over many periods
    const auto up = [&](size_t from) { for (size_t i = from; i + 1 < x.size(); ++i) if (x[i] <= 0 && x[i + 1] > 0) return (double)i + x[i] / (x[i] - x[i + 1]); return -1.0; };
    double first = up(0), t = first, last = first; int n = 0; while ((t = up((size_t)t + 1)) > 0) { last = t; ++n; } return n * kFs / (last - first);
}
int main() {
    // Pitch: every key in every register, through the real dividers.
    double worst = 0; for (int n = 41; n <= 76; ++n) for (int r = 0; r < 5; ++r) { const double hz = 440 * std::pow(2, (n + 12 * (r - 1) - 69) / 12.0); worst = std::max(worst, std::abs(cents(kMaster / divider(n + 12 * (r - 1)), hz))); }
    check("all 180 notes, worst tuning error from whole-number dividers, cents", worst < 4, worst);
    check("lowest note, Hz (manual: 43.6)", std::abs(kMaster / divider(29) - 43.65) < .05, kMaster / divider(29));
    check("highest note, Hz (manual: 5274)", std::abs(cents(kMaster / divider(112), 5274)) < 7, kMaster / divider(112));
    { auto e = make(Wood, 1); e->noteOn(69); run(*e, .4); const auto x = run(*e, .5); check("clarinet, top A: 440 Hz", std::abs(pitch(x) - 440) < .5, pitch(x)); const double v = pp(x); check("clarinet A at the board output, V peak to peak (drawn: 2)", std::abs(v - 2) < .2, v); }

    // All twenty timbres are close in level, start promptly, and stop.
    double lo = 1e9, hi = 0, tail = 0; for (int g = 0; g < 4; ++g) for (int r = 0; r < 5; ++r) { auto e = make(g, r); e->c.decay = 0; e->c.cutoff = .7; e->noteOn(60); run(*e, .05); const double v = pp(run(*e, .15)); lo = std::min(lo, v); hi = std::max(hi, v); e->noteOff(60); run(*e, .5); tail = std::max(tail, pp(run(*e, .1))); }
    check("20 timbres, quietest, V", lo > 1, lo); check("20 timbres, loudest, V", hi < 5, hi); check("20 timbres, left after release at ЗАТУХАНИЕ 0, V", tail < .01, tail);

    // Envelopes.
    { auto e = make(Keys, 1); e->noteOn(60); run(*e, .1); const double a = rms(run(*e, .1)); run(*e, 1.9); const double b = rms(run(*e, .1)); check("piano dies away while held, ratio after 2 s", b < .35 * a, b / a); }
    { auto e = make(Strings, 1); e->noteOn(60); run(*e, .3); const double a = rms(run(*e, .1)); run(*e, 3); const double b = rms(run(*e, .1)); check("strings hold steady, ratio after 3 s", std::abs(b / a - 1) < .03, b / a); }
    auto after = [&](int g, double d) { auto e = make(g, 1); e->c.decay = d; e->noteOn(60); run(*e, .5); const double a = rms(run(*e, .1)); e->noteOff(60); run(*e, .3); return rms(run(*e, .1)) / a; };
    { const double s = after(Strings, 1), z = after(Strings, 0); check("ЗАТУХАНИЕ rings the strings on", s > .3 && z < .01, s); const double b1 = after(Brass, 1), b0 = after(Brass, 0); check("ЗАТУХАНИЕ does nothing on brass (manual)", std::abs(b1 - b0) < .02, b1 - b0); }

    // Filter: brass and string bass only.
    auto level = [&](int g, int r, double cut, double res) { auto e = make(g, r); e->c.cutoff = cut; e->c.resonance = res; e->prepare(kFs); e->noteOn(64); run(*e, .4); return rms(run(*e, .2)); };
    { const double b = level(Brass, 2, .2, 0) / level(Brass, 2, 1, 0), w = level(Wood, 2, .2, 0) / level(Wood, 2, 1, 0); check("ЧАСТОТА СРЕЗА closes the brass", b < .1, b); check("ЧАСТОТА СРЕЗА does not touch the woodwinds (manual)", std::abs(w - 1) < 1e-6, w); }
    { auto q = [&](double res) { Vcf f; f.prepare(96000); f.control(12 * .8, 0); double at = 0, low = 0; for (double hz : {f.fc / 20, f.fc}) { double s = 0, c = 0; for (int i = 0; i < 96000; ++i) { const double p = 2 * pi * hz * i / 96000, y = f.tick(.01 * std::sin(p), res); if (i > 48000) { s += y * std::sin(p); c += y * std::cos(p); } } (hz < f.fc / 2 ? low : at) = std::hypot(s, c); } return 20 * std::log10(at / low); };
      const double a = q(0), b = q(1); check("РЕЗОНАНС 0: flat, dB at the corner", a < 0 && a > -4, a); check("РЕЗОНАНС 10: peak, dB", b > 12 && b < 17, b); }

    // Modulation.
    check("vibrato slowest, Hz", std::abs(Engine::vibratoHz(0) - 2.14) < .1, Engine::vibratoHz(0)); check("vibrato fastest, Hz", std::abs(Engine::vibratoHz(1) - 35.6) < 1, Engine::vibratoHz(1));
    { auto e = make(Wood, 1); e->c.bend = 1; e->noteOn(69); run(*e, .4); const double f = pitch(run(*e, .5)); check("joystick fully up, semitones (measured on the recording: 3.3)", std::abs(cents(f, 440) / 100 - 3.3) < .05, cents(f, 440) / 100); }
    { Chorus c; check("chorus delay at rest, ms (20 us clock on the drawing)", std::abs(c.delaySeconds(0) - .0205) < .001, c.delaySeconds(0) * 1e3); }

    // Keys and arpeggio.
    { auto e = make(Strings, 1); for (int n : {48, 72, 50, 74, 52, 76}) e->noteOn(n); auto s = e->slot; std::sort(s.begin(), s.end()); check("six keys down: the four highest sound (manual)", s == std::array<int, 4>{52, 72, 74, 76}, s[0]); e->noteOff(76); s = e->slot; std::sort(s.begin(), s.end()); check("one lifted: the next one joins", s[0] == 50, s[0]); }
    check("arpeggio slowest / fastest, Hz (manual: 1 to 20)", std::abs(Engine::stepHz(1) - 20) < .1 && std::abs(Engine::stepHz(0) - 1.36) < .1, Engine::stepHz(0));
    auto arp = [&](bool back, bool dbl, bool key, bool lift) { auto e = make(Keys, 1); e->c.keyMode = key; e->c.start = true; e->c.backAndForth = back; e->c.doubled = dbl; e->c.speed = 1; e->update(); for (int n : {48, 52, 55, 59}) e->noteOn(n);
        std::vector<int> seq; std::array<bool, 4> was{}; for (int i = 0; i < kFs * .8; ++i) { if (lift && i == 9600) for (int n : {48, 52, 55, 59}) e->noteOff(n); e->process(); for (size_t v = 0; v < 4; ++v) { if (e->voices[v].gateOn && !was[v]) seq.push_back(e->slot[v]); was[v] = e->voices[v].gateOn; } } return seq; };
    auto starts = [](const std::vector<int>& s, std::vector<int> w) { return s.size() >= w.size() && std::equal(w.begin(), w.end(), s.begin()); };
    check("arpeggio 1-2-3-4-1", starts(arp(false, false, true, false), {48, 52, 55, 59, 48, 52}), 0); check("arpeggio 1-2-3-4-3-2-1", starts(arp(true, false, true, false), {48, 52, 55, 59, 55, 52, 48, 52}), 0); check("arpeggio 1-1-2-2", starts(arp(false, true, true, false), {48, 48, 52, 52, 55}), 0);
    { const auto k = arp(false, false, true, true), m = arp(false, false, false, true); check("КЛАВ stops with the keys, ПАМ remembers them", k.size() <= 5 && m.size() >= 14, (double)m.size()); }

    // Abuse, at several sample rates.
    double peak = 0; bool finite = true; unsigned rnd = 7; auto r = [&] { rnd = rnd * 1664525u + 1013904223u; return (rnd >> 8) / 16777216.0; };
    for (double fs : {44100., 48000., 96000., 192000.}) { Engine e; e.prepare(fs); for (int i = 0; i < 400; ++i) { auto& c = e.c; c.group = int(r() * 4); c.reg = int(r() * 5); c.cutoff = r(); c.resonance = r(); c.decay = r(); c.chorus = r(); c.chorusOn = r() > .5; c.vibRate = r(); c.vibDepth = r(); c.stick = r(); c.bend = 2 * r() - 1; c.bendRange = 12; c.speed = r(); c.start = r() > .5; c.keyMode = r() > .5; c.tremolo = r() > .5; c.backAndForth = r() > .5; c.doubled = r() > .5; e.update(); (r() > .4 ? e.noteOn(int(r() * 128)) : e.noteOff(int(r() * 128)));
        for (int k = 0; k < fs / 100; ++k) { const double y = e.process(); finite &= std::isfinite(y); peak = std::max(peak, std::abs(y)); } } }
    check("random knobs and notes at 44.1 to 192 kHz stay finite, peak", finite && peak < 4, peak);
    { auto e = make(Brass, 1); e->c.chorusOn = true; for (int n : {48, 52, 55, 59}) e->noteOn(n); const auto t = std::chrono::steady_clock::now(); run(*e, 5); const double s = std::chrono::duration<double>(std::chrono::steady_clock::now() - t).count() / 5; check("processor load at 48 kHz, all four voices, percent", s < .25, 100 * s); }
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
