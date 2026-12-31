// AGH19: master VCO -> AY-3-0214 top octave -> 4520 dividers -> one RC "chopper" per key and footage.
// The 8' gate gets a short differentiated pulse, so its capacitor charges for the whole cycle (saw).
// The 4' gate gets the raw square wave, so its capacitor charges for half a cycle and sits at zero for the rest.
#pragma once
#include "Circuit.h"

namespace voc {

struct OrganParams { double draw[6] = {0, 0, 0, 0, 0, 0}; double bright = 0; double sustain = 0; int perc = 0; bool percSoft = false, percFast = true; };

struct ToneBuses { double u4 = 0, l4 = 0, u8 = 0, l8 = 0, organ = 0; };

class ToneGenerator {
public:
    static constexpr int kLow = 24, kHigh = 96, kKeys = kHigh - kLow + 1, kSplit = 60;   // hardware keys are 36..84

    void prepare(double fs_) {
        fs = fs_;
        static const double ratio[12] = {254, 479.5, 452.5, 427, 403, 380.5, 359, 339, 320, 302, 285, 269}; // C, C#..B
        for (int pc = 0; pc < 12; ++pc) top[pc] = 302.0 * 1760.0 / ratio[pc];     // Hz at MIDI 85..96
        for (int k = 0; k < kKeys; ++k) {
            auto& key = keys[(size_t)k]; key = Key{};
            const int m = kLow + k, pc = m % 12; key.pc = pc;
            key.shift = (pc == 0 ? 96 - m : 84 + pc - m) / 12;                    // octaves below the top octave
            gateParts(m, pc, key);
        }
        setPitch(0);
        aAtk = onePoleCoef(33e3 * 0.47e-6, fs / kCtl); aRel = onePoleCoef(48e3 * 0.47e-6, fs / kCtl);
        busDecay = std::exp(-kCtl / (1.0 * fs));                                  // 10 uF * 100 k
        for (int o = 0; o < kOct; ++o) { flute[o].set(1.45 * 8.1758 * std::pow(2.0, o + 1), 0.9, fs); flute[o].reset(); }
        for (auto& p : master) p = 0;
        ctl = 0; kill = 0; bus = 0; percEnv = 0;
        brightLp.setLow(5200, fs); brightLp.reset(); prev = ToneBuses{};
    }
    void setPitch(double semis) { bend = std::pow(2.0, semis / 12.0); }
    void setRelease(double x) { relKnob = taperA(x); }

    bool noteOn(int m) {                                                          // true when the gate rises
        fold(m); auto& k = keys[(size_t)(m - kLow)];
        const bool rise = held == 0;
        if (!k.down) { k.down = true; ++held; }
        kill = (int)(0.050 * fs / kCtl);                                          // Q155: 50 ms wipe of old tails
        if (rise) percEnv = 1;
        return rise;
    }
    void noteOff(int m) { fold(m); auto& k = keys[(size_t)(m - kLow)]; if (k.down) { k.down = false; --held; } }
    void allOff() { for (auto& k : keys) { k.down = false; } held = 0; }
    bool gate() const { return held > 0; }

    ToneBuses process(const OrganParams& org, bool organOn) {
        if (ctl-- <= 0) { ctl = kCtl - 1; control(org, organOn); }
        for (int pc = 0; pc < 12; ++pc) { master[pc] += top[pc] * bend / (256.0 * fs); if (master[pc] >= 1) master[pc] -= 1; }
        ToneBuses now; double oct[kOct] = {}, raw = 0;
        for (int i = 0; i < nActive; ++i) {
            auto& k = keys[(size_t)active[i]];
            const bool upper = active[i] + kLow >= kSplit;
            const double inc = top[k.pc] * bend / (fs * (double)(1 << k.shift));
            if (k.e > 1e-4) {
                double b8 = 0, b4 = 0;
                const double o8 = saw(k, inc, b8), o4 = halfSaw(k, 2 * inc, b4);
                if (upper) { now.u8 += o8; prev.u8 += b8; now.u4 += o4; prev.u4 += b4; }
                else       { now.l8 += o8; prev.l8 += b8; now.l4 += o4; prev.l4 += b4; }
            } else k.v8 = k.v4 = 0;
            if (organOn && k.oe > 1e-4) organKey(active[i] + kLow, k, org, oct, raw);
        }
        if (organOn) {
            double f = 0; for (int o = 0; o < kOct; ++o) f += flute[o].lp(oct[o]);
            now.organ = (1 - org.bright) * 1.5 * f + org.bright * 0.8 * brightLp.lp(raw);
        }
        const ToneBuses out = prev; prev = now;
        return out;
    }

    double keyEnv(int m) const { return keys[(size_t)(m - kLow)].e; }

private:
    static constexpr int kCtl = 16, kOct = 10;
    struct Key {
        int pc = 0, shift = 0; bool down = false;
        double e = 0, oe = 0;                                                     // tone-gate and organ envelopes
        double v8 = 0, v4 = 0, p8 = 0, p4 = 0, hold8 = 0;
        double a8 = 0, a4 = 0, amp8 = 0, amp4 = 0, r8 = 0, r4 = 0, tw = 0;
        double vMax8 = 0, vMax4 = 0;
    };
    static void fold(int& m) { while (m < kLow) m += 12; while (m > kHigh) m -= 12; }

    // Timing capacitors from the AGH19 table (uF). Keys outside the original 49 continue the octave series.
    void gateParts(int m, int pc, Key& k) {
        const int grp = pc >= 1 && pc <= 5 ? 0 : (pc == 0 ? 3 : (pc <= 7 ? 1 : 2));  // C#-F, F#-G, G#-B, C
        int oct = m == 84 ? 4 : (m - 36) / 12; if (m < 36) oct = -1; if (m > 84) oct = 4;
        // index: octave 0 = lowest (C1..B1) .. 3, 4 = top C
        const bool low = grp == 0 || grp == 3;                                    // columns C..F
        double c8, c4, r8 = 470e3, r4 = 470e3, cp;
        switch (oct) {
            case 4:  c8 = 0.0068; c4 = 0.0015; r4 = 390e3; cp = 0.001; break;
            case 3:  c8 = low ? 0.015 : 0.01; c4 = low ? 0.0033 : (pc <= 7 ? 0.0022 : (pc <= 9 ? 0.0018 : 0.0015)); cp = 0.001; break;
            case 2:  c8 = low ? 0.033 : 0.022; c4 = low ? 0.0068 : 0.0047; cp = 0.001; break;
            case 1:  c8 = low ? 0.068 : 0.047; c4 = low ? 0.015 : 0.01; r8 = low ? 330e3 : 390e3; cp = low ? 0.0022 : 0.0015; break;
            case 0:  c8 = low ? 0.12 : 0.1; c4 = low ? 0.033 : 0.022; r8 = low ? 220e3 : 270e3; cp = low ? 0.0039 : 0.0027; break;
            default: c8 = low ? 0.24 : 0.2; c4 = low ? 0.068 : 0.047; r8 = low ? 220e3 : 270e3; cp = low ? 0.0078 : 0.0054; break;
        }
        if (m > 84) { c8 *= 0.6; }
        k.a8 = onePoleCoef(par(100e3, r8) * c8 * 1e-6, fs); k.a4 = onePoleCoef(par(100e3, r4) * c4 * 1e-6, fs);
        k.amp8 = r8 / (r8 + 100e3); k.amp4 = r4 / (r4 + 100e3); k.r8 = 100e3 / r8; k.r4 = 100e3 / r4;
        k.tw = 1.5 * 26e3 * cp * 1e-6 * fs;                                       // chopper on-time, samples
    }
    static double dio(double v) { return v > 0.55 ? v - 0.55 : 0; }               // D2, D3...

    double saw(Key& k, double inc, double& blep) {
        const double a = k.vMax8;
        double p = k.p8 + inc;
        if (p >= 1) {
            p -= 1; const double d = std::min(1.0, p / inc), h = -dio(k.v8) * k.r8;
            k.v8 = 0; k.hold8 = std::max(0.0, k.tw - d); k.p8 = p;
            blep = h * d * d * 0.5;
            return -h * (1 - d) * (1 - d) * 0.5;
        }
        k.p8 = p;
        if (k.hold8 >= 1) { k.hold8 -= 1; return 0; }
        const double part = 1 - k.hold8; k.hold8 = 0;
        k.v8 += (a - k.v8) * k.a8 * part;
        return dio(k.v8) * k.r8;
    }
    double halfSaw(Key& k, double inc, double& blep) {
        double p = k.p4 + inc;
        if (p >= 1) {
            p -= std::floor(p); const double d = std::min(1.0, p / inc), h = -dio(k.v4) * k.r4;
            k.v4 = 0; k.p4 = p; blep = h * d * d * 0.5;
            return -h * (1 - d) * (1 - d) * 0.5;
        }
        k.p4 = p;
        if (p < 0.5) return 0;
        const double part = std::min(1.0, (p - 0.5) / inc);
        k.v4 += (k.vMax4 - k.v4) * k.a4 * part;
        return dio(k.v4) * k.r4;
    }

    double phaseOf(int m, double mult) const {                                    // divider phase for a sounding pitch
        const int pc = m % 12, sh = (pc == 0 ? 96 - m : 84 + pc - m) / 12;
        const double x = master[pc] * 256.0 * mult / std::pow(2.0, sh); return x - std::floor(x);
    }
    void organKey(int m, Key& k, const OrganParams& o, double* oct, double& raw) {
        static const int off[6] = {-12, 0, 7, 12, 19, 24};                        // 16' 8' 5 1/3' 4' 2 2/3' 2'
        for (int i = 0; i < 6; ++i) {
            double g = o.draw[i] * k.oe;
            if ((i == 3 && (o.perc & 1)) || (i == 4 && (o.perc & 2))) g += (o.percSoft ? 0.6 : 1.2) * percEnv * k.oe;
            if (g < 1e-5) continue;
            int n = m + off[i]; while (n > 108) n -= 12;
            const int pc = n % 12, sh = (pc == 0 ? 96 - n : 84 + pc - n) / 12;     // may be -1 for 2' at the top
            const double mul = sh >= 0 ? 1.0 / (double)(1 << sh) : (double)(1 << -sh);
            const double inc = top[pc] * bend * mul / fs;
            double p = master[pc] * 256.0 * mul; p -= std::floor(p);
            double s = p < 0.5 ? 1 : -1;
            s += blep(p, inc); double q = p + 0.5; if (q >= 1) q -= 1; s -= blep(q, inc);
            s *= 0.5 * g; raw += s; oct[std::min(kOct - 1, n / 12)] += s;
        }
    }
    static double blep(double t, double dt) {
        if (t < dt) { t /= dt; return t + t - t * t - 1; }
        if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
        return 0;
    }

    void control(const OrganParams& org, bool organOn) {
        // HVH105 release generator: held at the knob voltage while a key is down, then 1 s discharge.
        if (held > 0) bus = relKnob * 10.0 / kE0; else bus *= busDecay;
        double b = bus; if (kill > 0) { --kill; b = 0; }
        const double oRel = onePoleCoef(0.008 + 2.0 * org.sustain * org.sustain, fs / kCtl), oAtk = onePoleCoef(0.0015, fs / kCtl);
        percEnv *= std::exp(-kCtl / ((org.percFast ? 0.14 : 0.45) * fs));
        nActive = 0;
        for (int i = 0; i < kKeys; ++i) {
            auto& k = keys[(size_t)i];
            const bool was = k.e > 1e-4;
            if (k.down) k.e += (1 - k.e) * aAtk; else if (k.e > b) k.e += (b - k.e) * aRel;
            k.oe += k.down ? (1 - k.oe) * oAtk : -k.oe * oRel;
            if (!was && k.e > 1e-4) {                                             // pick up the free-running divider phase
                k.p8 = phaseOf(i + kLow, 1); k.p4 = 2 * k.p8; k.p4 -= std::floor(k.p4); k.v8 = k.v4 = 0; k.hold8 = 0;
            }
            const double ve = std::max(0.0, k.e * kE0 - 0.6);                     // emitter follower Q1
            k.vMax8 = ve * k.amp8; k.vMax4 = ve * k.amp4;
            if (k.e > 1e-4 || (organOn && k.oe > 1e-4)) active[nActive++] = i;
        }
    }

    static constexpr double kE0 = 12.6;                                           // key supply, set from the TP3A-TP6A table
    std::array<Key, kKeys> keys{};
    int active[kKeys] = {}, nActive = 0, held = 0, ctl = 0, kill = 0;
    double fs = 96000, top[12] = {}, master[12] = {}, bend = 1, aAtk = 0, aRel = 0, busDecay = 0, bus = 0, relKnob = 0, percEnv = 0;
    TwoPole flute[kOct]; OnePole brightLp; ToneBuses prev;
};

} // namespace voc
