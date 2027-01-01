// Nibelung: eight rings, two carriers, an LFO, an envelope follower, a frequency shifter, an echo that bites its own tail, and a patch bay between them.
#pragma once
#include <atomic>
#include <cstdint>
#include "Circuits.h"
namespace nib {

// Bode frequency shifter, dome filter of the Moog service manual (figure 39): the same sound twice, a quarter turn apart.
struct Dome {
    AllPass p[2][5];
    void prepare(double dt) {
        const double r[2][5] = { { 22975, 24857, 23543, 24438, 117488 }, { 24e3, 24e3, 24e3, 24e3, 121e3 } };      // the first row are trimmers, set for the smallest error: 0.41 degrees from 40 Hz to 14 kHz
        const double c[2][5] = { { 680e-12, 3000e-12, .013e-6, .056e-6, .090e-6 }, { 180e-12, 1500e-12, .0062e-6, .027e-6, .025e-6 } };
        for (int i = 0; i < 2; ++i) for (int k = 0; k < 5; ++k) p[i][k].set(std::min(1 / (2 * kPi * r[i][k] * c[i][k]), .45 / dt), dt);
    }
    void operator()(double x, double& a, double& b) { a = b = x; for (auto& f : p[0]) a = f(a); for (auto& f : p[1]) b = f(b); }
};

// Hears the note being played: YIN on a slowed-down copy of the input.
class PitchEar {
public:
    void prepare(double rate) { every = std::max(1, (int) std::lround(rate / 12000)); fs = rate / every; lp1.set(1500, 1 / rate); lp2.set(1500, 1 / rate); n = count = at = 0; std::fill(std::begin(buf), std::end(buf), 0.f); hz = 220; sure = false; }
    void operator()(double x) {
        x = lp2(lp1(x)); if (++count < every) return; count = 0; buf[at] = (float) x; at = (at + 1) % kN; if (++n < 96) return; n = 0; listen();
    }
    double hz = 220; bool sure = false;
private:
    static constexpr int kN = 640, kW = 400, kLag = 239;
    void listen() {
        float w[kN]; double power = 0; for (int i = 0; i < kN; ++i) { w[i] = buf[(at + i) % kN]; power += w[i] * w[i]; } if (power < kN * 1e-6) { sure = false; return; }
        float d[kLag + 1]; double run = 0; int best = 0; d[0] = 1;
        for (int t = 1; t <= kLag; ++t) { float s = 0; for (int i = 0; i < kW; ++i) { const float e = w[i] - w[i + t]; s += e * e; } run += s; d[t] = (float) (s * t / (run + 1e-12)); }
        for (int t = 8; t < kLag; ++t) if (d[t] < .15f && d[t] <= d[t + 1] && d[t] < d[t - 1]) { best = t; break; }
        if (!best) { sure = false; return; } const double a = d[best - 1], b = d[best], c = d[best + 1], q = a - 2 * b + c, off = std::abs(q) > 1e-9 ? .5 * (a - c) / q : 0; hz = fs / (best + off); sure = true;
    }
    float buf[kN] {}; int every = 4, n = 0, count = 0, at = 0; double fs = 12000; LowPass lp1, lp2;
};

class Engine {
public:
    Settings s;                                                     // the panel; set before each block
    std::atomic<double> noteHz { 261.6256 };                        // the last MIDI note, bend included
    std::atomic<float> glow[kRings] {}, lfoLight { 0 }, envLight { 0 }, inLight { 0 }, outLight { 0 }, nowX { 0 }, nowY { 0 }, hz1 { 0 }, hz2 { 0 };

    void prepare(double rate) {
        host = rate; over = rate < 70000 ? 4 : rate < 140000 ? 2 : 1; dt = 1 / (rate * over);
        for (auto& c : ch) { c.prepare(dt, over); c.echo.assign((size_t) (1.05 / dt) + 4, 0.f); c.at = 0; } ear.prepare(rate); ear.hz = 220;
        sm = s.v; first = snap = true; phase[0] = phase[1] = lfoPhase = 0; env = 0; lfo = 0; squelch = 1; echoNow = -1; tick = 0; track = 220;
        for (float& q : lit) q = 0;
    }
    int latency() const { return 2 * Resampler::kHalf; }

    void process(const float* inL, const float* inR, const float* sideL, const float* sideR, float* outL, float* outR, int n) {
        plan(); const float* in[2] = { inL, inR }; const float* sc[2] = { sideL, sideR }; float* out[2] = { outL, outR }; const double slew = 1 - std::exp(-1 / (.006 * host));
        for (int i = 0; i < n; ++i) {
            for (int p = 0; p < kParams; ++p) if (kParam[p].kind != Kind::Choice && kParam[p].kind != Kind::Switch) sm[(size_t) p] += first ? s[p] - sm[(size_t) p] : (float) slew * (s[p] - sm[(size_t) p]);
            first = false; if ((tick++ & 15) == 0) slow();
            const double mono = .5 * ((double) in[0][i] + in[1][i]); ear(mono); follow(mono); lfoStep();
            ch[0].up.feed(in[0][i]); ch[1].up.feed(in[1][i]); ch[0].sideUp.feed(sideL ? sc[0][i] : 0); ch[1].sideUp.feed(sideR ? sc[1][i] : 0);
            float got[2] {}, dry[2] {};
            for (int p = 0; p < over; ++p) { inside(p); for (int c = 0; c < 2; ++c) { ch[c].down.push(ch[c].result); if (p == 0) got[c] = ch[c].down.take(); } }
            for (int c = 0; c < 2; ++c) { auto& d = ch[c]; d.late[(size_t) d.lateAt] = in[c][i]; d.lateAt = (d.lateAt + 1) % (int) d.late.size(); dry[c] = d.late[(size_t) d.lateAt]; }
            fade += (float) slew * ((s[Bypass] > .5f ? 1.f : 0.f) - fade); if (fade > .9999f) fade = 1; if (fade < .0001f) fade = 0;
            for (int c = 0; c < 2; ++c) { float y = got[c] + fade * (dry[c] - got[c]); if (!std::isfinite(y)) { y = 0; ch[c].prepare(dt, over); } out[c][i] = y; }
            peakIn = std::max(peakIn * .9995f, (float) std::abs(mono) * (float) g.drive); peakOut = std::max(peakOut * .9995f, std::max(std::abs(out[0][i]), std::abs(out[1][i])));
        }
        for (int k = 0; k < kRings; ++k) glow[k] = lit[k];
        lfoLight = (float) lfo; envLight = (float) env; inLight = peakIn; outLight = peakOut;
    }
private:
    struct Channel {
        DiodeRing tel, bode; VcsRing vcs; ArpRing arp; MaestroRing maestro; AnalyzerRing analyzer; SergeRing serge; FoogerRing fooger; Dome dome; LowPass tone1, tone2; HighPass dc, echoDc;
        Resampler up, sideUp, down; std::vector<float> echo; size_t at = 0; double src[kSources] {}, result = 0; std::array<float, 2 * Resampler::kHalf + 1> late {}; int lateAt = 0;
        void prepare(double dt, int over) {
            tel.prepare(DiodeRing::Cowan, dt); bode.prepare(DiodeRing::BodeWay, dt); vcs.prepare(dt); arp.prepare(dt); maestro.prepare(dt); analyzer.prepare(dt); serge.prepare(dt); fooger.prepare(dt); dome.prepare(dt);
            dc.set(4, dt); echoDc.set(15, dt); dc.s = echoDc.s = tone1.s = tone2.s = 0; for (double& v : src) v = 0; result = 0; late.fill(0); lateAt = 0; std::fill(echo.begin(), echo.end(), 0.f); up.prepare(over); sideUp.prepare(over); down.prepare(over);
        }
    };
    static double db(double v) { return std::pow(10, v / 20); }

    void plan() {                                                   // once per block: switches, and who needs to run
        bool heard = s.patch[dOut] == Normal || s.patch[dOut] == sBlend || s.patch[dReturn] == Normal; used = 0;
        for (int d = 0; d < kDests; ++d) { const int q = s.patch[(size_t) d]; if (q >= sRing0 && q < sRing0 + kRings) used |= 1u << (q - sRing0); if (q == sBlend) heard = true; }
        blendHeard = heard;
        for (auto& c : ch) {
            int w[2][4]; for (int r = 0; r < 2; ++r) for (int k = 0; k < 4; ++k) w[r][k] = (int) std::lround(s[Diode0 + 4 * r + k]);
            c.tel.parts((int) std::lround(s[Metal0]), w[0]); c.bode.parts((int) std::lround(s[Metal0 + 1]), w[1]); c.arp.dc = s[ArpDc] > .5f; c.analyzer.filter = s[AnalyzerFilter] > .5f;
        }
    }
    void slow() {                                                   // every 16 samples: everything with a power or a square root in it
        g.drive = db(sm[Drive]); g.out = db(sm[Output]); g.sense = db(sm[EnvSens]); g.ret = sm[Return] * 1.15;
        for (int k = 0; k < kRings; ++k) { g.sig[k] = db(sm[(size_t) (Sig0 + k)]); g.car[k] = db(sm[(size_t) (Car0 + k)]); g.level[k] = sm[(size_t) (Level0 + k)] <= -39.5f ? 0 : db(sm[(size_t) (Level0 + k)]); trim[k] = { sm[(size_t) (TrimA0 + k)], sm[(size_t) (TrimB0 + k)] }; }
        for (auto& c : ch) { c.tel.balance(0, trim[Telephone].b); c.bode.balance(trim[Bode].a, trim[Bode].b); c.maestro.squelch = sm[MaestroSquelch]; c.serge.amp = sm[SergeAmp]; c.tone1.set(sm[Tone], dt); c.tone2.set(sm[Tone], dt); }
        toneOpen = sm[Tone] > 19500; fall = std::exp(-1 / (sm[EnvRelease] * .001 * host));
        if (ear.sure) track += .25 * (ear.hz - track);
        for (int c = 0; c < 2; ++c) { const int o = c ? Freq2 - Freq1 : 0; const int f = (int) std::lround(s[Follow1 + o]); base[c] = f == 0 ? sm[(size_t) (Freq1 + o)] : sm[(size_t) (Ratio1 + o)] * (f == 1 ? noteHz.load() : track); wave[c] = (int) std::lround(s[Wave1 + o]); }
        const double target = s[EchoTime] * .001 / dt; if (echoNow < 0) echoNow = target; echoGoal = target;
        // spinning turns the blend point around the middle
        const double a = spinNow * sm[Spin] * kPi, x = sm[X] * std::cos(a) + sm[Y] * std::sin(a), y = sm[Y] * std::cos(a) - sm[X] * std::sin(a); weights(x, y, want); if (snap) { for (int k = 0; k < kRings; ++k) w[k] = want[k]; snap = false; } nowX = (float) x; nowY = (float) y; hz1 = (float) base[0]; hz2 = (float) base[1];
        for (int k = 0; k < kRings; ++k) run[k] = (blendHeard && (want[k] > .0015 || w[k] > .0015) && g.level[k] > 0) || (used >> k & 1);
    }
    void follow(double x) { const double a = std::abs(x) * g.sense; env = a > env ? env + (a - env) * std::min(1.0, 200 / host) : std::max(a, env * fall); if (env > 1) env = 1;
        // squelch: opens in a few milliseconds, closes slowly, like the JFET in the Maestro
        const double t = sm[Squelch]; if (t < .004) { squelch = 1; return; } const double m = std::abs(x), line = .0003 * std::pow(400.0, t); gatePeak = m > gatePeak ? m : gatePeak * gateFall(); const double to = gatePeak > line ? 1 : 0; squelch += (to - squelch) * (to > squelch ? 400 / host : 14 / host); }
    double gateFall() const { return 1 - 18 / host; }
    void lfoStep() {
        lfoPhase += sm[LfoRate] / host; if (lfoPhase >= 1) { lfoPhase -= 1; held = dice(); } double v = 0;
        switch ((int) std::lround(s[LfoShape])) { case 0: v = std::sin(2 * kPi * lfoPhase); break; case 1: v = lfoPhase < .5 ? 1 : -1; break; case 2: v = 1 - 4 * std::abs(lfoPhase - .5); break; default: v = held; }
        lfo += (v - lfo) * std::min(1.0, 2500 / host);
    }
    double dice() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return (double) seed / 2147483648.0 - 1; }

    static double blep(double p, double d) { if (p < d) { const double t = p / d; return t + t - t * t - 1; } if (p > 1 - d) { const double t = (p - 1) / d; return t * t + t + t + 1; } return 0; }
    static double tone(int kind, double p, double d) {              // p: 0 to 1
        const double tri = p < .25 ? 4 * p : p < .75 ? 2 - 4 * p : 4 * p - 4;
        switch (kind) {
            case 0: return std::sin(2 * kPi * p);
            case 1: return 1.0385 * th(1.42 * tri) * (1 + .11 * (1 - tri * tri));                                     // "sine-like": a triangle rounded by a transistor pair
            case 2: { const double v = 1.13 * std::sin(2 * kPi * p), a = std::abs(v); return std::copysign(a < .8 ? a : .8 + .2 * th((a - .8) / .2), v); }     // Wien bridge held back by two 1N746 zeners
            case 3: { static constexpr double at[6] = { 0, .25, .45, .62, .80, 1 }, to[6] = { 0, .386, .652, .829, .955, 1 }; const double a = std::abs(tri); int i = 0; while (i < 4 && a > at[i + 1]) ++i; return std::copysign(to[i] + (to[i + 1] - to[i]) * (a - at[i]) / (at[i + 1] - at[i]), tri); }   // ICL8038: a triangle bent at a few points
            case 4: return tri;
            case 5: return (p < .5 ? 1 : -1) + blep(p, d) - blep(p < .5 ? p + .5 : p - .5, d);
            default: return 2 * p - 1 - blep(p, d);
        }
    }
    static double from(const Channel& c, int q, int normal) { return c.src[q == Normal ? normal : q]; }
    double both(int dest, int normal) const { const int q = s.patch[(size_t) dest]; return .5 * (from(ch[0], q, normal) + from(ch[1], q, normal)); }

    void inside(int p) {                                            // one step at the inside rate
        const double m1 = both(dMod1, sLfo), m2 = both(dMod2, sEnv); spinNow += .002 * (both(dSpin, sLfo) - spinNow);
        const double mod[2] = { m1 * sm[ModAmt1] * 1.5, m2 * sm[ModAmt2] * 1.5 };        // three octaves from end to end, as in the MF-102
        double step[2]; for (int k = 0; k < 2; ++k) { const double f = std::min(base[k] * (std::abs(mod[k]) > 1e-9 ? std::exp2(std::clamp(mod[k], -6.0, 6.0)) : 1.0), .22 / dt); step[k] = f * dt; phase[k] += step[k]; phase[k] -= std::floor(phase[k]); }
        for (int k = 0; k < kRings; ++k) { w[k] += .0006 * (want[k] - w[k]); }
        echoNow += .00002 * (echoGoal - echoNow) + std::clamp(echoGoal - echoNow, -.02, .02); if (std::abs(echoGoal - echoNow) < .03) echoNow = echoGoal;
        for (int c = 0; c < 2; ++c) {
            auto& d = ch[c]; auto& v = d.src; const auto& patch = s.patch;
            // what comes back: through the echo, or straight away when the time is zero
            double back = 0; { const double r = from(d, patch[dReturn], sBlend); const size_t size = d.echo.size(); d.echo[d.at] = (float) d.echoDc(r); const double t = echoNow; const size_t whole = (size_t) t; const double frac = t - (double) whole; const float a = d.echo[(d.at + size - whole) % size], b = d.echo[(d.at + size - whole - 1) % size]; back = a + frac * (b - a); d.at = (d.at + 1) % size; }
            const double raw = d.up.read(p); v[sInput] = raw * g.drive + (g.ret > 1e-5 ? 1.5 * th(back * g.ret / 1.5) : 0); v[sSide] = d.sideUp.read(p);
            for (int k = 0; k < 2; ++k) { double q = phase[k] + (c ? sm[StereoPhase] / 360 : 0); if (q >= 1) q -= 1; v[sCar1 + k] = wave[k] == 7 ? v[sSide] * 3 : tone(wave[k], q, step[k]); }
            v[sLfo] = lfo; v[sEnv] = env; double mix = 0;
            for (int k = 0; k < kRings; ++k) {
                if (!run[k]) { v[sRing0 + k] = 0; lit[k] *= .99995f; continue; }
                const double x = std::clamp(from(d, patch[(size_t) (dSig0 + k)], sInput) * g.sig[k], -20.0, 20.0), y = std::clamp(from(d, patch[(size_t) (dCar0 + k)], sCar1) * g.car[k], -20.0, 20.0); double o = 0;
                switch (k) { case Telephone: o = d.tel(x, y, trim[k]); break; case Bode: o = d.bode(x, y, trim[k]); break; case Putney: o = d.vcs(x, y, trim[k]); break; case Arp: o = d.arp(x, y, trim[k]); break; case Maestro: o = d.maestro(x, y, trim[k]); break; case Analyzer: o = d.analyzer(x, y, trim[k]); break; case Serge: o = d.serge(x, y, trim[k]); break; default: o = d.fooger(x, y, trim[k]); }
                o *= g.level[k]; v[sRing0 + k] = o; mix += w[k] * o; lit[k] = std::max(lit[k] * .99995f, (float) std::abs(o));
            }
            v[sBlend] = mix;
            const bool shifting = sm[UpLevel] > 1e-4f || sm[DownLevel] > 1e-4f || usesShift(); if (shifting) {
                double a, b; d.dome(from(d, patch[dShift], sInput), a, b); double q = phase[1] + (c ? sm[StereoPhase] / 360 : 0); const double sn = std::sin(2 * kPi * q), cs = std::cos(2 * kPi * q); v[sUp] = th((a * cs + b * sn) * .7) / .7; v[sDown] = th((a * cs - b * sn) * .7) / .7;
            } else v[sUp] = v[sDown] = 0;
            double wet = patch[dOut] == Normal ? mix * sm[BlendLevel] + v[sUp] * sm[UpLevel] + v[sDown] * sm[DownLevel] : v[patch[dOut]];
            wet = d.dc(wet); if (!toneOpen) wet = d.tone2(d.tone1(wet)); wet *= squelch * g.out; if (!(std::abs(wet) < 60)) wet = 0;
            const double m = sm[Mix]; d.result = raw * (m < .5 ? 1 : 2 - 2 * m) + wet * (m > .5 ? 1 : 2 * m);      // both full in the middle
        }
    }
    bool usesShift() const { for (int q : s.patch) if (q == sUp || q == sDown) return true; return false; }

    struct { double drive = 1, out = 1, sense = 1, ret = 0, sig[kRings] {}, car[kRings] {}, level[kRings] {}; } g;
    Channel ch[2]; PitchEar ear; std::array<float, kParams> sm {}; Trims trim[kRings]; double host = 48000, dt = 1 / 192000.0, phase[2] {}, base[2] { 440, 30 }, lfoPhase = 0, lfo = 0, held = 0, env = 0, fall = .99, squelch = 1, gatePeak = 0, spinNow = 0, track = 220, want[kRings] {}, w[kRings] {}, echoNow = -1, echoGoal = 0;
    int over = 4, wave[2] {}; unsigned tick = 0, used = 0; bool run[kRings] {}, first = true, snap = true, toneOpen = true, blendHeard = true; float fade = 0, lit[kRings] {}, peakIn = 0, peakOut = 0; uint32_t seed = 2463534242u;
};
}
