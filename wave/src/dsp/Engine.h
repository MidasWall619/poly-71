// Eight voices, after the service manual's sheets "Frequenzerzeugung", "PWN-Steuerung", "OF4 Voice Board" and "C.V. Processors".
// The digital half runs on the machine's own clock: 25 MHz / 8 / 17, about 183.8 kHz, one step of all sixteen
// oscillators. The processor visits one voice at a time, so each voice gets new control values every 38.4 ms.
#pragma once
#include "Analog.h"
#include "Program.h"

namespace wave {
constexpr double kClock = 25e6 / 8 / 17;
constexpr int kVoices = 8, kBits = 20;                      // five 4-bit adders; the top 7 bits choose one of 128 samples
constexpr long kMaxStep = 32767;                            // the step has 15 bits, so nothing sounds above 5744 Hz

// Knobs give 0 to 63, but the program reads many of them more coarsely (owner's manual, table 11.4).
inline int coarse(int k, int steps) { return k * steps / 64; }
inline double part(int k, int steps) { return (double) coarse(k, steps) / (steps - 1); }
// The times are not in any document. These curves fit what the factory programs ask for by name: decay 14 for a xylophone, 16 for a
// marimba, 18 to 22 for a vibraphone and 22 for a grand piano; attack 16 for strings; LFO 24 for a tremolo and 28 to 38 for vibrato.
inline double attackTime(int k) { return .0094 * std::pow(coarse(k, 16), 2.5); }                      // 0 to 8 s
inline double decayTime(int k) { return .001 + .0026 * std::pow(coarse(k, 32), 3); }                  // 0 to 77 s, from full to nothing
inline double lfoRate(int k) { return .3 * (coarse(k, 32) + 1); }                                     // 0.3 to 9.6 Hz

struct Envelope {                                            // straight lines; the filter and loudness chips bend them into curves
    enum Stage { Off, Attack, Decay, Release } stage = Off; double v = 0; bool endAfterAttack = false;
    void start() { stage = Attack; endAfterAttack = false; }
    void release(bool finish) { if (stage == Attack && finish) endAfterAttack = true; else if (stage != Off) stage = Release; }
    // Moves on by dt seconds.
    double step(double dt, int a, int d, double s, int r) {
        if (stage == Attack) { const double t = attackTime(a), left = (1 - v) * t; if (left <= dt) { v = 1; stage = endAfterAttack ? Release : Decay; dt -= left; } else { v += dt / t; dt = 0; } }
        if (stage == Decay && dt > 0) v = v > s ? std::max(s, v - dt / decayTime(d)) : std::min(s, v + dt / decayTime(d));
        if (stage == Release && dt > 0) { v -= dt / decayTime(r); if (v <= 0) { v = 0; stage = Off; } }
        return v;
    }
};

// The voltage smoothing: 2.2k, then 330k and 100k that analog switches can short out, into 33n.
enum Lag { Straight, Short, Middle, Long };
constexpr double kLagTime[4] = { 2.2e3 * 33e-9, 102.2e3 * 33e-9, 332.2e3 * 33e-9, 432.2e3 * 33e-9 };   // 73 us, 3.4, 11 and 14.3 ms

struct Voice {
    int note = -1, group = 0, semis = 24; bool gate = false, held = false, sounding = false; double velocity = 0, since = 0; long long born = 0, freed = 0;
    Envelope e1, e2, e3; uint32_t phase[2] {}, inc[2] {}; const Cycle* wave[2] {}; bool subOn = true;
    float cv[3] {}, want[3] {}, lag[2] { 1, 1 }; Filter2044 filter;  uint64_t idle = 0;       // cv: converter codes 0 to 255 for filter, emphasis, loudness
    int place[2] {}, from[2] {};
};

class Engine {
public:
    Program prog; float level = 0;                          // set by the owner before process()
    std::shared_ptr<const TableSet> tables = ownTables();
    std::array<Voice, kVoices> v;
    void swapTables(std::shared_ptr<const TableSet>& t) { tables.swap(t); for (auto& x : v) for (int o = 0; o < 2; ++o) if (x.wave[o]) x.wave[o] = &tables->table[(size_t) x.from[o]][(size_t) x.place[o]]; }

    void prepare(double rate) { fs = rate; out.prepare(kClock, rate); drop(); hp[0] = hp[1] = hpx[0] = hpx[1] = 0; hpk = (float) std::exp(-2 * kPi * 7.2 / rate); gain = -1; }
    int latency() const { return (int) std::lround(out.latencyIn() * fs / kClock); }
    int active() const { int n = 0; for (auto& x : v) n += x.sounding; return n; }

    void noteOn(int note, float velocity) {
        for (const auto& z : zones()) {
            if (z.count == 0 || note < z.low || note > z.high) continue;
            const int slots = z.count / z.per; int best = -1; const auto at0 = [&](int slotNo) -> Voice& { return v[(size_t) z.voice[slotNo * z.per]]; };
            if (slots == 1) best = 0; else {                 // the voices take turns; with none free, the one that has waited longest
                for (int i = 0; i < slots && best < 0; ++i) { const int s = (turn[z.id] + 1 + i) % slots; if (!at0(s).sounding) best = s; }
                for (int s = 0; s < slots; ++s) if (!at0(s).gate && at0(s).sounding && (best < 0 || (at0(best).sounding && at0(s).freed < at0(best).freed))) best = s;
                if (best < 0) for (int s = 0; s < slots; ++s) if (best < 0 || at0(s).born < at0(best).born) best = s;
            }
            turn[z.id] = best; bool anyHeld = false; for (auto& x : v) anyHeld |= x.gate; if (!anyHeld) lfoWait[0] = lfoWait[1] = 0;
            for (int i = 0; i < z.per; ++i) {
                const int n = z.voice[best * z.per + i]; auto& x = v[(size_t) n]; const bool fresh = !x.sounding;
                if (fresh) { for (int o = 0; o < 2; ++o) x.phase[o] = (uint32_t) (x.phase[o] + x.inc[o] * (ticks - x.idle)); x.filter.reset(); x.cv[2] = 0; x.e1.v = x.e2.v = 0; }   // the counters never stopped
                x.note = note; x.group = z.group < 2 ? z.group : n & 1; x.semis = prog.s[(size_t) (Sem1 + n)]; x.velocity = velocity; x.gate = true; x.held = false; x.born = ++serial; x.since = 0;
                x.e1.start(); x.e2.start(); x.e3.v = 0; x.e3.start(); x.sounding = true; control(x, 0, true); if (fresh) { x.cv[0] = x.want[0]; x.cv[1] = x.want[1]; }
            }
        }
    }
    void noteOff(int note) { for (auto& x : v) if (x.gate && !x.held && x.note == note) { if (pedal) x.held = true; else letGo(x); } }
    void setPedal(bool on) { pedal = on; if (!on) for (auto& x : v) if (x.held) letGo(x); }
    void setBend(float b) { bend = b; } void setWheel(float w) { wheel = w; } void setTouch(float t) { touch = t; }
    void allOff(bool now) { pedal = false; for (auto& x : v) if (now) { stop(x); } else if (x.gate) letGo(x); }
    void drop() { for (size_t i = 0; i < kVoices; ++i) { v[i] = Voice(); v[i].phase[0] = (uint32_t) (i * 397 + 101) * 2654435761u >> 12; v[i].phase[1] = (uint32_t) (i * 211 + 57) * 2246822519u >> 12; }
        pedal = false; ticks = 0; slot = 0; untilSlot = 0; lfoPhase[0] = lfoPhase[1] = 0; lfoWait[0] = lfoWait[1] = 0; turn[0] = turn[1] = -1; }

    void process(float* l, float* r, int n) {
        const float goal = std::pow((float) prog.s[Volume] / 127.f, 2.f) * .95f; if (gain < 0) gain = goal; const float b = (float) prog.s[Basis] / 127.f, near = std::sqrt(.5f * (1 + b)), far = std::sqrt(.5f * (1 - b));
        for (int i = 0; i < n; ++i) {
            for (int need = out.needed(); need > 0;) {
                if (at == have) { run(); } const int m = std::min(need, have - at); for (int k = 0; k < m; ++k, ++at) out.push(mix[0][at], mix[1][at]); need -= m;
            }
            float a, c; out.pull(a, c); gain += .002f * (goal - gain);
            const float in[2] = { (a * near + c * far) * gain, (c * near + a * far) * gain }; float* o[2] = { l + i, r + i };
            for (int s = 0; s < 2; ++s) { hp[s] = hpk * (hp[s] + in[s] - hpx[s]); hpx[s] = in[s]; *o[s] = hp[s]; }
        }
    }
    double secondsPerVisit() const { static const double d[3] = { .0048, .0012, .00015 }; return d[std::clamp(prog.s[Speed], 0, 2)]; }

private:
    struct Zone { int id, count, per, group, low, high; int voice[8]; };
    std::array<Zone, 2> zones() const {                      // group A has voices 1, 3, 5, 7 and group B has 2, 4, 6, 8
        const int s = prog.s[Split], solo = prog.s[Sound];
        switch (prog.s[Keyb]) {
            case 1: return { { { 0, 8, 2, 2, 0, 127, { 0, 1, 2, 3, 4, 5, 6, 7 } }, {} } };
            case 2: return { { { 0, 8, 4, 2, 0, 127, { 0, 1, 2, 3, 4, 5, 6, 7 } }, {} } };
            case 3: return { { { 0, 8, 8, 2, 0, 127, { 0, 1, 2, 3, 4, 5, 6, 7 } }, {} } };
            case 4: return { { { 0, 4, 1, 0, s, 127, { 0, 2, 4, 6 } }, { 1, 4, 1, 1, 0, s - 1, { 1, 3, 5, 7 } } } };
            case 5: return { { { 0, 4, 4, 0, s, 127, { 0, 2, 4, 6 } }, { 1, 4, 1, 1, 0, s - 1, { 1, 3, 5, 7 } } } };
            case 6: return { { { 0, 2, 2, 0, s, 127, { 0, 2 } }, { 1, 6, 1, 1, 0, s - 1, { 1, 3, 4, 5, 6, 7 } } } };
            case 7: return { { { 0, 6, 1, 0, s, 127, { 0, 2, 4, 5, 6, 7 } }, { 1, 2, 2, 1, 0, s - 1, { 1, 3 } } } };
            case 8: return { { { 0, 4, 4, 0, s, 127, { 0, 2, 4, 6 } }, { 1, 4, 4, 1, 0, s - 1, { 1, 3, 5, 7 } } } };
            default: return { { { 0, 8, 1, solo, 0, 127, { 0, 1, 2, 3, 4, 5, 6, 7 } }, {} } };
        }
    }
    void letGo(Voice& x) { const auto& g = prog.g[(size_t) x.group]; x.gate = x.held = false; x.freed = ++serial; x.e1.release(g[A1] > 52); x.e2.release(g[A2] > 52); }   // very slow attacks finish by themselves
    void stop(Voice& x) { x.sounding = x.gate = x.held = false; x.note = -1; x.idle = ticks; x.e1 = x.e2 = x.e3 = Envelope(); }

    static double lfoShape(double p, int shape) { switch (coarse(shape, 4)) { case 0: return p < .25 ? 4 * p : p < .75 ? 2 - 4 * p : 4 * p - 4; case 1: return 1 - 2 * p; case 2: return 2 * p - 1; default: return p < .5 ? 1 : -1; } }
    // What the processor does when it comes round to a voice.
    void control(Voice& x, double dt, bool start) {
        const auto& g = prog.g[(size_t) x.group]; const auto on = [&](int i) { return g[(size_t) i] != 0; }; const auto k = [&](int i) { return g[(size_t) i] / 63.0; };
        const double visit = secondsPerVisit() * kVoices;
        // A start does not wait for the next visit: attacks shorter than one visit are complete at once, and the lag gives them their slope.
        const auto ahead = [&](const Envelope& e, int a) { return start && attackTime(a) < visit ? (1 - e.v) * attackTime(a) : dt; };
        const double e1 = x.e1.step(ahead(x.e1, g[A1]), g[A1], g[D1], part(g[S1], 32), g[R1]), e2 = x.e2.step(ahead(x.e2, g[A2]), g[A2], g[D2], k(S2), g[R2]);
        double e3 = x.e3.step(dt, g[A3], g[D3], 0, 0); const double pitch3 = (g[Att3] - 32) / 31.0;
        const int grp = x.group; const double wait = std::pow(part(g[LfoDelay], 16), 2) * 10, fade = wait <= 0 || on(TM) ? 1 : std::clamp(lfoWait[grp] / wait, 0.0, 1.0);
        const double raw = lfoShape(lfoPhase[grp], g[LfoShape]), depth = std::min(1.0, k(ModDepth) + wheel) * fade * (on(TM) ? touch : 1), lfo = raw * depth;
        const int bd = g[BD]; static const int range[4] = { 2, 4, 7, 12 }; const double bendP = bd == 1 || bd == 5 || bd == 6 ? bend * range[g[BI]] : 0, bendF = bd == 2 || bd == 5 || bd == 7 ? bend * 36.0 : 0, bendW = bd == 3 || bd == 6 || bd == 7 ? bend * 63.0 : 0, bendS = bd == 4 ? bend * range[g[BI]] : 0;

        // pitch: a number added to a 20-bit counter 183,824 times a second
        static const double detune[8] = { 0, .03, .06, .12, .24, 7, 12, 24 }; const double base = x.note + x.semis - 24 + bendP, env = e3 * pitch3 * std::abs(pitch3) * 24;
        const double p[2] = { base + (on(MO) ? lfo : 0) + (on(EO) ? env : 0), base + detune[g[Detu]] + bendS + (on(MS) ? lfo : 0) + (on(ES) ? env : 0) };
        for (int o = 0; o < 2; ++o) x.inc[o] = (uint32_t) std::clamp(std::lround(prog.s[Tune] * std::pow(2.0, (p[o] - 69) / 12) * (1 << kBits) / kClock), 1L, kMaxStep);

        // which wave: a 7-bit number, the chosen table below and the upper waves above, so a sweep is a staircase and runs on into the upper waves
        const double moved = e1 * part(g[Env1Waves], 32) * 63 + (on(MW) ? lfo * 32 : 0) + (on(TW) ? touch * 63 : 0) + bendW - g[KW] / 4.0 * (x.note - 36), first = g[WavesOsc] + 64 * g[UW] + moved;
        const double second = g[SW] == 0 ? first + g[WavesSub] : 64 * g[UW] + g[WavesSub] + (g[SW] == 2 ? e3 * part(g[Att3], 16) * 63 : 0); x.subOn = g[SW] != 3;
        const double w[2] = { first, second };
        for (int o = 0; o < 2; ++o) { const int to = (int) std::floor(w[o] + .001); const bool upper = to & 64; x.place[o] = to & 63; x.from[o] = upper ? kUpper : prog.s[TableNo]; x.wave[o] = &tables->table[(size_t) x.from[o]][(size_t) x.place[o]]; }

        // three voltages, each from an 8-bit converter of about 3.5 V
        static const double follow[8] = { 0, 1 / 3., 2 / 3., 1, 1.25, 1.5, 1.75, 2 }; const double range1 = 63 * 1.9 * part(g[Env1Vcf], 32);
        const double f = g[Cutoff] * 1.9 + e1 * (on(VF) ? x.velocity : 1) * range1 + follow[g[KF]] * (x.note + x.semis - 24 - 48) + (on(MF) ? lfo * 30 : 0) + (on(TF) ? touch * 48 : 0) + bendF;
        x.want[0] = (float) std::clamp(std::floor(f * 2), 0.0, 255.0);                     // two codes for a semitone
        x.want[1] = (float) std::floor(part(g[Emphasis], 16) * 255);
        static const double tilt[8] = { 1, .7, .45, .2, 0, -.3, -.6, -1 }; const double key = std::clamp((x.note - 36) / 60.0, 0.0, 1.0), t = tilt[g[KL]], byKey = t >= 0 ? 1 - t * (1 - key) : 1 + t * key;
        const double knob = part(g[Env2Loud], 32), a = e2 * knob * byKey * (on(VL) ? .35 + .65 * x.velocity : 1) * (on(TL) ? .3 + .7 * touch : 1) * (on(ML) ? .8 + .2 * raw : 1);
        x.want[2] = a <= 0 ? 0.f : (float) std::floor(128 + 127 * std::min(1.0, a));      // the amplifier opens near 1.8 V
        x.lag[0] = lagFor(choose(x.e1, start, g[A1], g[D1], g[R1])); x.lag[1] = lagFor(choose(x.e2, start, g[A2], g[D2], g[R2]));
    }
    // The switches are the program's choice. Ours: the straight path for the quickest settings, the long one where steps need rounding.
    static Lag choose(const Envelope& e, bool start, int a, int d, int r) {
        const int n = start || e.stage == Envelope::Attack ? coarse(a, 16) : (e.stage == Envelope::Decay ? coarse(d, 32) : coarse(r, 32)) / 2; return n == 0 ? Straight : n <= 2 ? Short : n <= 4 ? Middle : Long;
    }
    float lagFor(Lag l) const { return (float) (1 - std::exp(-kStep / kClock / kLagTime[l])); }

    static constexpr int kStep = 16;
    void run() {                                             // sixteen steps of the machine
        const double dt = kStep / kClock; untilSlot -= dt; ticks += kStep;
        while (untilSlot <= 0) {
            untilSlot += secondsPerVisit(); if (slot == 0) for (int g = 0; g < 2; ++g) { lfoPhase[g] += lfoRate(prog.g[(size_t) g][LfoRate]) * secondsPerVisit() * kVoices; lfoPhase[g] -= std::floor(lfoPhase[g]); lfoWait[g] += secondsPerVisit() * kVoices; }
            auto& x = v[(size_t) slot]; if (x.sounding) { control(x, x.since, false); x.since = 0; } slot = (slot + 1) % kVoices;
        }
        std::memset(mix, 0, sizeof mix);
        for (int n = 0; n < kVoices; ++n) {
            auto& x = v[(size_t) n]; if (!x.sounding) continue; x.since += dt; const float before = loudness(x.cv[2]);
            x.cv[0] += x.lag[0] * (x.want[0] - x.cv[0]); x.cv[1] = x.want[1]; x.cv[2] += x.lag[1] * (x.want[2] - x.cv[2]);
            x.filter.set(20 * std::exp2(x.cv[0] / 24), emphasis(x.cv[1]), kClock);
            float amp = before; const float da = (loudness(x.cv[2]) - before) / kStep; float* o = mix[n & 1]; const auto &w0 = *x.wave[0], &w1 = *x.wave[1]; constexpr uint32_t mask = (1u << kBits) - 1; uint32_t p0 = x.phase[0], p1 = x.phase[1];
            // The two oscillators share one converter: 8 ticks of the first, 9 of the second. The filter sees the average.
            const float g0 = kDrive * 8 / 17 / 128, g1 = x.subOn ? kDrive * 9 / 17 / 128 : 0;
            for (int i = 0; i < kStep; ++i) { p0 = (p0 + x.inc[0]) & mask; p1 = (p1 + x.inc[1]) & mask; const float y = x.filter.run(((float) w0[p0 >> (kBits - 7)] + .5f) * g0 + ((float) w1[p1 >> (kBits - 7)] + .5f) * g1); amp += da; o[i] += y * amp * kLevel; }
            x.phase[0] = p0; x.phase[1] = p1;
            if (x.e2.stage == Envelope::Off && x.cv[2] < 60) stop(x);
        }
        at = 0; have = kStep;
    }
    // CEM 3360 by its exponential input: 3.5 V x 857 / 12857 = 233 mV for 255 codes, 3 mV a dB.
    static float loudness(float code) { return std::exp((code - 255) * .305f * .11513f); }
    // SSM 2044: nothing below the 0.7 V diode, then in proportion; trimmed to stop just short of oscillation.
    static float emphasis(float code) { return 3.95f * std::max(0.f, (code / 255 - .2f) / .8f); }
    // Full scale is 7.8 V, 82k into 220 ohms: 10.4 mV each way at an input that bends over 52 mV.
    static constexpr float kDrive = .2f, kLevel = 5.f;
    double fs = 48000, untilSlot = 0, lfoPhase[2] {}, lfoWait[2] {}; int slot = 0, turn[2] { -1, -1 }, at = 0, have = 0; long long serial = 0; uint64_t ticks = 0; bool pedal = false;
    float bend = 0, wheel = 0, touch = 0, mix[2][kStep] {}, gain = -1, hp[2] {}, hpx[2] {}, hpk = 1; Resampler out;
};
}
