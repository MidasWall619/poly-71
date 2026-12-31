// Formanta "Maestro" four-voice synthesizer, modelled from its factory schematics. Component names are the drawings'
// (timbre block A4, converter and chorus block A2, processor block A1). Volts, ohms, farads, seconds. No JUCE in here.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <vector>

namespace ms {

constexpr double pi = 3.14159265358979323846, kVt = 0.02585, kRail = 10.8;
inline double clip(double x, double lim) { return std::clamp(x, -lim, lim); }

// ---- Any analog transfer function up to third order, by bilinear transform --------------------------------------------------
struct Analog {
    // Coefficients of s^0, s^1, s^2, s^3.
    void set(std::array<double, 4> n, std::array<double, 4> d, double fs) {
        const double k = 2 * fs; double B[4]{}, A[4]{};
        static constexpr double m[4][4] = {{1, 3, 3, 1}, {1, 1, -1, -1}, {1, -1, -1, 1}, {1, -3, 3, -1}}; // (1-z)^i (1+z)^(3-i)
        double p = 1;
        for (int i = 0; i < 4; ++i, p *= k) for (int j = 0; j < 4; ++j) { B[j] += n[(size_t)i] * p * m[i][j]; A[j] += d[(size_t)i] * p * m[i][j]; }
        for (int j = 0; j < 4; ++j) { b[j] = B[j] / A[0]; a[j] = A[j] / A[0]; }
    }
    double tick(double x) {
        const double y = b[0] * x + z[0];
        z[0] = b[1] * x - a[1] * y + z[1]; z[1] = b[2] * x - a[2] * y + z[2]; z[2] = b[3] * x - a[3] * y;
        return y;
    }
    void reset() { z[0] = z[1] = z[2] = 0; }
    double b[4]{}, a[4]{}, z[3]{};
};

// ---- The 20 timbres. The button logic (DD4-DD13) only ever picks a waveform, an envelope and an output path. ------------------
enum Group { Keys, Strings, Wood, Brass };                 // buttons, top to bottom
enum Wave { Saw, Square, Pulse };
enum Path { PianoPath, FilterPath, HarpsiPath, StringPath, PiccoloPath, FlutePath, ClarinetPath, OboePath, BassoonPath };
struct Timbre { Wave wave; int env; Path path; };
// reg: 0 = 32', 1 = 16', 2 = 8', 3 = 4', 4 = 2'
inline Timbre timbre(int group, int reg) {
    switch (group) {
        case Keys:    return reg == 1 || reg == 2 ? Timbre{Saw, 1, PianoPath} : Timbre{Pulse, 1, HarpsiPath};
        case Strings: return reg == 0 ? Timbre{Saw, 1, FilterPath} : Timbre{Saw, 3, StringPath};
        case Brass:   return {Saw, 2, FilterPath};
        default: break;
    }
    static constexpr Timbre wood[5] = {{Pulse, 3, BassoonPath}, {Square, 3, ClarinetPath}, {Pulse, 3, OboePath}, {Square, 3, FlutePath}, {Square, 3, PiccoloPath}};
    return wood[reg];
}

// ---- Pitch: one master oscillator, one programmable divider per voice ----------------------------------------------------------
constexpr double kMaster = 32000 * 43.6535;                // lowest F (32') divides by 32000: just fits the 10-bit counters
inline int divider(double note) { return std::max(16, (int)std::lround(kMaster / (440.0 * std::pow(2.0, (note - 69) / 12.0)))); }

struct Osc {
    void set(int d, bool now) { next = d; if (now || div == 0) { div = d; pos = 0; rescale(); latched = div / pre; } }
    // cycles: master clock cycles in this sample. Returns the chosen wave at its connector, in volts, one sample late.
    double tick(Wave w, double cycles) {
        const double p0 = pos, p1 = p0 + cycles, unit = 10.0 / code();   // DD13 in the feedback of DA1 divides by the last period
        double prev = 0, now = 0;
        auto step = [&](double at, double dv) {              // band-limited step, d samples ago
            const double d = std::clamp((p1 - at) / cycles, 0.0, 1.0); prev += dv * d * d * .5; now -= dv * (1 - d) * (1 - d) * .5;
        };
        const double end = std::min(p1, (double)div);
        if (w == Saw) { const int len = pre * coarse; const double at = std::floor(end / len) * len; if (at > p0 && at < div) step(at, unit * coarse); }
        else { const double at = w == Square ? high() : width(); if (at > p0 && at <= end) step(at, w == Square ? -5.0 : -21.6); }
        if (p1 >= div) {
            const double at = div; step(at, w == Saw ? -unit * coarse * std::floor((div - 1) / (double)(pre * coarse)) : w == Square ? 5.0 : 21.6);
            pos = p1 - at; latched = div / pre; div = next; rescale();
            coarse = bits > 0 ? (latched >> bits) + 1 : 1;
            flip = -flip; const double d = std::clamp(pos / cycles, 0.0, 1.0); sub = heldSub + carrySub + flip * d * d; carrySub = -flip * (1 - d) * (1 - d);
        } else { pos = p1; sub = heldSub + carrySub; carrySub = 0; }
        heldSub = flip;
        const double y = w == Saw ? std::floor(pos / (pre * coarse)) * coarse * 10.0 / code() : w == Square ? (pos < high() ? 5.0 : 0.0) : (pos < width() ? 10.8 : -10.8);
        const double out = held + carry + prev; held = y; carry = now;
        return w == Saw ? std::min(out, 11.0) : out;             // a big jump down in pitch overruns DA1 for one period
    }
    // The feedback converter only sees the top seven bits of the latched count; its three lowest are tied high.
    double code() const { return (latched & ~7) | 7; }
    int div = 0;
    int bits = 0;                                            // mod: how many converter bits still work, 0 = all
    double sub = 0;                                          // mod: one more divide-by-two stage, +-1
private:
    // Below the instrument's own keyboard the ten-bit counter would overflow; there (only) it is given a slower clock.
    void rescale() { const int old = pre; pre = 32; while (div / pre > 1023) pre *= 2; if (pre != old) latched = latched * old / pre; }
    double high() const { return (div + 1) / 2; }            // 8253 in mode 3
    // DA3.2 flips where the ramp passes 1.12 V; the smoothing filter in front of it eats about 10 us.
    double width() const {
        if (coarse > 1) return std::min(std::ceil(.112 * code() / coarse) * coarse * pre, (double)div - pre);
        return std::max(8.0, .112 * code() * pre - 10e-6 * kMaster);
    }
    double pos = 0, carry = 0, held = 0; int next = 0, latched = 500, pre = 32, coarse = 1; double flip = 1, heldSub = 1, carrySub = 0;
};

// ---- One voice: three envelope networks into one capacitor, and a single transistor as the amplifier ----------------------------
struct Voice {
    void prepare(double rate) {
        fs = rate;
        // DA3.1: Sallen-Key that smooths the staircase. 7.5k 7.5k, 1500 pF, 1000 pF.
        smooth.set({1, 0, 0, 0}, {1, 2 * 7.5e3 * 1e-9, 7.5e3 * 7.5e3 * 1.5e-9 * 1e-9, 0}, fs); smooth.reset();
    }
    void gate(bool on) { gateOn = on; }
    // busA: decay line voltage at this voice's 22k. Returns the current into the mixing node, amps.
    // subVolts: the sub-octave mod at the collector node. rail: supply voltage, 1 = healthy.
    double tick(const Timbre& t, double cycles, double busA, double subVolts = 0, double rail = 1) {
        const double dt = 1 / fs, C1 = 10e-6, C3 = 1e-6;
        // Envelopes. The transistor pair gives 11.4 V while the key is down, about 0 V otherwise.
        const double key = 11.4 * rail, g1 = gateOn && t.env == 1 ? key : 0, g2 = gateOn && t.env == 2 ? key : 0, g3 = gateOn && t.env == 3 ? key : 0;
        double i3 = 0;                                       // current into C3
        auto shaper = [&](double& c, double source, double rs, double rout) { // C1 or C2, its clamp diode, 100k and a diode to C3
            double node = source - c;
            if (node < -.6) { c += (node + .6) / rs * dt / C1; node = -.6; }
            const double into = std::max(0.0, node - .6 - v3) / (rs + rout + dt / C3);
            c += (std::max(0.0, node) / 100e3 + into) * dt / C1;
            i3 += into;
        };
        shaper(c1, g1 * .8246, 825, 0);                      // R33 R34 C1 R35 VD19 VD22
        shaper(c2, g2, 1e3, 10e3);                           // R36 C2 R38 VD17 R39 VD24
        i3 += std::max(0.0, g2 * .5 - .6 - v3) / (50e3);     // R37 R40 VD25: the sustain level
        i3 += std::max(0.0, g3 * .8246 - .6 - v3) / (10.8e3);// R41-R43 VD18
        i3 -= std::max(0.0, v3 - .6) / 820e3;                // the transistor's own base current
        releasing = !gateOn && v3 - .6 > busA;
        if (releasing) i3 -= (v3 - .6 - busA) / 22e3;        // VD27 R44 to the ЗАТУХАНИЕ line
        i3 -= drain; drain = 0;                              // what the filter control line takes through VD20
        v3 += i3 * dt / C3;

        // Oscillator to the transistor's collector: series resistors, the analog switch, and 100 ohms to ground.
        double x = osc.tick(t.wave, cycles);
        if (t.wave == Saw) x = smooth.tick(x) * .2481 * 100 / (2481 + 2250 + 100);
        else if (t.wave == Square) x = x * 100 / (10e3 + 2250 + 100);
        else x = x * .0656 * 100 / (3083 + 2250 + 100);
        if (t.wave != Pulse) { dcX += (x - dcX) * dt / (t.wave == Saw ? .048 : .124); x -= dcX; }  // C29, C1; the pulse is DC coupled
        if (subVolts > 0) x += subVolts * osc.sub;

        // KT3102EM with a fixed base current and almost no collector voltage: a current-controlled resistor.
        const double ib = std::max(0.0, v3 - .62 - ve) / 820e3;
        if (ib < 1e-10) { ve -= ve * dt / 1.0; return 0; }
        double ic = lastIc;
        for (int n = 0; n < 3; ++n) {                        // the 100 ohm node sags a little under the current
            const double vce = clip(x - 97 * ic - ve, .4), k = std::exp(-vce / kVt);
            ic = ib * (1 - k * (1 + 1 / kBr)) / (1 / kBf + k / kBr);
        }
        lastIc = ic;
        const double ie = ic + ib, out = ie - ve / 100e3;    // C14-C17 into the summing amplifier
        ve += out * dt / 10e-6;
        return out;
    }
    double envelope() const { return v3; }
    Osc osc; double drain = 0; bool gateOn = false, releasing = false;
    static constexpr double kBf = 500, kBr = 10;             // typical, not on the drawing
private:
    double fs = 96000, c1 = 0, c2 = 0, v3 = 0, ve = 0, lastIc = 0, dcX = 0; Analog smooth;
};

// ---- The shared filter: two KR140UD1208 programmable op-amps with no capacitors, as in the Polivoks -----------------------------
struct Vcf {
    static double cutoff(double amps) { return 20350.0 * std::pow(amps / 15e-6, .7); } // uA776 family: 1 MHz at 15 uA, divided by 49
    void prepare(double rate) { fs = rate; }
    void control(double potVolts, double busB) {             // DA7.2 and VT48, exponential
        const double i = potVolts / 300e3 + busB / 820e3;
        const double e = kIdle * std::exp(std::min(i * 6.8e3 / kVt, 30.0));
        amps = e * 78e-6 / (e + 78e-6);
        fc = std::min(cutoff(amps), .40 * fs);
        w = std::tan(pi * fc / fs) / std::sqrt(kA * kB);
    }
    // r: РЕЗОНАНС 0..1. howl: the mod, 0..1; it takes the damping away, then feeds back through a limiter.
    double tick(double vin, double r, double howl = 0) {
        const double kr = (1 - r) * 47e3 / (47e3 + 10e3 * r * (1 - r)) ;
        const double d = kFixed + kr * kA - howl * (kr * kA + .016 * limit);
        // Trapezoidal; the input pairs limit how fast each stage can move.
        const double g1 = w * n1, g2 = w * n2 * kB;
        const double bpv = (s1 - g1 * kA * (vin + s2)) / (1 + g1 * d + g1 * kA * g2), lpv = s2 + g2 * bpv;
        const double u1 = (kA * (vin + lpv) + d * bpv) / (2 * kVt), u2 = kB * bpv / (2 * kVt);
        n1 = std::abs(u1) < 1e-3 ? 1 : std::tanh(u1) / u1; n2 = std::abs(u2) < 1e-3 ? 1 : std::tanh(u2) / u2;
        if (howl > 0) { const double u = bpv / .45; limit = std::abs(u) < 1e-3 ? 1 : std::tanh(u) / u; }
        s1 = clip(2 * bpv - s1, kRail); s2 = clip(2 * lpv - s2, kRail);
        return clip(lpv, kRail);
    }
    double fc = 0, amps = 0;
    static constexpr double kG = 1 / 1e3 + 3 / 47e3 + 1 / 150e3, kA = (1 / 47e3) / kG, kB = 1.0 / 48.0, kFixed = .62 * (1 / 150e3) / kG; // .62: the op-amps' own lag sharpens the peak, fitted to the museum filter sweep
    static constexpr double kIdle = 1.58e-10;                // trimmer R164: fully open without an envelope is about 10 kHz
private:
    double fs = 96000, w = .1, s1 = 0, s2 = 0, n1 = 1, n2 = 1, limit = 1;
};

// ---- Everything after the voices: fixed filters per timbre -------------------------------------------------------------------------
struct Tone {
    void prepare(double fs) {
        // DA2.1, pianos: 47k x3, 2200 / 3300 / 680 pF
        { const double x1 = 47e3 * 2.2e-9, x2 = 47e3 * 3.3e-9, x3 = 47e3 * .68e-9; piano.set({1, 0, 0, 0}, {1, 3 * x3, 2 * x3 * (x1 + x2), x1 * x2 * x3}, fs); }
        tnet(harpsi, 3.3e-9, 270e-12, fs);                   // DA2.2, harpsichords and clavinet
        tnet(reed, 68e-9, 1e-9, fs);                         // DD1.2, oboe and bassoon
        // DA3-DA5: six resonators that make the body of the strings. R113 is drawn "220k", which would put it out of the
        // rising series (494, 728, 1230, 3400, ..., 7950 Hz); 220 ohms fits, so that is what is used.
        static constexpr double r[6][4] = {{180e3, 1.2e3, 180e3, 22e-9}, {82e3, 1e3, 100e3, 22e-9}, {39e3, 750, 47e3, 22e-9}, {56e3, 470, 47e3, 10e-9}, {20e3, 220, 33e3, 10e-9}, {13e3, 150, 27e3, 10e-9}};
        for (int i = 0; i < 6; ++i) { const double a = r[i][0], b = r[i][1], f = r[i][2], c = r[i][3], par = a * b / (a + b); body[(size_t)i].set({0, par * f * c / a, 0, 0}, {1, 2 * par * c, par * f * c * c, 0}, fs); }
        bodyOut.set({0, 47e-9, 0, 0}, {1, 47e3 * 47e-9, 0, 0}, fs);                       // C66 R187
        piccolo.set({1 / (83.5e3), 0, 0, 0}, {1, 1473 * 22e-9, 0, 0}, fs);                // R140 C49 R148
        flute.set({1 / (83.5e3), 0, 0, 0}, {1, 1473 * 47e-9, 0, 0}, fs);                  // R141 C50 R149
        { const double rl = 27e3 * 47e3 / 74e3, t = 330e3 * 15e-9, a = 330e3 + rl, ta = 6.8e3 * 33e-9; // R142 C51 R150 C53 R156 R157
          clarinet.set({rl / 47e3, rl * t / 47e3, 0, 0}, {a + 6.8e3, t * rl + a * ta + 6.8e3 * t, t * rl * ta, 0}, fs); }
        { const double rp = 16e3 * 47e3 / 63e3, c = 3.3e-9; oboe.set({0, rp * c / 47e3, 0, 0}, {1, (rp + 6.8e3) * c, 0, 0}, fs); } // C48 R143 R145 R151
        { const double rl = 6.8e3 * 47e3 / 53.8e3, rt = 8.2e3 + rl; bassoon.set({rl / 47e3, 0, 0, 0}, {rt + 1.5e3, 1.5e3 * 22e-9 * rt, 0, 0}, fs); } // R144 C52 R152 R155 R158
        coupling = 1 - std::exp(-1 / (47e3 * 10e-6 * fs));
        for (auto* f : {&piano, &harpsi, &reed, &bodyOut, &piccolo, &flute, &clarinet, &oboe, &bassoon}) f->reset();
        for (auto& f : body) f.reset();
        vcf.prepare(fs);
    }
    // v: volts after DA1.1. Returns volts after DA6.2.
    double tick(Path p, double v, double resonance, double howl = 0) {
        double i = 0;
        switch (p) {
            case PianoPath: i = piano.tick(v) / 100e3; break;
            case HarpsiPath: i = clip(harpsi.tick(v), kRail) / 47e3; break;
            case StringPath: { double s = 0; for (auto& b : body) s += b.tick(v); i = bodyOut.tick(clip(s, kRail)); break; }
            case FilterPath: { const double y = vcf.tick(v * .4665, resonance, howl); dc += coupling * (y - dc); i = (y - dc) / 47e3; break; }  // R126 R131 R139, C57 R133
            case PiccoloPath: i = piccolo.tick(v); break;
            case FlutePath: i = flute.tick(v); break;
            case ClarinetPath: i = clarinet.tick(v); break;
            case OboePath: i = oboe.tick(clip(reed.tick(v), kRail)); break;
            case BassoonPath: i = bassoon.tick(clip(reed.tick(v), kRail)); break;
        }
        return clip(i * kGainTrim, kRail);
    }
    // Mod: any other timbre, after its own fixed filter, through the shared one at the same level.
    double through(double y, double resonance, double howl) { const double f = vcf.tick(y * .4665, resonance, howl) / .4665; dc += coupling * (f - dc); return clip(f - dc, kRail); }
    Vcf vcf;
    static constexpr double kGainTrim = 51e3;                // trimmer R154 (100k), set so the clarinet A comes out at the 2 V drawn on the chorus sheet
private:
    // Inverting stage, 100k in, feedback 18k + 18k with a capacitor from the middle to ground, bridged by a second one.
    static void tnet(Analog& f, double cg, double cf, double fs) {
        const double r2 = 36e3, l = 18e3 * 18e3 * cg; f.set({r2 / 100e3, l / 100e3, 0, 0}, {1, r2 * cf, l * cf, 0}, fs);
    }
    Analog piano, harpsi, reed, bodyOut, piccolo, flute, clarinet, oboe, bassoon; std::array<Analog, 6> body; double dc = 0, coupling = 0;
};

// ---- Chorus board. The dry sound always runs through its input filter, chorus or not. -------------------------------------------------
struct Chorus {
    void prepare(double rate) {
        fs = rate; for (auto& f : lp) f.reset();
        for (int k = 0; k < 2; ++k) { sk(lp[(size_t)(2 * k)], 4.7e-9, 100e-12); sk(lp[(size_t)(2 * k + 1)], 3.3e-9, 470e-12); }
        line.fill(0); held = x1 = hf = lf = quiet = mix = 0; w = 0;
    }
    double tick(double x, double knob, bool on, double slow = 1) { // slow: the clock bend mod, times
        // DA9: triangle, +-8 V, one second.
        lfo += 1 / fs; if (lfo >= 1) lfo -= 1;
        const double tri = 8 * (4 * std::abs(lfo - .5) - 1) * knob;
        const double dry = lp[1].tick(lp[0].tick(x));
        // DD31, a 555 whose control pin is pulled about through 18k; trimmed by the drawing's own "20 us with the chorus off".
        const double pin5 = (8 / 3333.0 + tri / 18e3) / (1 / 3333.0 + 1 / 18e3);
        const double period = (15e3 * 1500e-12 * std::log(12 / (12 - pin5)) + 1.4e-6) * slow;
        // DT1: 1024 buckets, two per full clock, and the clock is the 555 halved.
        const double inc = 1 / (2 * period * fs); clock += inc; double y = held;
        if (clock >= 1) {
            clock -= 1; const double ago = clock / inc;
            line[w] = 2.2 * std::tanh((x1 * ago + dry * (1 - ago)) / 2.2); w = (w + 1) & 511; const double nx = line[w];
            y = held * (1 - ago) + nx * ago; held = nx;
        }
        x1 = dry;
        const double wet = lp[3].tick(lp[2].tick(y));
        mix += ((on ? 1.0 : 0.0) - mix) / (.004 * fs);       // VT1
        const double sum = 2 * (dry + .9 * mix * wet);       // DA10.2
        // DA11 (K157HP3): a treble cut that opens with the treble in the signal. Its inner workings are not on the drawing.
        const double in = sum * .29; hf += (in - hf) * (1 - std::exp(-2 * pi * 3000 / fs)); const double e = std::abs(in - hf);
        quiet += (e - quiet) * (e > quiet ? 1 / (.001 * fs) : 1 / (.06 * fs));
        const double fc = 1200 + 21000 * std::min(1.0, quiet / .004); lf += (sum - lf) * (1 - std::exp(-2 * pi * std::min(fc, .45 * fs) / fs));
        const double t = std::clamp((quiet - .002) / .004, 0.0, 1.0);
        return lf + t * (sum - lf);
    }
    double delaySeconds(double knobVolts) const { const double p = (8 / 3333.0 + knobVolts / 18e3) / (1 / 3333.0 + 1 / 18e3); return 1024 * (15e3 * 1500e-12 * std::log(12 / (12 - p)) + 1.4e-6); }
private:
    void sk(Analog& f, double c1, double c2) { f.set({1, 0, 0, 0}, {1, 2 * 27e3 * c2, 27e3 * 27e3 * c1 * c2, 0}, fs); }
    double fs = 96000, lfo = .25, clock = 0, held = 0, x1 = 0, hf = 0, lf = 0, quiet = 0, mix = 0;
    std::array<double, 512> line{}; size_t w = 0; std::array<Analog, 4> lp;
};

// ---- Key assigner and arpeggio, as the owner's manual describes them ---------------------------------------------------------------------
// The added circuit mods. Each fades in and out over 10 ms; with all of them off the stock circuit runs, to the last bit.
enum Mod { FilterAll, Scream, LooseClocks, Crush, SubOctave, ChorusBend, Supply, Drive, kMods };

struct Controls {
    int group = Keys, reg = 0;                              // power-on state: clavinet
    double tune = 0;                                        // semitones, +-2
    double chorus = 0, vibRate = 0, vibDepth = 0, cutoff = .6, resonance = 0, decay = .2, volume = .7, speed = .5; // 0..1
    bool chorusOn = false, start = false, keyMode = false, tremolo = false, backAndForth = false, doubled = false;
    double bend = 0, stick = 0, bendRange = 3.3;            // joystick
    std::array<bool, kMods> mod{}; std::array<double, kMods> amount{.5, .6, .4, .7, .5, .4, .5, .5};
};

class Engine {
public:
    void prepare(double hostRate) {
        os = hostRate < 60000 ? 2 : 1; fs = hostRate * os;
        for (auto& v : voices) { v = {}; v.prepare(fs); } tone.prepare(fs); chorus.prepare(fs); down = {};
        slot.fill(-1); held.clear(); bus = busB = 0; wet.fill(0); knob = c.amount; load = driveDc = 0; loose.fill(1); stepClock = 0; stepIndex = 0; setPitchAll();
    }
    Controls c;

    void noteOn(int n) { if (std::find(held.begin(), held.end(), n) != held.end() && !arpOn()) noteOff(n); noteOffQuiet(n); held.push_back(n); if (arpOn()) arpKeys(n); assign(); }
    void noteOff(int n) { noteOffQuiet(n); assign(); }
    void allOff() { held.clear(); slot.fill(-1); order.clear(); for (auto& v : voices) v.gate(false); }
    // Call after changing c.
    void update() {
        const bool on = arpOn(), mem = !c.keyMode;
        if (on != wasOn || mem != wasMem) { wasOn = on; wasMem = mem; order.clear(); stepClock = 1; stepIndex = -1; if (on) for (int n : held) arpKeys(n); assign(); }
        if (c.reg != lastReg) { lastReg = c.reg; setPitchAll(); }
    }
    bool arpOn() const { return c.keyMode || c.start; }     // in КЛАВ mode the block runs whatever ПУСК says
    static double stepHz(double k) { return 20 / (1 + 13.75 * (1 - k)); }   // R22 240k + R11 3.3M
    static int crushBits(double k) { return 8 - (int)std::lround(7 * k); }
    static double vibratoHz(double k) { const double v = .6 + (kLfoRail - .6) * k; return v / (150e3 * .1e-6) / (4 * kLfoRail * 22 / 47); }

    double process() {
        for (int o = 0; o < os; ++o) down.push(tick());
        return down.get(os);
    }
    std::array<Voice, 4> voices; Tone tone; Chorus chorus;
    std::array<int, 4> slot{-1, -1, -1, -1};                // the note each voice channel holds
    static constexpr double kLfoRail = 10, kOut = .18;
    double lastVolts = 0;                                   // before the volume knob, for measurements

private:
    void noteOffQuiet(int n) { held.erase(std::remove(held.begin(), held.end(), n), held.end()); }
    double pitchOf(int n) const { return n + 12 * (c.reg - 1); }  // keys F..E, MIDI 41-76, sound as written at 16'
    void setPitch(size_t v, int n) { note[v] = n; voices[v].osc.set(divider(pitchOf(n)), !audible(v)); }
    void setPitchAll() { for (size_t v = 0; v < 4; ++v) if (note[v] >= 0) voices[v].osc.set(divider(pitchOf(note[v])), false); else voices[v].osc.set(1000, true); }
    bool audible(size_t v) const { return voices[v].envelope() > .7; }
    // Four voices; with more keys down, the four highest sound.
    std::vector<int> wanted() const { std::vector<int> w = held; if (w.size() > 4) { std::sort(w.begin(), w.end()); std::vector<int> top(w.end() - 4, w.end()); w.clear(); for (int n : held) if (std::find(top.begin(), top.end(), n) != top.end()) w.push_back(n); } return w; }
    void arpKeys(int n) {                                    // ПАМ: four remembered notes, the oldest is replaced
        if (c.keyMode) return;
        order.erase(std::remove(order.begin(), order.end(), n), order.end());
        if (order.size() < 4) order.push_back(n); else { order[(size_t)(replace % 4)] = n; ++replace; }
        if (order.size() < 4) replace = 0;
    }
    void assign() {
        const bool arp = arpOn(); const auto want = arp && !c.keyMode ? order : wanted();
        for (size_t v = 0; v < 4; ++v) if (slot[v] >= 0 && std::find(want.begin(), want.end(), slot[v]) == want.end()) { slot[v] = -1; released[v] = ++stamp; if (!arp) voices[v].gate(false); }
        const bool idle = std::all_of(slot.begin(), slot.end(), [](int s) { return s < 0; });
        for (int n : want) {
            if (std::find(slot.begin(), slot.end(), n) != slot.end()) continue;
            size_t best = 4; for (size_t v = 0; v < 4; ++v) if (slot[v] < 0 && (best == 4 || released[v] < released[best])) best = v;
            if (best == 4) break;
            slot[best] = n; setPitch(best, n);
            if (!arp) { if (voices[best].gateOn) { voices[best].gate(false); retrigger[best] = (int)(.004 * fs); } else voices[best].gate(true); }
        }
        if (arp) { sequence = want; if (want.empty()) for (auto& v : voices) v.gate(false); else if (idle) { stepClock = 1; stepIndex = -1; } }
    }
    void arpTick() {
        if (sequence.empty()) return;
        stepClock += stepHz(c.speed) / fs;
        if (stepClock >= 1) {
            stepClock -= std::floor(stepClock); ++stepIndex; int k = c.doubled && !c.tremolo ? stepIndex / 2 : stepIndex; const int n = (int)sequence.size();
            if (c.backAndForth && n > 1) { k %= 2 * n - 2; if (k >= n) k = 2 * n - 2 - k; } else k %= n;
            for (size_t v = 0; v < 4; ++v) voices[v].gate(slot[v] >= 0 && (c.tremolo || slot[v] == sequence[(size_t)k]));
        } else if (stepClock >= .5) for (auto& v : voices) v.gate(false);
    }
    // How far a mod is in, times its knob.
    double m(Mod i) const { return wet[i] * knob[i]; }
    double tick() {
        const Timbre t = timbre(c.group, c.reg); const bool filtered = t.path == FilterPath;
        for (size_t i = 0; i < kMods; ++i) { const double to = c.mod[i] ? 1 : 0, by = 1 / (.010 * fs); wet[i] = wet[i] < to ? std::min(to, wet[i] + by) : std::max(to, wet[i] - by); knob[i] += (c.amount[i] - knob[i]) / (.004 * fs); }
        if (arpOn()) arpTick();
        else for (size_t v = 0; v < 4; ++v) if (retrigger[v] > 0 && --retrigger[v] == 0) voices[v].gate(slot[v] >= 0);
        // Vibrato: DA1 integrator and trigger. Depth knob through 360k, joystick through 47k over part of its track.
        lfo += vibratoHz(c.vibRate) / fs; if (lfo >= 1) lfo -= 1;
        const double sm = 1 / (.004 * fs); depth += sm * (.115 * c.vibDepth + .12 * c.stick - depth); bend += sm * (c.bend * c.bendRange + c.tune - bend);
        if (--pitchWait <= 0) { pitchWait = 8; ratio = std::pow(2.0, bend / 12); }
        double cycles = kMaster / fs * ratio * (1 + depth * (4 * std::abs(lfo - .5) - 1)), rail = 1;
        clock += 1 / fs;
        if (wet[Supply] > 0) {                               // every sounding voice pulls the supply down; 100 Hz ripple grows with the load
            double use = 0; for (auto& v : voices) use += std::clamp(v.envelope() / 9, 0.0, 1.0) / 4;
            load += (use - load) / ((use > load ? .09 : .35) * fs);
            const double k = m(Supply), hum = std::abs(std::sin(pi * 100 * clock)) - .64, sag = k * (load * (1 + .22 * hum));
            rail = 1 - .55 * sag; cycles *= 1 - .13 * sag;
        }
        if (wet[LooseClocks] > 0) { if (--looseWait <= 0) { looseWait = 16; for (size_t v = 0; v < 4; ++v) {
            static constexpr double off[4] = {-.55, .35, .8, -.9}, hz[4] = {.23, .31, .17, .37};
            const double w = 2 * pi * hz[v] * clock; loose[v] = std::pow(2.0, m(LooseClocks) * 45 * (off[v] + .35 * std::sin(w) + .2 * std::sin(2.7 * w + (double)v)) / 1200); } } }
        else loose.fill(1);
        const double subV = .025 * m(SubOctave); const int bits = c.mod[Crush] ? crushBits(c.amount[Crush]) : 0;

        // ЗАТУХАНИЕ line: the pot, plus whatever the other voices push into it through their 22k resistors.
        const double k = c.decay, rTop = (filtered ? 200 : 9.09e3) + 10e3 * (1 - k), rBot = 10e3 * k + 1;
        double g = 1 / rTop + 1 / rBot, i = (filtered ? 0.0 : 12.0) / rTop;
        for (auto& v : voices) { const double e = v.gateOn ? 10.8 : v.envelope() - .6; if (e > bus) { g += 1 / 22e3; i += e / 22e3; } }
        bus = i / g;

        double sumI = 0, hi = 0; Voice* lead = nullptr;
        for (size_t n = 0; n < 4; ++n) { auto& v = voices[n]; v.osc.bits = bits; sumI += v.tick(t, cycles * loose[n], bus, subV, rail); if (v.envelope() > hi) { hi = v.envelope(); lead = &v; } }
        // The highest envelope sets the filter, through VD20 and C13.
        if (hi - .6 > busB) { const double q = (hi - .6 - busB) * .02; busB += q; if (lead) lead->drain += q * .22e-6 * fs; }
        busB -= busB / (820e3 * .22e-6) / fs;
        if (--vcfWait <= 0) { vcfWait = 4; pot += (12.0 * c.cutoff - pot) * std::min(1.0, 4 / (.0035 * fs)); const double a = knob[FilterAll]; tone.vcf.control(pot, filtered ? busB : busB * (a < .5 ? 2 * a : 4 * a - 1)); }
        reso += sm * (c.resonance - reso);

        const double v = clip(sumI * 6.8e3 * 2, kRail);      // DA10, DA1.1
        // The howl's feedback is fed from the envelope line, so the filter falls quiet between notes.
        const double howl = m(Scream) * std::clamp(busB / 3, 0.0, 1.0);
        double y = tone.tick(t.path, v, reso, howl);
        if (wet[FilterAll] > 0 && !filtered) y += wet[FilterAll] * (tone.through(y, reso, howl) - y);
        chorusKnob += sm * (c.chorus - chorusKnob); y = chorus.tick(y, chorusKnob, c.chorusOn || c.mod[ChorusBend], wet[ChorusBend] > 0 ? std::exp2(4 * m(ChorusBend)) : 1);
        if (wet[Supply] > 0) { const double lim = 5 * rail * rail; y += wet[Supply] * (lim * std::tanh(y / lim) - y); }
        if (wet[Drive] > 0) { const double f = .8 * std::tanh(1.2 * std::exp2(4 * knob[Drive]) * y / .8 + .2); driveDc += (f - driveDc) * 2 * pi * 8 / fs; y += wet[Drive] * (f - driveDc - y); }
        lastVolts = y; level += sm * (c.volume - level);
        return y * level * kOut;
    }
    struct Halfband {                                       // 47-tap half-band for the 2x rate
        std::array<double, 64> z{}; int w = 0;
        void push(double x) { z[(size_t)(w++ & 63)] = x; }
        double get(int over) const {
            if (over == 1) return z[(size_t)((w - 1) & 63)];
            static const auto h = [] { std::array<double, 12> a{}; double s = 0;
                for (int i = 0; i < 12; ++i) { const int n = 2 * i + 1; a[(size_t)i] = std::sin(pi * n / 2) / (pi * n) * (.42 + .5 * std::cos(pi * n / 24) + .08 * std::cos(2 * pi * n / 24)); s += 2 * a[(size_t)i]; }
                for (auto& x : a) x *= .5 / s;
                return a; }();
            const int m = w - 24; double y = .5 * z[(size_t)(m & 63)];
            for (int i = 0; i < 12; ++i) { const int n = 2 * i + 1; y += h[(size_t)i] * (z[(size_t)((m - n) & 63)] + z[(size_t)((m + n) & 63)]); }
            return y;
        }
    } down;
    int os = 2; double fs = 96000, bus = 0, busB = 0, lfo = .25, depth = 0, bend = 0, ratio = 1, pot = 7, reso = 0, chorusKnob = 0, level = 0, clock = 0, load = 0, driveDc = 0;
    std::array<double, kMods> wet{}, knob{}; std::array<double, 4> loose{1, 1, 1, 1}; int looseWait = 0;
    int pitchWait = 0, vcfWait = 0, lastReg = 0; bool wasOn = false, wasMem = true;
    std::vector<int> held, order, sequence; std::array<int, 4> note{-1, -1, -1, -1}, retrigger{}; std::array<long, 4> released{0, 1, 2, 3}; long stamp = 4;
    int replace = 0, stepIndex = -1; double stepClock = 1;
};

} // namespace ms
