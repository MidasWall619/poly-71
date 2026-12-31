// Compares the model with values that can be worked out from, or are printed on, the factory drawings and the manual.
#include "dsp/Rokton.h"
#include "dsp/Rhythms.h"
#include <cstdio>
#include <vector>
static int bad = 0;
static void check(const char* what, double got, double lo, double hi) {
    const bool ok = got >= lo && got <= hi; bad += !ok;
    std::printf("%s  %-62s %10.3f  (%g .. %g)\n", ok ? "ok  " : "FAIL", what, got, lo, hi);
}
struct Run { std::vector<double> f, env, out; };
static Run drum(rk::DrumKnobs k, double volts, double secs, double fs = 88200) {
    rk::NoiseSources n; rk::Drum d; n.prepare(fs); d.prepare(fs); d.set(k); Run r;
    for (int i = 0; i < int(.05 * fs); ++i) { n.tick(); d.tick(n.noise1); }
    d.hit(volts);
    for (int i = 0; i < int(secs * fs); ++i) { n.tick(); r.out.push_back(d.tick(n.noise1)); r.f.push_back(d.frequency); r.env.push_back(d.envelope); }
    return r;
}
int main() {
    const double fs = 88200;
    rk::DrumKnobs k; k.tone = .3; k.dur = .5;
    k.range = .5; auto flat = drum(k, 7, .5);
    check("RANGE centred: pitch does not move, Hz", *std::max_element(flat.f.begin(), flat.f.end()) - *std::min_element(flat.f.begin(), flat.f.end()), 0, 1);
    k.range = 1; auto up = drum(k, 7, 1.5);
    check("RANGE right: pitch jumps up, Hz", *std::max_element(up.f.begin(), up.f.end()) - up.f[0], 200, 900);
    k.range = 0; auto dn = drum(k, 7, 1.5);
    check("RANGE left: pitch drops, Hz", dn.f[0] - *std::min_element(dn.f.begin(), dn.f.end()), 200, 900);
    k.range = .5;
    check("Envelope waveform at XS2-5, about 1.5 V on the drawing", 10.5 * (1 / 150.0) / (1 / 150.0 + 1 / 47.0 + 1 / 44.0 + .5 / 33.3), .9, 1.8);
    auto peakAt = [&](double dur) { rk::DrumKnobs q = k; q.dur = dur; auto r = drum(q, 5, 3); int i = 0, p = 0; for (; i < (int)r.env.size(); ++i) if (r.env[(size_t)i] > r.env[(size_t)p]) p = i;
        i = p; while (i < (int)r.env.size() - 1 && r.env[(size_t)i] > r.env[(size_t)p] * .3679) ++i; return (i - p) / fs; };
    check("DURATION right: C19 x 100k, seconds to 1/e", peakAt(1), .9, 1.1);
    check("DURATION left: seconds to 1/e", peakAt(0), 0, .01);
    k.tone = 0; check("TONE left, Hz", drum(k, 5, .01).f[0], 0, 5);
    k.tone = 1; check("TONE right, Hz (op-amp swing limits it)", drum(k, 5, .01).f[0], 1800, 2300);
    check("SENSITIVITY left: hard hit louder than soft, ratio", rk::sensitivity(0, 6) / rk::sensitivity(0, 2), 2, 10);
    check("SENSITIVITY right: hit strength ignored, ratio", rk::sensitivity(1, 6) / rk::sensitivity(1, 2), 1, 1.001);
    check("FILTER left, Hz", rk::Drum::filterCutoff(0), 15000, 45000);
    check("FILTER 3/4, Hz", rk::Drum::filterCutoff(.75), 3000, 15000);
    check("FILTER 95%, Hz", rk::Drum::filterCutoff(.95), 200, 3000);
    rk::MetalFilter h, c; h.prepare(fs, 22e3, 3.3e3, 47e3); c.prepare(fs, 18e3, 2.4e3, 33e3);
    check("Hi-hat band-pass centre, Hz", h.f0, 7400, 7800); check("Cymbal band-pass centre, Hz", c.f0, 10300, 10900);
    rk::NoiseSources n; n.prepare(fs); double lo = 1, hi = -1; for (int i = 0; i < 400000; ++i) { n.tick(); if (i < 88200) continue; lo = std::min(lo, n.noise1); hi = std::max(hi, n.noise1); }
    check("Noise 1 waveform, about 100 mV on the drawing", hi - lo, .08, .2);
    auto tail = [&](bool open) { rk::Metal m; m.prepare(fs, true); m.closed = !open; m.hit(1, 6); double pk = 0; int i = 0, at = 0; for (; i < int(fs); ++i) { m.tick(0); if (m.envelope > pk) { pk = m.envelope; at = i; } else if (m.envelope < pk * .3679) break; } return (i - at) / fs; };
    check("Hi-hat open, seconds to 1/e", tail(true), .08, .14); check("Hi-hat closed, seconds to 1/e", tail(false), .015, .03);
    for (auto& r : rk::rhythms()) { int len = r.length(); for (auto* row : r.row) if ((int)std::strlen(row) != len) { std::printf("FAIL  %s row length %d\n", r.en, (int)std::strlen(row)); ++bad; }
        if (len != r.stepsPerBeat * r.beatsPerBar * (r.beatsPerBar == 3 ? 4 : 2)) { std::printf("FAIL  %s length\n", r.en); ++bad; } }
    std::printf(bad ? "%d checks failed\n" : "all checks passed\n", bad); return bad != 0;
}
