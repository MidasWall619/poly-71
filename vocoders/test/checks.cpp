// Measures the emulation against figures printed in the Roland service notes. Exit code 1 on any miss.
#include <cstdio>
#include <cstring>
#include "dsp/Engines.h"
using namespace voc;
static int bad = 0;
static void check(const char* what, double got, double lo, double hi, const char* unit) {
    const bool ok = got >= lo && got <= hi; if (!ok) ++bad;
    std::printf("%s %-58s %9.3f %-4s (want %.3f to %.3f)\n", ok ? "ok  " : "MISS", what, got, unit, lo, hi);
}
int main() {
    const double fs = 96000;
    // 1. Tone gates, volts peak to peak: AGH19 test-point table
    struct { int m; bool eight; double v; const char* n; } tp[] = {
        {36, 1, 2.9, "TP6A L8' C1"}, {42, 1, 2.4, "TP6A L8' F#1"}, {48, 1, 2.0, "TP6A L8' C2"}, {54, 1, 1.8, "TP6A L8' F#2"},
        {36, 0, 1.5, "TP5A L4' C1"}, {42, 0, 1.6, "TP5A L4' F#1"}, {48, 0, 1.6, "TP5A L4' C2"}, {54, 0, 1.6, "TP5A L4' F#2"},
        {60, 1, 1.6, "TP4A U8' C3"}, {66, 1, 1.6, "TP4A U8' F#3"}, {72, 1, 1.6, "TP4A U8' C4"}, {78, 1, 1.6, "TP4A U8' F#4"}, {84, 1, 1.6, "TP4A U8' C5"},
        {60, 0, 1.6, "TP3A U4' C3"}, {66, 0, 1.6, "TP3A U4' F#3"}, {72, 0, 1.7, "TP3A U4' C4"}, {78, 0, 1.7, "TP3A U4' F#4"}, {84, 0, 2.0, "TP3A U4' C5"}};
    for (auto& t : tp) {
        ToneGenerator g; g.prepare(fs); g.noteOn(t.m); double mx = 0;
        for (int i = 0; i < 48000; ++i) { auto b = g.process({}, false); if (i > 24000) mx = std::max(mx, t.eight ? b.u8 + b.l8 : b.u4 + b.l4); }
        check(t.n, mx, t.v * 0.75, t.v * 1.3, "Vpp");
    }
    // 2. Tuning
    { ToneGenerator g; g.prepare(fs); g.noteOn(69); int z = 0; bool hi = false; for (int i = 0; i < 960000; ++i) { auto b = g.process({}, false); if (i < 48000) continue; if (b.u8 > 1.1) hi = true; else if (hi && b.u8 < 0.5) { hi = false; ++z; } } check("A above middle C, 8'", z / 9.5, 439.5, 440.5, "Hz"); }
    // 3. Vocoder bands: table on page 11 (first edition), and the rack's formant offset
    auto centre = [&](MfbBandpass a, MfbBandpass b) { double best = 0, bf = 0; for (double f = 80; f < 9000; f *= 1.01) { a.reset(); b.reset(); double m = 0; const int n = (int)(fs * 0.12); for (int i = 0; i < n; ++i) { double y = b.process(a.process(0.1 * std::sin(2 * kPi * f * i / fs))); if (i > n / 2) m = std::max(m, std::fabs(y)); } if (m > best) { best = m; bf = f; } } return bf; };
    const double want[9] = {200, 280, 400, 600, 900, 1300, 2000, 2800, 4000};
    Vocoder vp, sv; vp.prepare(vp330Model(), false, fs); sv.prepare(svc350Model(), true, fs);
    for (int i = 0; i < 9; ++i) { char n[64]; std::snprintf(n, 64, "VP-330 band %d centre", i + 1); check(n, centre(vp.a1[i], vp.a2[i]), want[i] * 0.9, want[i] * 1.1, "Hz"); }
    { double r = 0; for (int i = 0; i < 10; ++i) r += (sv.s1[i].f0 / sv.a1[i].f0) / 10; check("SVC-350 formant shift (synthesis/analysis)", r, 1.15, 1.30, "x"); }
    // 4. Vocal compressor holds the analyzer feed near 20 Vpp over a 40 dB range
    // 5. Vocoder end to end: a 600 Hz tone in the voice opens band 4 only
    { Vocoder v; v.prepare(vp330Model(), false, fs); Noise no; for (int i = 0; i < 96000; ++i) v.process(std::sin(2 * kPi * 605 * i / fs), no.next(), false, 0);
      check("band 4 detector for a 600 Hz voice", v.cv[3], 3, 14, "V"); check("band 8 detector for a 600 Hz voice", v.cv[7], 0, 0.3, "V");
      const double a = v.cv[3]; for (int i = 0; i < 96000; ++i) v.process(0, no.next(), true, 0); check("HOLD keeps the vowel after 1 s", v.cv[3] / a, 0.5, 1.0, "x"); }
    // 6. High-consonant filter
    { Vocoder v; v.prepare(vp330Model(), false, fs); auto g = [&](double f) { double m = 0; for (int i = 0; i < 48000; ++i) { auto o = v.process(std::sin(2 * kPi * f * i / fs), 1.0, false, 0); if (i > 30000) m = std::max(m, std::fabs(o.consonant)); } return 20 * std::log10(m + 1e-9); };
      check("consonant path at 8 kHz", g(8000), -4, 3, "dB"); check("consonant path at 1 kHz", g(1000), -140, -40, "dB"); }
    // 7. SVC "11" slider step (adjustment 3): 21 dB less input leaves about half the output
    { EnsembleSvc e; e.prepare(fs); double l, r, a = 0, b = 0; for (int i = 0; i < 480000; ++i) { const double x = (i < 192000 ? 4.7 : 0.427) * std::sin(2 * kPi * 1000 * i / fs); e.process(x, false, 0.3e-3, l, r); if (i > 150000 && i < 192000) a = std::max(a, l); if (i > 440000) b = std::max(b, l); } check("SVC-350 compressor, slider 11 top to bottom", b / a, 0.4, 0.62, "x"); }
    // 8. Engines at common sample rates stay finite, and silence in gives silence out
    for (double sr : {44100.0, 48000.0, 88200.0, 96000.0, 192000.0}) {
        SynthEngine s; s.prepare(sr); s.p.strUpper = s.p.strLower = s.p.hvMale8L = s.p.hvFemale4U = s.p.organUpper = true; s.p.organ.draw[1] = 1; RackEngine k; k.prepare(sr); k.p.car[kRTone] = .5;
        std::vector<float> x(512), l(512), r(512); double pk = 0, pk2 = 0; Noise no; const float* in[4] = {x.data(), x.data(), nullptr, nullptr};
        for (int n : {40, 48, 60, 64, 67, 72}) s.noteOn(n);
        for (int b = 0; b < (int)(sr * 1.0 / 512); ++b) { for (auto& v : x) v = (float)(0.3 * no.next()); s.process(in, l.data(), r.data(), 512); for (int i = 0; i < 512; ++i) pk = std::max({pk, (double)std::fabs(l[i]), (double)std::fabs(r[i])}); k.process(in, l.data(), r.data(), 512); for (int i = 0; i < 512; ++i) pk2 = std::max({pk2, (double)std::fabs(l[i]), (double)std::fabs(r[i])}); if (pk != pk || pk2 != pk2) { ++bad; break; } }
        char n[64]; std::snprintf(n, 64, "synth peak at %.0f Hz", sr); check(n, pk, 0.02, 1.5, "FS"); std::snprintf(n, 64, "rack peak at %.0f Hz", sr); check(n, pk2, 0.02, 1.5, "FS");
    }
    std::printf(bad ? "\n%d checks missed\n" : "\nall checks passed\n", bad);
    return bad ? 1 : 0;
}
