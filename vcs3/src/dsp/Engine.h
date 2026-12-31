#pragma once
#include "Parts.h"
#include "Patch.h"

namespace vcs {

// ---- The pin matrix ----
// Every pin is a resistor between a row (the slider of a level pot) and a column (the input of a module). Nothing is buffered,
// so pins load the rows, and rows and columns joined by several pins leak into each other. This solves the whole network.
class Matrix {
public:
    struct End { double volts = 0, ohms = 10e3; };                       // for columns: open voltage and input resistance
    static double pinOhms(uint8_t kind, int row, int col, double spread) {
        uint32_t h = (uint32_t) (row * 16 + col + 1) * 2654435761u; h ^= h >> 15; h *= 2246822519u; h ^= h >> 13;
        const double u = (double) h / 2147483648.0 - 1, tol = kind == Red ? 0.01 : 0.05;
        return (kind == Green ? 68e3 : 2700.0) * (1 + u * tol * spread);
    }
    // rowOhms: source resistance of each row. The voltages come later, in solve().
    void set(const Patch& p, const std::array<double, 16>& rowOhms, const std::array<double, 16>& colOhms) {
        n = 0; const double spread = p.k[PinSpread] / 5;
        double g[16][16] {}, rowSum[16];
        for (int r = 0; r < 16; ++r) { rowSum[r] = 1 / rowOhms[(size_t) r]; for (int c = 0; c < 16; ++c) if (auto k = p.pin[(size_t) r][(size_t) c]) { g[r][c] = 1 / pinOhms(k, r, c, spread); rowSum[r] += g[r][c]; } }
        for (int c = 0; c < 16; ++c) for (int r = 0; r < 16; ++r) if (g[r][c] > 0) { col[n++] = c; break; }
        double a[16][48] {};
        for (int i = 0; i < n; ++i) {
            const int c = col[i]; double self = 1 / colOhms[(size_t) c];
            a[i][n + 16 + c] = self;
            for (int r = 0; r < 16; ++r) if (g[r][c] > 0) {
                self += g[r][c]; const double share = g[r][c] / rowSum[r]; a[i][n + r] = share / rowOhms[(size_t) r];
                for (int j = 0; j < n; ++j) a[i][j] -= share * g[r][col[j]];
            }
            a[i][i] += self;
        }
        for (int i = 0; i < n; ++i) {                                     // symmetric and diagonally dominant: no pivoting needed
            const double d = 1 / a[i][i]; for (int k = i; k < n + 32; ++k) a[i][k] *= d;
            for (int j = 0; j < n; ++j) if (j != i && a[j][i] != 0) { const double f = a[j][i]; for (int k = i; k < n + 32; ++k) a[j][k] -= f * a[i][k]; }
        }
        for (int i = 0; i < n; ++i) for (int k = 0; k < 32; ++k) w[i][k] = a[i][n + k];
    }
    void solve(const std::array<double, 16>& rows, const std::array<double, 16>& open, std::array<double, 16>& out) const {
        out = open; for (int i = 0; i < n; ++i) { double s = 0; for (size_t k = 0; k < 16; ++k) s += w[i][k] * rows[k] + w[i][16 + k] * open[k]; out[(size_t) col[i]] = s; }
    }
    double weight(int row, int column) const { for (int i = 0; i < n; ++i) if (col[i] == column) return w[i][row]; return 0; }
private:
    int n = 0, col[16] {}; double w[16][32] {};
};

// Control inputs that end in a converter: series resistor, then about 1k to ground at the base.
struct Control { double series, base; double ohms() const { return series + base; } double gain() const { return base / (series + base); } double at(double column, double open) const { return open + (column - open) * gain(); } };
inline constexpr Control kOscCv { 12e3, 871 }, kOsc3Cv { 10e3, 966 }, kFilterCv { 10e3, 968 }, kDecayCv { 10e3, 963 };
inline constexpr double kOscRef = 117e-6, kOscTail = 6.9e-3, kOctave = kVt * 0.69314718056;

inline Ramp core1() { Ramp r; r.low = 1.0; r.high = 7.08; r.cap = 15e-9; r.fall = 3.75e6; return r; }
inline Ramp core2() { Ramp r; r.low = 2.12; r.high = 7.74; r.cap = 47e-9; r.fall = 1.22e6; return r; }
inline Ramp core3() { Ramp r = core2(); r.cap = 1e-6; r.fall = 5.7e4; return r; }

// ---- The filter: diode ladder, differential amplifier, FET in the feedback path (CCT 5) ----
class Ladder {
public:
    static constexpr double ref = 362e-6, tail = 5.7e-3, kGamma = 1.752 * kVt;
    void reset() { v.fill(0); slow = 1.83; out = -0.4; before = {}; }
    // current: tail current of the input pair. x: signal at the lower base, AC part. response: voltage on the slider of VR2 (0 to -9).
    double step(double current, double x, double response, double dt) {
        const double s = 0.5 * dt * current / (2 * 100e-9);
        const double over = std::max(0.0, 0.5 * response + 3.0 + 0.0258 * (out + 0.4));     // gate, with half a grain of drain feedback through R100
        // node of the upper base: R87, R88, and the FET in series with C37
        const double across = base - slow, on = 0.7e-3 * std::max(0.0, over - 0.5 * std::max(0.0, across)) + 1e-9;
        const double sum = 1 / (1 / 100e3 + 1 / 22e3 + on), fromOut = sum / 22e3, rest = (12 / 100e3 + slow * on) * sum;
        static const Curve amp(tab::ladderAmp, tab::ladderAmpX0, tab::ladderAmpDX);
        auto w = v;
        for (int it = 0; it < 8; ++it) {
            const double o = amp.at(w[3]), u = 1.8305 + x - (rest + fromOut * o);
            const double t0 = quickTanh(u / (2 * kVt)), t1 = quickTanh((w[1] - w[0]) / (2 * kGamma)), t2 = quickTanh((w[2] - w[1]) / (2 * kGamma)), t3 = quickTanh((w[3] - w[2]) / (2 * kGamma)), t4 = quickTanh(-w[3] / (6 * kGamma));
            const double f0 = t1 - t0, f1 = t2 - t1, f2 = t3 - t2, f3 = t4 - t3;
            const double b0 = -(w[0] - v[0] - s * (f0 + before[0])), b1 = -(w[1] - v[1] - s * (f1 + before[1])), b2 = -(w[2] - v[2] - s * (f2 + before[2])), b3 = -(w[3] - v[3] - s * (f3 + before[3]));
            const double k = s / (2 * kGamma), d1 = k * (1 - t1 * t1), d2 = k * (1 - t2 * t2), d3 = k * (1 - t3 * t3), d4 = k / 3 * (1 - t4 * t4);
            const double d0 = s / (2 * kVt) * (1 - t0 * t0) * -fromOut * amp.slope(w[3]);        // how the last stage moves the first
            const double a3 = 1 / (1 + d3 + d4), c3 = b3 * a3, e3 = d3 * a3;                     // w3 = c3 + e3 w2, and so on downwards
            const double a2 = 1 / (1 + d2 + d3 - d3 * e3), c2 = (b2 + d3 * c3) * a2, e2 = d2 * a2;
            const double a1 = 1 / (1 + d1 + d2 - d2 * e2), c1 = (b1 + d2 * c2) * a1, e1 = d1 * a1;
            const double m = e3 * e2 * e1, q = c3 + e3 * (c2 + e2 * c1);                         // w3 as a function of w0
            const double x0 = (b0 + d1 * c1 - d0 * q) / (1 + d1 - d1 * e1 + d0 * m);
            const double x1 = c1 + e1 * x0, x2 = c2 + e2 * x1, x3 = c3 + e3 * x2;
            const double big = std::max({ std::abs(x0), std::abs(x1), std::abs(x2), std::abs(x3) }), lim = big > 0.15 ? 0.15 / big : 1;
            w[0] += lim * x0; w[1] += lim * x1; w[2] += lim * x2; w[3] += lim * x3;
            if (big < 1e-7) break;
        }
        out = amp.at(w[3]); base = rest + fromOut * out;
        const double u = 1.8305 + x - base;
        const double t0 = quickTanh(u / (2 * kVt)), t1 = quickTanh((w[1] - w[0]) / (2 * kGamma)), t2 = quickTanh((w[2] - w[1]) / (2 * kGamma)), t3 = quickTanh((w[3] - w[2]) / (2 * kGamma)), t4 = quickTanh(-w[3] / (6 * kGamma));
        before = { t1 - t0, t2 - t1, t3 - t2, t4 - t3 }; v = w; slow += dt * (base - slow) * on / 100e-6;
        return out;
    }
private:
    std::array<double, 4> v {}, before {}; double slow = 1.83, base = 1.83, out = -0.4;
};

// ---- The trapezoid (CCT 4) ----
struct Trapezoid {
    double ramp = 11.6 + 0.6, gate = 0; bool high = false;               // Q43's collector (beyond 11.6 the summing node moves instead), C48, Q47
    void reset() { ramp = 12.2; gate = 0; high = false; }
    double level() const { return std::min(ramp, 11.56); }
    double out() const { return -2.446 + 0.7825 * level(); }
    void step(double dt, double contact, double attackOhms, double onOhms, double offOhms, double decayCurrent) {
        if (high) ramp -= dt / 1e-6 * (11.3 / (2200 + attackOhms)); else ramp += dt / 1e-6 * decayCurrent;
        ramp = std::clamp(ramp, -0.58, 12.2);
        // C48 with R143 to ground, the ON and OFF pots towards the trapezoid output through their diodes, and the attack contact to +12
        const double t = out(); double g = 1 / 1e6, i = 0;
        if (t - 0.2 > gate) { const double y = 1 / (1e3 + offOhms); g += y; i += y * (t - 0.2); } else if (t + 0.2 < gate) { const double y = 1 / (1e3 + onOhms); g += y; i += y * (t + 0.2); }
        if (contact - 0.6 > gate) { g += 1e-3; i += 1e-3 * (contact - 0.6); }
        gate = i / g + (gate - i / g) * std::exp(-dt * g / 6.4e-6);
        if (gate > 4.75) high = true; else if (gate < 1.35) high = false;
    }
};

// ---- One output channel: tone control, FET, power amplifier (CCT 2) ----
struct Output {
    Tone tone; HighPass in, coupling; LowPass smooth; double slew = 0, last = 0;
    void prepare(double dt) { in.set(16e-6 * 2000, dt); coupling.set(100e-6 * 1300, dt); smooth.set(0.012, dt); tone.reset(); slew = 0; in.s = coupling.s = smooth.s = 0; }
    double step(double x, double level, double column, double dt) {
        const double s = tone(in(x)), v = 0.1653 * s;
        const double current = std::max(0.0, 12 * smooth(level) / 57.2e3 + column / 10e3), over = std::min(3.0, 0.343 * 45.4e3 * current);
        last = std::clamp(1e5 * fet(0.35e-3, over, v) + 0.02 * v, -9.7, 8.7);
        const double most = 0.6e6 * dt; slew += std::clamp(last - slew, -most, most);
        return coupling(slew);
    }
};

class Engine {
public:
    Patch patch;
    // Things the panel shows, written once per block.
    double meterDc = 0, meterAc = 0; bool lamp = false;
    bool attackButton = false; double wheel = 0, bend = 0;

    // Runs for a moment unheard, so that the coupling capacitors have charged before the first sound.
    void prepare(double hostRate) { host = hostRate; quality = -1; retune(); float a[64], b[64]; for (int i = 0; i < (int) (0.3 * host / 64); ++i) process(nullptr, nullptr, a, b, 64); }
    // Not in the circuit: untouched up to 0.9 of full scale, then bends towards 1.3. Turn VOLUME down to hear the output amplifiers clip by themselves.
    static double guard(double x) { const double a = std::abs(x); return a <= 0.9 ? x : std::copysign(0.9 + 0.4 * std::tanh((a - 0.9) / 0.4), x); }
    int latency() const { return resampler.latency(); }
    int factor() const { return over; }
    double row(int r) const { return emf[(size_t) r]; }                      // for the tests: voltage behind a row, voltage on a column
    double column(int c) const { return col[(size_t) c]; }
    const Trapezoid& trapezoid() const { return env; }

    void noteOn(int note, double velocity) { release(note); held.push_back(note); sounding = note; touch = velocity; }
    void noteOff(int note) { release(note); if (!held.empty()) sounding = held.back(); }
    void allOff() { held.clear(); attackButton = false; }
    int heldNotes() const { return (int) held.size(); }

    void process(const float* left, const float* right, float* outL, float* outR, int samples) {
        if ((patch.k[Quality] > 0.5 ? 1 : 0) != quality) retune();
        double dcSum = 0, acSum = 0;
        for (int i = 0; i < samples; ++i) {
            resampler.feed(left ? left[i] : 0); resampler2.feed(right ? right[i] : 0);
            for (int p = 0; p < over; ++p) { if (--untilControl <= 0) control(); tick(p); dcSum += col[cMeter]; acSum += std::abs(meterFast(col[cMeter])); }
            const double g = volume; outL[i] = (float) guard(g * resampler.take(0)); outR[i] = (float) guard(g * resampler.take(1));
        }
        if (samples > 0) { const double k = std::min(1.0, samples / host / 0.15), n = (double) samples * over; meterDc += k * (dcSum / n - meterDc); meterAc += k * (acSum / n - meterAc); }
        lamp = env.high;
    }

    // How many octaves the module on a column moves for one octave on the keyboard, with this patch.
    static double tracking(const Patch& p, int column) {
        Matrix m; std::array<double, 16> r {}, e {}; sources(p.k, r, e); m.set(p, r, columnOhms()); double volts = 0;
        for (int i = 0; i < 2; ++i) if (p.cable[pKeyPitch][(size_t) i]) volts += m.weight(rIn1 + i, column) * e[(size_t) (rIn1 + i)];
        const Control& c = column == cO3 ? kOsc3Cv : column == cFFreq ? kFilterCv : kOscCv; return volts * (0.9 + 0.02 * p.k[KeyTune]) * c.gain() / kOctave;
    }
    // Finds the input level that makes the keyboard play in tune with whatever its pin feeds. False when it cannot.
    static bool tuneKeys(Patch& p) {
        int row = -1, column = -1;
        for (int i = 0; i < 2 && row < 0; ++i) if (p.cable[pKeyPitch][(size_t) i]) for (int c : { cO1, cO2, cO3, cFFreq }) if (p.pin[(size_t) (rIn1 + i)][(size_t) c]) { row = rIn1 + i; column = c; break; }
        if (row < 0) return false;
        const size_t knob = row == rIn2 ? In2 : In1; const double old = p.k[knob]; double lo = 0, hi = 10; p.k[knob] = 10;
        if (tracking(p, column) < 1) { p.k[knob] = old; return false; }
        for (int i = 0; i < 50; ++i) { p.k[knob] = 0.5 * (lo + hi); (tracking(p, column) < 1 ? lo : hi) = p.k[knob]; } return true;
    }
    // Pitch of oscillator 1, 2 or 3 with the keyboard on middle C and nothing else moving. Pins pull a little on the frequency dial, so this needs the matrix.
    static double restPitch(const Patch& p, int which) {
        Matrix m; std::array<double, 16> r {}, e {}, open {}, c {}; sources(p.k, r, e); m.set(p, r, columnOhms()); openVolts(p.k, open); e.fill(0); m.solve(e, open, c);
        const Ramp core = which == 0 ? core1() : which == 1 ? core2() : core3(); const auto i = (size_t) (cO1 + which); return 1 / core.period(antilog(kOscRef, (which == 2 ? kOsc3Cv : kOscCv).at(c[i], open[i]), kOscTail));
    }
    // Turns the dial until the oscillator rests on this pitch.
    static void tuneDial(Patch& p, int which, double hz) { static constexpr Knob dial[] { O1Freq, O2Freq, O3Freq }; double lo = 0, hi = 10; auto& k = p.k[(size_t) dial[which]]; for (int i = 0; i < 45; ++i) { k = 0.5 * (lo + hi); (restPitch(p, which) < hz ? lo : hi) = k; } }
    // The TUNE button: keyboard to one octave per octave, oscillators 1 and 2 to the nearest semitone.
    static bool tune(Patch& p) {
        const bool keys = tuneKeys(p); for (int pass = 0; pass < 2; ++pass) for (int i = 0; i < 2; ++i) { const double n = std::round(12 * std::log2(restPitch(p, i) / 261.626)); if (n > -48 && n < 54) tuneDial(p, i, 261.626 * std::exp2(n / 12)); } return keys;
    }
    static void openVolts(const std::array<double, kKnobs>& s, std::array<double, 16>& v) {
        static const double six1 = open(core1(), 261.626), six2 = open(core2(), 261.626), eight3 = open(core3(), 63.0); v.fill(0);
        v[cO1] = six1 - (s[O1Freq] - 6) * 1.5 * kOctave; v[cO2] = six2 - (s[O2Freq] - 6) * 1.5 * kOctave; v[cO3] = eight3 - (s[O3Freq] - 8) * 1.5 * kOctave;
        v[cFFreq] = -kVt * std::log(kMiddle / Ladder::ref) - (s[FFreq] - 5) * 1.1 * kOctave; v[cDecay] = 0.213 - (10 - s[Decay]) * 2.1 * kDecayCv.base / 57e3; v[cMix] = -0.64;
    }
    static std::array<double, 16> columnOhms() { return { 470, 10e3, 10e3, 10.22e3, 10e3, 10e3, 15e3, 10.4e3, kOscCv.ohms(), kOscCv.ohms(), kOsc3Cv.ohms(), kDecayCv.ohms(), 10e3, kFilterCv.ohms(), 10e3, 10e3 }; }
    // Level pots, 5k log, between each module and its row: source resistance and gain.
    static void sources(const std::array<double, kKnobs>& k, std::array<double, 16>& ohms, std::array<double, 16>& gain) {
        static constexpr struct { int row, knob; double from; } s[] { { rSine, O1Sine, 220 }, { rRamp1, O1Ramp, 20 }, { rSquare2, O2Square, 20 }, { rRamp2, O2Ramp, 20 }, { rSquare3, O3Square, 20 }, { rRamp3, O3Ramp, 20 },
            { rNoise, NoiseLevel, 1350 }, { rIn1, In1, 220 }, { rIn2, In2, 220 }, { rFilter, FLevel, 20 }, { rTrap, TrapLevel, 20 }, { rEnv, SignalLevel, 220 }, { rRing, RingLevel, 1200 }, { rReverb, RevLevel, 220 }, { rStickX, RangeX, 50 }, { rStickY, RangeY, 50 } };
        for (auto& x : s) {
            const double a = logTaper(k[(size_t) x.knob]), pot = 5000; const auto r = (size_t) x.row;
            gain[r] = (x.row == rNoise || x.row == rRing) ? a : a * pot / (x.from + pot);           // those two are already worked out with the pot connected
            ohms[r] = a * pot * (x.from + (1 - a) * pot) / (x.from + pot) + 5;
        }
    }

private:
    void release(int note) { held.erase(std::remove(held.begin(), held.end(), note), held.end()); }
    void retune() {
        quality = patch.k[Quality] > 0.5; over = (quality ? 8 : 4) / (host > 170e3 ? 4 : host > 85e3 ? 2 : 1); if (over < 1) over = 1; rate = host * over; dt = 1 / rate;
        resampler.prepare(over); resampler2.prepare(over); held.reserve(128);
        osc[0] = core1(); osc[1] = core2(); osc[2] = core3(); for (auto& o : osc) o.reset(); osc[1].v += 1.3; osc[2].v += 2.1;
        ladder.reset(); env.reset(); springs.prepare(host); for (auto& o : outputs) o.prepare(dt);
        inFilter.set(0.39, dt); outFilter.set(0.08, dt); ringA.set(2.5e-6 * 7300, dt); ringB.set(2.5e-6 * 8700, dt); ringOut.set(16e-6 * 6200, dt); envOut.set(16e-6 * 5220, dt);
        revIn.set(2.5e-6 * 15e3, dt); revOut.set(16e-6 * 5220, dt); noiseTop.set(1 / (2 * kPi * 38e3), dt); meterFast.set(0.04, dt); noiseTone.reset();
        smooth = patch.k; first = true; untilControl = 0; emf.fill(0); col.fill(0); sine = 0; springIn = springNow = springNext = 0;
    }
    static double open(const Ramp& r, double hz) { return -kVt * std::log(r.currentFor(hz) / kOscRef); }

    // Knobs, matrix and everything else that need not run at the full rate.
    void control() {
        untilControl = 16; const double k = first ? 1 : 1 - std::exp(-16 * dt / 0.012); bool moved = first; first = false;
        for (size_t i = 0; i < kKnobs; ++i) { const double d = patch.k[i] - smooth[i]; if (d != 0) { smooth[i] += std::abs(d) < 1e-6 ? d : k * d; moved = true; } }
        const auto& s = smooth;
        if (moved || patch.pin != seen) {
            seen = patch.pin; sources(s, rowOhms, rowGain); matrix.set(patch, rowOhms, columnOhms());
            for (int i = 0; i < 2; ++i) outputs[i].tone.set(s[(size_t) (Tone1 + i)], false, 16.2e3, dt);
            noiseTone.set(s[NoiseColour], true, 5e3, dt);
            attackOhms = 1e6 * logTaper(s[Attack]); onOhms = 1e6 * logTaper(s[On]); offOhms = 1e6 * logTaper(s[Off]);
            shape[0] = -9 + 2.1 * s[O1Shape]; shape[1] = -9 + 2.1 * s[O2Shape]; shape[2] = -9 + 2.1 * s[O3Shape];
            const double mix = 12 - 2.1 * s[RevMix]; mixCurrent = (mix + 0.64) / 82e3 + 12.64 / 150e3 - 8.36 / 83.6e3;
            response = -0.9 * s[FResponse];
            for (int i = 0; i < 2; ++i) { level[i] = logTaper(s[(size_t) (Level1 + i)]); const double p = std::clamp(s[(size_t) (Pan1 + i)] / 10, 0.0, 1.0); auto side = [](double x) { const double z = 1 / (1 / (1000 * x + 1e-3) + 1 / 2300.0); return 0.5 * z / (1000 + z); }; pan[i][0] = side(1 - p); pan[i][1] = side(p); }
            volume = std::pow(s[Volume] / 7, 2);
        }
        // Slow wander of the four converters, of the size a warm room gives
        for (int i = 0; i < 4; ++i) { wander[i] += -wander[i] * 16 * dt / 9 + std::sqrt(2 * 16 * dt / 9) * dice(); wobble[i] = wander[i] * s[Drift] * 0.022e-3; }
        openVolts(s, colOpen);
        // DK keyboard: the pitch voltage is held after the key is let go; so is the dynamic voltage
        keyVolts += (((sounding - 60) / 12.0) * (0.9 + 0.02 * s[KeyTune]) - keyVolts) * (1 - std::exp(-16 * dt / 0.0004));
        const double wanted = -1.5 + 3 * std::sqrt(std::clamp(touch, 0.0, 1.0)); touchVolts += (wanted - touchVolts) * (1 - std::exp(-16 * dt / 0.001));
        keyStep = 261.626 * std::exp2(keyVolts + (s[KeyFreq] - 5) * 0.4) * dt;
        keyGain = 1.2 * logTaper(s[KeyLevel]) * std::pow(10.0, (touchVolts - 1.5) / 3 * s[KeyRange] * 3 / 20);
        emf[rStickX] = 1.5 * std::clamp(s[StickX] + bend, -1.0, 1.0) * rowGain[rStickX]; emf[rStickY] = 1.5 * std::clamp(s[StickY] + wheel, -1.0, 1.0) * rowGain[rStickY];
    }

    void tick(int phase) {
        matrix.solve(emf, colOpen, col);
        static const Curve foldOut(tab::foldOut, tab::foldOutX0, tab::foldOutDX), squareOut(tab::squareOut, tab::squareOutX0, tab::squareOutDX), foldSine(tab::foldSine, tab::foldSineX0, tab::foldSineDX), rampOut(tab::rampOut, tab::rampOutX0, tab::rampOutDX), sineFb(tab::sineFb, tab::sineFbX0, tab::sineFbDX);

        // Oscillator 1 (CCT 8): ramp, folded to a triangle, bent to a sine by the diodes around Q70 to Q72
        double tri = 0, ramp = 0;
        osc[0].step(antilog(kOscRef, kOscCv.at(col[cO1], colOpen[cO1]) + wobble[0], kOscTail), dt, [&](double a, double b, double part) { tri += part * foldSine.average(a, b); ramp += part * rampOut.average(a, b); });
        const double push = (tri / 15e3 + shape[0] / 68e3 - 9 / 47e3) * 1e6, c62 = 1e-9 / dt * 1e6; double s = sine;                 // microamps
        for (int it = 0; it < 4; ++it) { const double e = c62 * (s - sine) + push + sineFb.at(s), d = e / (c62 + sineFb.slope(s)); s = std::clamp(s - d, -2.38, 2.28); if (std::abs(d) < 1e-6) break; }
        sine = s; emf[rSine] = sine * rowGain[rSine]; emf[rRamp1] = ramp * rowGain[rRamp1];

        // Oscillators 2 and 3 (CCT 9, 10): ramp, level shifter, fold and square
        for (int i = 1; i < 3; ++i) {
            const Control& cv = i == 1 ? kOscCv : kOsc3Cv; const auto c = (size_t) (cO1 + i); double fold = 0, square = 0; const double shift = 10.858 - 0.4985 * shape[i];
            osc[i].step(antilog(kOscRef, cv.at(col[c], colOpen[c]) + wobble[i], kOscTail), dt, [&](double a, double b, double part) { const double x = shift - 1.4953 * a, y = shift - 1.4953 * b; fold += part * foldOut.average(x, y); square += part * squareOut.average(x, y); });
            emf[(size_t) (rSquare2 + 2 * (i - 1))] = square * rowGain[(size_t) (rSquare2 + 2 * (i - 1))]; emf[(size_t) (rRamp2 + 2 * (i - 1))] = fold * rowGain[(size_t) (rRamp2 + 2 * (i - 1))];
        }

        // Noise (CCT 11)
        emf[rNoise] = noiseTone(noiseTop(noiseSize() * dice())) * rowGain[rNoise];

        // Input amplifiers (CCT 7), which invert, with the DK keyboard on their second socket
        keyPhase += keyStep; keyPhase -= std::floor(keyPhase); double saw = 1 - 2 * keyPhase;
        if (keyPhase < keyStep) { const double t = keyPhase / keyStep; saw -= 1 + t * t - 2 * t; } else if (keyPhase > 1 - keyStep) { const double t = (keyPhase - 1) / keyStep; saw += t * t + 2 * t + 1; }
        const double plug[kPlugs] { resampler.read(phase), resampler2.read(phase), keyVolts, touchVolts, saw * keyGain, held.empty() ? 0.0 : 12.0, outputs[0].slew * 0.4, outputs[1].slew * 0.4 };
        static constexpr double inputGain[kPlugs] { 2.128, 2.128, 1, 1, 1, 0.25, 2.128, 2.128 };       // the keyboard comes in through 100k, the jacks through 47k
        double contact = attackButton ? 12.6 : -99;
        for (size_t s = 0; s < 2; ++s) { double sum = 0; for (size_t p = 0; p < kPlugs; ++p) if (patch.cable[p][s]) sum -= inputGain[p] * plug[p]; emf[rIn1 + s] = std::clamp(sum, -6.0, 11.8) * rowGain[rIn1 + s]; }
        for (size_t p = 0; p < kPlugs; ++p) if (patch.cable[p][sAttack]) contact = std::max(contact, plug[p]);

        // Filter (CCT 5)
        const double y = ladder.step(antilog(Ladder::ref, kFilterCv.at(col[cFFreq], colOpen[cFFreq]) + wobble[3], Ladder::tail), inFilter(col[cFilter] * 0.2115) + 4e-6 * dice(), response, dt);
        emf[rFilter] = outFilter(y) * rowGain[rFilter];

        // Trapezoid and envelope shaper (CCT 4)
        const double bias = kDecayCv.at(col[cDecay], colOpen[cDecay]), e = std::exp(std::clamp(bias / kVt, -30.0, 30.0));
        env.step(dt, contact, attackOhms, onOhms, offOhms, 3.1e-3 / (1 + e)); emf[rTrap] = env.out() * rowGain[rTrap];
        const double shut = std::max(-0.2, 0.2388 * env.level()), over48 = std::max(0.0, 2.7607 - shut), in = col[cEnv], small = 0.0194 * in;
        const double open48 = over48 > 1e-9 ? 1 - 0.5 * small / std::max(over48, std::abs(small)) : 0;                                     // the FET bends a little when nearly shut
        emf[rEnv] = envOut(std::clamp(in * (0.88 * over48 * open48 / (1 + 0.061 * over48) + 0.0015), -8.0, 8.0)) * rowGain[rEnv];

        // Ring modulator (CCT 6)
        const double a = ringA(col[cRingA]), b = 0.28278 * ringB(col[cRingB]); double z = ringLast;
        for (int it = 0; it < 6; ++it) { const double t = std::tanh((b - 0.13998 * z) / (2 * kVt)), d = (z - t) / (1 + 0.13998 / (2 * kVt) * (1 - t * t)); z -= d; if (std::abs(d) < 1e-7) break; } ringLast = z;
        const double product = -5.593 * std::tanh(0.064117 * a / (2 * kVt)) * z; emf[rRing] = ringOut(std::clamp(product * (1 - 0.0064 * product), -5.6, 5.6) + 0.0035 * a + 0.004 * col[cRingB]) * rowGain[rRing];

        // Reverberation (CCT 3): the springs run at the host rate, their signal is drawn in between
        const double drive = std::clamp(-6.667 * revIn(col[cReverb]), -7.8, 8.6); springIn += drive;
        if (phase == over - 1) { springNow = springNext; springNext = springs(springIn / over); springIn = 0; }
        const double wet = springNow + (springNext - springNow) * (phase == over - 1 ? 0 : (phase + 1) / (double) over);
        const double mixGate = std::clamp(-0.64 - 27e3 * (mixCurrent + (col[cMix] + 0.64) / 10e3), -6.7, 0.0), over10 = std::max(0.0, 3 + mixGate);
        emf[rReverb] = revOut(std::clamp((-0.393 + 0.1 * over10 / (1 + 0.055 * over10)) * drive + (1.46 + 6.1 * over10 / (1 + 0.06 * over10)) * kSpringSize * wet, -10.0, 8.5)) * rowGain[rReverb];

        const double o1 = outputs[0].step(col[cOut1], level[0], col[cLevel1], dt), o2 = outputs[1].step(col[cOut2], level[1], col[cLevel2], dt);
        resampler.push(o1 * pan[0][0] + o2 * pan[1][0], o1 * pan[0][1] + o2 * pan[1][1]);
    }
    double noiseSize() const { return 2.0 * std::sqrt(rate / 192e3); }
    static constexpr double kMiddle = 33.9e-6;                             // ladder current for 261 Hz, the adjustment of PR6
    static constexpr double kSpringSize = 0.045;

    double host = 48e3, rate = 192e3, dt = 1 / 192e3, volume = 1; int over = 4, quality = -1, untilControl = 0; bool first = true;
    std::array<double, kKnobs> smooth {}; std::array<std::array<uint8_t, kPins>, kPins> seen {};
    Matrix matrix; std::array<double, 16> emf {}, col {}, colOpen {}, rowOhms {}, rowGain {};
    Ramp osc[3]; Ladder ladder; Trapezoid env; Output outputs[2]; Springs springs; Resampler resampler, resampler2; Tone noiseTone; Noise dice { 7 };
    HighPass inFilter, outFilter, ringA, ringB, ringOut, envOut, revIn, revOut, meterFast; LowPass noiseTop;
    double shape[3] {}, wander[4] {}, wobble[4] {}, sine = 0, ringLast = 0, attackOhms = 0, onOhms = 0, offOhms = 0, mixCurrent = 0, response = 0, level[2] {}, pan[2][2] {};
    double springIn = 0, springNow = 0, springNext = 0;
    std::vector<int> held; int sounding = 60; double touch = 0.7, keyVolts = 0, touchVolts = 0, keyPhase = 0, keyStep = 0, keyGain = 0;
};
}
