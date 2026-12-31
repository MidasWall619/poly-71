// Checks of the sound engine against figures from the service manual and against
// itself. Needs nothing from the original instrument.
#include "../src/dsp/Engine.h"
#include "../src/dsp/Presets.h"
#include <cstdio>
#include <complex>
using namespace ex20;
static int failed = 0;
static void check(bool ok, const char* what, double got = 0) { printf("%s  %s (%.4g)\n", ok ? "ok  " : "FAIL", what, got); failed += !ok; }
static double level(const std::vector<float>& x, double hz, double fs) {
    std::complex<double> a = 0; double w = 0; const size_t n = x.size();
    for (size_t i = 0; i < n; ++i) { const double h = 0.5 - 0.5 * std::cos(2 * kPi * i / n); a += h * x[i] * std::polar(1.0, -2 * kPi * hz * i / fs); w += h; }
    return 2 * std::abs(a) / w;
}
static std::vector<float> play(Engine& e, int note, int vel, double skip, double len, double fs, int side = 0) {
    std::vector<float> l((size_t) (skip * fs)), r(l.size()); e.noteOn(note, vel); e.process(l.data(), r.data(), (int) l.size());
    l.assign((size_t) (len * fs), 0); r = l; e.process(l.data(), r.data(), (int) l.size()); return side ? r : l;
}
static std::shared_ptr<Sound> named(const char* n) { for (auto& p : presets()) if (p.name == n) return std::make_shared<Sound>(compile(p)); return {}; }

int main() {
    for (double fs : { 44100.0, 48000.0, 96000.0 }) {          // tuning over the whole range
        double worst = 0;
        for (int n = 26; n <= 108; n += 7) {
            Engine e; e.prepare(fs); e.setSound(named("Init Sine")); const auto x = play(e, n, 110, .1, .7, fs);
            const double f0 = 440 * std::pow(2.0, (n - 69) / 12.0); double best = 0, at = 0;
            for (double c = -12; c <= 12; c += .5) { const double v = level(x, f0 * std::pow(2.0, c / 1200), fs); if (v > best) { best = v; at = c; } }
            worst = std::max(worst, std::abs(at));
        }
        check(worst <= 4, "largest tuning error in cents", worst);
    }
    {   // the staircase of the converter must not fold back into the audible range beyond what the instrument does
        Engine e; e.prepare(48000); e.setSound(named("Init Sine")); const auto x = play(e, 69, 110, .1, .5, 48000);
        const double f = level(x, 440, 48000); double worst = 0; for (double hz = 600; hz < 20000; hz += 7) if (std::fmod(hz + 20, 440) > 40) worst = std::max(worst, level(x, hz, 48000));
        check(20 * std::log10(worst / f) < -46, "strongest component off the harmonics, dB", 20 * std::log10(worst / f));
    }
    {   // filter: edge where asked for, slopes of two and four poles, oscillation at 6 V on the Q line
        auto gain = [](double cut, float k, double hz, bool four) { Filter2045 f; f.prepare(96000); f.set(cut, k); double p = 0; std::vector<float> y; for (int i = 0; i < 40000; ++i) { f.run((float) (1e-3 * std::sin(2 * kPi * hz * i / 96000))); if (i > 20000) y.push_back(four ? f.four : f.two); } p = level(y, hz, 96000); return 20 * std::log10(p / 1e-3); };
        const double e = gain(1000, 0, 1000, true); check(e < -1 && e > -5, "four poles at the edge, dB", e);
        const double s4 = gain(200, 0, 3200, true) - gain(200, 0, 1600, true), s2 = gain(200, 0, 3200, false) - gain(200, 0, 1600, false);
        check(std::abs(s4 + 24) < 1.5, "four-pole slope, dB per octave", s4); check(std::abs(s2 + 12) < 1, "two-pole slope, dB per octave", s2);
        const float ko = (float) Filter2045::oscillationGain(); auto rings = [&](float k) { Filter2045 f; f.prepare(96000); f.set(1000, k); f.run(.1f); float m = 0; for (int i = 0; i < 96000; ++i) { f.run(0); if (i > 80000) m = std::max(m, std::abs(f.four)); } return m; };
        check(rings(ko * .97f) < 1e-3, "quiet just below oscillation", rings(ko * .97f)); check(rings(ko * 1.05f) > 1e-2, "oscillates just above", rings(ko * 1.05f));
        check(std::abs(AudioBoard::cutoffHz(420 / 409.0) / AudioBoard::cutoffHz(0) - 2) < .01, "42 steps to the octave", AudioBoard::cutoffHz(10));
    }
    {   // bucket brigade delay equals 256 clock periods
        Bucket b; b.prepare(96000); for (int i = 0; i < 40000; ++i) b.run(0, 5); int at = 0; float m = 0; for (int i = 0; i < 2000; ++i) { const float y = b.run(i == 0 ? 1.f : 0.f, 5); if (y > m) { m = y; at = i; } }
        const double want = 256 / Bucket::clockHz(5) * 96000; check(std::abs(at - want) < 4, "delay in samples", at);
        check(Bucket::clockHz(0) > 5e3 && Bucket::clockHz(10) < 2.2e5, "highest delay clock, Hz", Bucket::clockHz(10));
    }
    {   // dry line of the ensemble in opposite phase left and right
        AudioBoard b; b.prepare(96000); BoardControls c; c.flat = true; c.wetLeft = c.wetRight = false; double s = 0; for (int i = 0; i < 20000; ++i) { const auto o = b.run(0, 0, 0, (float) std::sin(2 * kPi * 440 * i / 96000.) * .2f, c); if (i > 5000) s += o.l * o.r; }
        check(s < 0, "dry ensemble signal is out of phase", s);
    }
    {   // voices, release, pedal, retriggering
        Engine e; e.prepare(48000); e.setSound(named("Ensemble Strings")); std::vector<float> l(4800), r(4800);
        for (int i = 0; i < 30; ++i) { e.noteOn(40 + i, 100); e.process(l.data(), r.data(), 480); } check(e.activeVoices() == 20, "twenty voices at most", e.activeVoices());
        e.setSustain(true); for (int i = 0; i < 30; ++i) e.noteOff(40 + i); for (int i = 0; i < 40; ++i) e.process(l.data(), r.data(), 4800); check(e.activeVoices() == 20, "held by the pedal", e.activeVoices());
        e.setSustain(false); for (int i = 0; i < 60; ++i) e.process(l.data(), r.data(), 4800); check(e.activeVoices() == 0, "all released", e.activeVoices());
        float m = 0; for (float v : l) m = std::max(m, std::abs(v)); check(m < 1e-4f, "silence afterwards", m);
    }
    for (auto& p : presets()) {                                // every sound: finite, audible, ends, and survives a trip through system exclusive
        const auto s = compile(p); Engine e; e.prepare(44100); e.setSound(std::make_shared<Sound>(s)); std::vector<float> l(44100), r(44100); double q = 0; float m = 0; bool fine = true;
        for (int n : { 24, 43, 60, 67, 96, 114 }) e.noteOn(n, 118); e.process(l.data(), r.data(), 44100);
        for (size_t i = 0; i < l.size(); ++i) { fine &= std::isfinite(l[i]) && std::isfinite(r[i]); m = std::max({ m, std::abs(l[i]), std::abs(r[i]) }); q += l[i] * l[i]; }
        e.allOff(false); for (int i = 0; i < 12; ++i) e.process(l.data(), r.data(), 44100);
        const auto x = writeSysex(s); const auto back = readSysex(x.data(), x.size()); bool same = back.size() == 1 && back[0].layers.size() == s.layers.size();
        for (size_t i = 0; same && i < s.layers.size(); ++i) same = back[0].layers[i].wave == s.layers[i].wave && back[0].layers[i].ampl == s.layers[i].ampl && back[0].layers[i].freq == s.layers[i].freq && back[0].layers[i].vcf == s.layers[i].vcf;
        check(fine && m > .01f && m < 3 && e.activeVoices() == 0 && same, p.name.c_str(), m);
    }
    printf(failed ? "%d FAILED\n" : "all passed\n", failed); return failed != 0;
}
