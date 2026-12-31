// Formanta "Rokton" electronic drum synthesizer, modelled from its factory schematics (component names are the drawings').
// Voltages are in volts, resistances in kilohms where a variable ends in k. No JUCE in here.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>

namespace rk {

constexpr double pi = 3.14159265358979323846;
inline double clip(double x, double lim) { return std::clamp(x, -lim, lim); }
inline double diode(double v) {                       // KD521 feeding a resistor: no output until about 0.6 V
    const double x = (v - 0.6) / 0.045;
    return x > 30 ? v - 0.6 : 0.045 * std::log1p(std::exp(std::max(x, -40.0)));
}
constexpr double kRail = 10.8;                        // KR544UD1 output swing on +-12 V
constexpr double kMult = 10.5;                        // KR525PS2 multiplier output swing

enum Voice { Snare, SmallTom, MidTom, BigTom, Kick, Cymbal, HiHat, kVoices };

// ---- Shared by all boards: "noise 1" and "noise 2" on autorhythm board 2 -------------------------------------------------
struct NoiseSources {
    void prepare(double rate) {
        fs = rate;
        tune(0, 1);
        lp = 1 - std::exp(-2 * pi * 9900.0 / fs);     // KR544UD1 (1 MHz) at a gain of 101
        hp = std::exp(-2 * pi * 15.9 / fs);           // C10/R27
    }
    // Metal tuning mod: octaves moves all ten dividers, semitones is the step between neighbours (stock: 0 and 1).
    void tune(double octaves, double semitones) { for (size_t i = 0; i < 10; ++i) inc[i] = kMetalBase * std::pow(2.0, octaves + (double)i * semitones / 12.0) / fs; }
    void tick() {
        // DD15: 18-stage shift register clocked at about 20 kHz (C8, R19 + trimmer R20 at mid travel), then two dividers
        // DD18. R21-R23 add the register, half-rate and quarter-rate squares into R24.
        const double before = level;
        clock += noiseClock * supply / fs;
        double frac = 0;
        if (clock >= 1) {
            clock -= 1; frac = clock / (noiseClock * supply / fs);
            const unsigned bit = ((reg >> 17) ^ (reg >> 10)) & 1u;
            const bool was = reg & 1u;
            reg = ((reg << 1) | bit) & 0x3ffffu;
            if ((reg & 1u) && !was) { q1 = !q1; if (q1) q2 = !q2; }
            level = 0.0543 * ((reg & 1u) + q1 + q2);
        }
        const double raw = frac > 0 ? before * (1 - frac) + level * frac : level;
        hpY = hp * (hpY + raw - hpX); hpX = raw; noise1 = hpY;

        // DD19-DD28: ten programmable dividers strapped to ten neighbouring semitones, summed as squares into R73.
        double s = 0;
        for (size_t i = 0; i < 10; ++i) {
            const double d = inc[i] * supply; double p = phase[i] + d; if (p >= 1) p -= 1; phase[i] = p;
            s += (p < .5 ? 1.0 : -1.0) + blep(p, d) - blep(p < .5 ? p + .5 : p - .5, d);
        }
        lpY += lp * (0.0147 * s * 101.0 - lpY);       // buffer amplifier on the cymbal and hi-hat boards
        metal = clip(lpY, kRail);
    }
    double noise1 = 0, metal = 0;
    double noiseClock = kNoiseClock, supply = 1;       // changed by the mods
    static constexpr double kMetalBase = 717.5;       // lowest divider, measured on a recording of the instrument
    static constexpr double kNoiseClock = 20000.0;
private:
    static double blep(double p, double d) {
        if (p < d) { p /= d; return p + p - p * p - 1; }
        if (p > 1 - d) { p = (p - 1) / d; return p * p + p + p + 1; }
        return 0;
    }
    double fs = 88200, clock = 0, level = 0, hp = 0, hpX = 0, hpY = 0, lp = 0, lpY = 0;
    unsigned reg = 0x2a5f1u; bool q1 = false, q2 = false;
    std::array<double, 10> inc{}, phase{0, .37, .11, .83, .59, .23, .71, .47, .05, .93};
};

// ---- Pad input: peak detector, SENSITIVITY pot, sample and hold ----------------------------------------------------------
// The pot fades between "as hard as you hit" and a fixed voltage. Returns the held velocity voltage.
inline double sensitivity(double knob, double peak) {
    const double up = std::max(0.0, 1 - knob) * 100, down = std::max(0.0, knob) * 100;
    const double v6 = std::max(0.0, peak - 0.6) * up / (10 + up);
    const double v4 = 12.0 * down / (100 + down);
    return std::clamp((v6 + v4) * .5 * 3.7, 0.0, kRail - 0.6);
}
constexpr double kTriggerVolts = 1.0;                 // VT4 does not fire the monostable below this

struct Hold {                                         // C10 is emptied for 0.1 ms, then refilled; R57/C21 smooth it
    void prepare(double fs) { k = 1 - std::exp(-1 / (0.47e-3 * fs)); resetLen = int(0.1e-3 * fs); }
    void hit(double v) { target = v; reset = resetLen; }
    double tick() { const double t = reset > 0 ? (--reset, 0.0) : target; y += k * (t - y); return y; }
    double y = 0;
private: double k = 0, target = 0; int reset = 0, resetLen = 0;
};

// ---- One of the five identical drum channels -----------------------------------------------------------------------------
struct DrumKnobs { double sens = .5, tone = .5, dur = .5, range = .5, balance = .3, filter = .4, accent = .3; };

struct Drum {
    void prepare(double rate) { fs = rate; hold.prepare(rate); gateLen = int(kGate * fs); hp = std::exp(-2 * pi * 15.9 / fs); update(true); }
    void set(const DrumKnobs& n) { k = n; update(false); }

    void hit(double peakVolts) {
        if (peakVolts < kTriggerVolts) return;
        hold.hit(sensitivity(k.sens, peakVolts)); gate = gateLen; gateWait = int(0.1e-3 * fs);
    }

    double tick(double noise1, double bendVolts = 0, double supply = 1) {
        // C19 charges from three paralleled inverters through VD13/R49, and always drains through the DURATION pot.
        if (gateWait > 0) --gateWait;
        const bool on = gateWait == 0 && gate > 0;
        if (on) { --gate; cap += std::max(0.0, 11.4 - cap) * kCharge / fs; }
        cap *= drain;
        const double velocity = hold.tick();
        envelope = std::min(cap * velocity / 10, kMult);              // DA7
        if (envelope < 1e-3 && gate == 0) { idle = true; } else idle = false;

        // Pitch: DA2 adds TONE and the envelope, through RANGE to one input and a fixed resistor to the other.
        const double node = envelope * bend.div;
        double cv = bend.base + node * bend.amount + bendVolts;
        cv = std::clamp(cv, 0.0, kRail);
        frequency = cv * kHzPerVolt * supply;
        phase += frequency / fs; if (phase >= 1) phase -= 1;          // free running, never reset by a hit
        const double tri = 4 * std::abs(phase - .5) - 1;
        triangle = tri;
        const double sine = kSineVolts * (rawDrive > 0 ? clip(tri * rawDrive, 1)      // mod: DA10 bypassed
                                                       : std::tanh(1.18 * tri) / 0.8275); // DA10: overdriven differential pair

        // Noise filter: DA6 and DA8 have no capacitors. Their own gain-bandwidth, set by the FILTER current, integrates.
        const double in = clip(noise1 * 14.75, kRail);
        const double bpIn = in - s2 - (damp + g) * s1;
        const double bp = g * bpIn * gd + s1, lpv = g * bp + s2;
        s1 = 2 * bp - s1; s2 = 2 * lpv - s2;
        if (damp < kDamp) { s1 = kRail * std::tanh(s1 / kRail); s2 = kRail * std::tanh(s2 / kRail); } // a howling filter stops at the rails
        const double f = clip(bp, kRail) * alive;
        hpY = hp * (hpY + f - hpX); hpX = f;                          // C11/R81
        const double n = hpY;

        double mix = sine * mTone + n * mNoise + (on ? n * mAccent : 0.0); // DA13; the accent is a burst of noise
        mix = clip(mix, kRail);
        return clip(mix * diode(envelope) / 10, kMult);               // VD16 and DA8
    }

    double cutoff() const { return fc; }
    double frequency = 0, envelope = 0, triangle = 0;
    bool idle = true;
    // Mods. Stock: 1, 0, kDamp, 1.
    void modify(double stretch, double triangleDrive, double damping, double cutoffScale) {
        if (stretch != mStretch || damping != damp || cutoffScale != mCutoff) { mStretch = stretch; damp = damping; mCutoff = cutoffScale; update(true); }
        rawDrive = triangleDrive;
    }

    static double filterCutoff(double knob, double* aliveOut = nullptr) {
        // R41 1.3k, both 47k pots in parallel, R43 24k; then 150k into the bias pin, one diode drop below +12 V.
        const double total = 1.3 + 23.5 + 24.0, v = 12.0 * (24.0 + 23.5 * knob) / total;
        double i = 1e-9;                                              // amps: solve I*150k + Vbe = 12 - V
        double lo = 1e-10, hi = 1e-4;
        for (int n = 0; n < 50; ++n) { i = std::sqrt(lo * hi); (i * 150e3 + 0.60 + 0.026 * std::log(i / 10e-6) > 12 - v ? hi : lo) = i; }
        if (aliveOut) *aliveOut = std::min(1.0, i / 3e-8);            // starved of bias: the op-amp stops passing signal
        return 20500.0 * std::pow(i / 15e-6, 0.7);                    // uA776 family: 1 MHz at 15 uA; resistors divide by 49
    }

    static constexpr double kGate = 4.9e-3, kCharge = 1.0 / (0.36 * 10e-3), kHzPerVolt = 183.8, kSineVolts = 3.0, kDamp = 0.5;

private:
    void update(bool force) {
        if (!force && std::abs(k.tone - l.tone) + std::abs(k.dur - l.dur) + std::abs(k.range - l.range) + std::abs(k.balance - l.balance)
                       + std::abs(k.filter - l.filter) + std::abs(k.accent - l.accent) < 1e-9) return;
        l = k;
        drain = std::exp(-1 / ((0.2 + 100 * k.dur) * 10e-3 * mStretch * fs));    // pot plus the JFET switch
        // TONE runs from +12 V (left) to ground (right): right is higher.
        bend.base = 11.4 - (12.0 * (1 - k.tone) - 0.6);
        const double r = k.range;                                     // centre cancels: no sweep
        bend.div = (1 / 150.0) / (1 / 150.0 + 1 / 47.0 + 1 / 44.0 + (1 - r) / 33.3);
        bend.amount = 6.0 * r - 3.0;
        fc = std::min(filterCutoff(k.filter, &alive) * mCutoff, 0.42 * fs);
        g = std::tan(pi * fc / fs); gd = 1 / (1 + damp * g + g * g);
        // BALANCE pot: its ends sit on the two signals and the wiper is grounded.
        auto leg = [](double shunt) { const double p = shunt * 27 / (shunt + 27); return p / (13 + p) * 100 / 27; };
        mNoise = leg(100 * k.balance); mTone = leg(100 * (1 - k.balance));
        mAccent = 0.80 * k.accent * 100 / (27 + 47 * k.accent * (1 - k.accent));
    }
    DrumKnobs k, l; Hold hold;
    struct { double base = 0, div = 0, amount = 0; } bend;
    double mStretch = 1, rawDrive = 0, damp = kDamp, mCutoff = 1;
    double fs = 88200, cap = 0, drain = 0, phase = .25, g = 0, gd = 1, s1 = 0, s2 = 0, fc = 0, alive = 1;
    double hp = 0, hpX = 0, hpY = 0, mNoise = 0, mTone = 0, mAccent = 0;
    int gate = 0, gateLen = 0, gateWait = 0;
};

// ---- Multiple-feedback band-pass plus the high-pass after it (cymbal DA9, hi-hat DA10) -----------------------------------
struct MetalFilter {
    void prepare(double fs, double rIn, double rGnd, double rFb) {
        const double c = 1.8e-9, par = rIn * rGnd / (rIn + rGnd);
        f0 = 1 / (2 * pi * c * std::sqrt(par * rFb)); q = .5 * std::sqrt(rFb / par); gain = rFb / (2 * rIn);
        rate = fs; scale(1);
    }
    void scale(double m) {                             // Metal tuning mod: the filter's capacitors follow the pitch
        g = std::tan(pi * std::min(f0 * m, .45 * rate) / rate); d = 1 / q; gd = 1 / (1 + d * g + g * g);
        hp = std::exp(-2 * pi * 3386.0 * m / rate);    // 1000 pF into 47k
    }
    double tick(double x) {
        const double bp = g * (x - s2 - (d + g) * s1) * gd + s1, lp = g * bp + s2;
        s1 = 2 * bp - s1; s2 = 2 * lp - s2;
        const double y = clip(-bp * d * gain, kRail);
        hy = hp * (hy + y - hx); hx = y; return hy;
    }
    double f0 = 0, q = 0, gain = 0;
private: double rate = 88200, g = 0, gd = 0, d = 0, hp = 0, s1 = 0, s2 = 0, hx = 0, hy = 0;
};

// ---- Cymbal and hi-hat: a 555 fills C to 8 V, then lets it fall --------------------------------------------------------------
struct Metal {
    void prepare(double rate, bool hat) {
        fs = rate; isHat = hat; hold.prepare(rate);
        if (hat) filter.prepare(fs, 22e3, 3.3e3, 47e3); else filter.prepare(fs, 18e3, 2.4e3, 33e3);
    }
    void hit(double sens, double peak) { if (peak < kTriggerVolts) return; hold.hit(sensitivity(sens, peak)); filling = true; }
    double tick(double metal) {
        const double c = 10e-6;
        if (filling) {
            cap += std::max(0.0, 10.7 - cap) / ((isHat ? 300.0 : 100.0) + 60) / c / fs;
            if (cap >= 8) filling = false;
        } else if (isHat) {
            cap -= std::max(0.0, cap - .6) / 10e3 / c / fs;           // R36
            if (closed) cap -= std::max(0.0, cap - .6) / 2.4e3 / c / fs; // R38 through the pedal
        } else {
            if (cap - .6 > 2.4) cap -= (cap - .6) / 1.3e3 / c / fs;   // the bright crash, until VT6 takes over at 3 V
            cap -= cap / (22e3 + 47e3 * duration) / c / fs;           // then the ring, through DURATION
        }
        envelope = std::min(cap * hold.tick() / 10, kMult);
        return clip(filter.tick(metal) * diode(envelope) / 10, kMult);
    }
    double duration = .5, envelope = 0; bool closed = true;
    MetalFilter filter;
private: double fs = 88200, cap = 0; bool isHat = false, filling = false; Hold hold;
};

// ---- The whole instrument ----------------------------------------------------------------------------------------------------
// Eight changes the factory never made. Each has a switch; amounts are 0..1 unless noted. All off is the stock circuit.
struct Mods {
    bool clockOn = false, metalOn = false, decayOn = false, triangleOn = false, screamOn = false, crossOn = false, supplyOn = false, driveOn = false;
    double clock = .5, metalOctaves = -1.5, metalStep = 2.3, decay = .5, triangle = .3, scream = .8, screamCaps = .5, cross = .5, supply = .6, drive = .5;
    bool any() const { return clockOn || metalOn || decayOn || triangleOn || screamOn || crossOn || supplyOn || driveOn; }
};

struct Controls {
    Mods mod;
    std::array<DrumKnobs, 5> drum;
    std::array<double, 5> volume{.45, .45, .45, .45, .45};
    std::array<bool, 5> synth{true, true, true, true, true};
    bool synthOn = true, outputOn = true;
    double cymSens = .5, cymDuration = .5, cymVolume = .95, hatSens = .5, hatPedal = .5, hatVolume = .9;
    double master = .7, phones = .5;
};

// Trimmer settings inside the box ("preset" mode). The factory does not list them; these follow recordings of the instrument.
inline const std::array<DrumKnobs, 5>& presetTrims() {
    //                                       sens tone  dur  range balance filter accent
    static const std::array<DrumKnobs, 5> t{{{.5, .082, .040, .54, .93, .80, .60},
                                             {.5, .084, .040, .54, .12, .72, .35},
                                             {.5, .061, .046, .54, .10, .74, .35},
                                             {.5, .037, .060, .54, .08, .76, .35},
                                             {.5, .020, .070, .58, .04, .84, .35}}};
    return t;
}

class Engine {
public:
    void prepare(double hostRate) {
        os = hostRate < 60000 ? 2 : 1; fs = hostRate * os;
        src.prepare(fs); for (auto& d : drums) d.prepare(fs);
        cym.prepare(fs, false); hat.prepare(fs, true);
        for (auto& f : down) f = {};
        metalOct = 0; metalStep = 1; sag = ripple = 0; driveMix = c.mod.driveOn ? 1 : 0;
        smooth = 1 - std::exp(-1 / (0.005 * fs));
        update();
    }
    Controls c;
    void update() {
        for (int i = 0; i < 5; ++i) {
            auto k = c.synthOn && c.synth[(size_t)i] ? c.drum[(size_t)i] : presetTrims()[(size_t)i];
            k.sens = c.drum[(size_t)i].sens;           // SENSITIVITY and VOLUME work in both modes
            drums[(size_t)i].set(k);
        }
        cym.duration = c.cymDuration;
        const auto& m = c.mod;
        for (auto& d : drums) d.modify(m.decayOn ? std::pow(16.0, m.decay) : 1, m.triangleOn ? 1 + 15 * m.triangle * m.triangle : 0,
                                       m.screamOn ? Drum::kDamp * (1 - 1.06 * m.scream) : Drum::kDamp, m.screamOn ? std::pow(2.0, -6 * m.screamCaps) : 1);
        src.noiseClock = NoiseSources::kNoiseClock * (m.clockOn ? std::pow(2.0, -7 * m.clock) : 1);
        const double oct = m.metalOn ? m.metalOctaves : 0, step = m.metalOn ? m.metalStep : 1;
        if (oct != metalOct || step != metalStep) { metalOct = oct; metalStep = step; src.tune(oct, step); cym.filter.scale(std::pow(2.0, oct)); hat.filter.scale(std::pow(2.0, oct)); }
        crossVolts = m.crossOn ? 7 * m.cross * m.cross : 0;
        if (!m.supplyOn) { sag = 0; src.supply = 1; }
    }
    // Pads and MIDI: velocity 0..1 becomes the voltage on the peak detector.
    static double padVolts(double velocity) { return velocity <= 0 ? 0 : 1.2 + 5.8 * std::pow(velocity, 1.3); }
    // Autorhythm: one level for every channel, set by its own volume knob.
    static double rhythmVolts(double knob) { return std::max(0.0, 12 * knob - 0.6) * .924; }
    void hit(int voice, double volts, bool openHat = false) {
        flash[(size_t)voice] = 1;
        if (voice < 5) drums[(size_t)voice].hit(volts);
        else if (voice == Cymbal) cym.hit(c.cymSens, volts);
        else { hat.closed = !openHat; hat.hit(c.hatSens, volts); }
    }
    void pedal(bool pressed) {                             // closing the pedal also "chicks", at the level of VOLUME 1
        if (pressed && !pedalDown) { hat.closed = true; hat.hit(c.hatSens, 12 * c.hatPedal * .9); flash[HiHat] = 1; }
        pedalDown = pressed;
    }
    // out: L, R; phones: mono; voices: seven single outputs (may be null)
    void process(float& l, float& r, float& ph, float* voices) {
        for (int o = 0; o < os; ++o) {
            src.tick();
            std::array<double, kVoices> v;
            // Dying power supply: hits pull the 12 V rails down; pitch, clocks and level follow, and mains ripple leaks in.
            double power = 1;
            if (c.mod.supplyOn) {
                ripple += 100 / fs; if (ripple >= 1) ripple -= 1;
                const double pull = std::min(1.0, load * .30), k = pull > sag ? 1 / (.012 * fs) : 1 / (.45 * fs);
                sag += k * (pull - sag);
                power = 1 - c.mod.supply * sag * (.62 + .16 * std::sin(2 * pi * ripple)); src.supply = power;
            }
            // Cross-mod: each drum is bent by the free-running oscillator of the next one, and the bass drum by the snare.
            std::array<double, 5> bend{};
            if (crossVolts > 0) for (size_t i = 0; i < 5; ++i) bend[i] = crossVolts * drums[(i + 1) % 5].triangle;
            for (int i = 0; i < 5; ++i) v[(size_t)i] = drums[(size_t)i].tick(src.noise1, bend[(size_t)i], power) * c.volume[(size_t)i];
            v[Cymbal] = cym.tick(src.metal) * c.cymVolume; v[HiHat] = hat.tick(src.metal) * c.hatVolume;
            if (c.mod.supplyOn) { load = 0; for (auto& x : v) { load += std::abs(x); x *= power; } }
            // Resistors into the two mixing buses. Cymbal and hi-hat are on the drawing (51k / 150k); for the drums the
            // Rokton drawing leaves the value blank, so the ratios are the Formanta UDS ones.
            static constexpr double gl[kVoices] = {.0196, .0178, .0196, .0215, .0196, .0196, .0067};
            static constexpr double gr[kVoices] = {.0196, .0215, .0196, .0178, .0196, .0067, .0196};
            double bl = 0, br = 0;
            for (int i = 0; i < kVoices; ++i) { bl += v[(size_t)i] * gl[i]; br += v[(size_t)i] * gr[i]; }
            const double sum = 1 / .1343;
            bl *= sum; br *= sum;
            driveMix += smooth * ((c.mod.driveOn ? 1.0 : 0.0) - driveMix); if (!c.mod.driveOn && driveMix < 1e-4) driveMix = 0;
            if (driveMix > 0) {                         // Output overdrive: more gain than the output stage has room for
                driveGain += smooth * (std::pow(40.0, c.mod.drive) * 1.5 - driveGain);
                bl += driveMix * (overload(bl * driveGain, power) - bl); br += driveMix * (overload(br * driveGain, power) - br);
            }
            level += smooth * ((c.outputOn ? c.master : 0.0) - level); phLevel += smooth * (c.phones - phLevel);
            const double pv = clip((bl + br) * .5 * 10 * phLevel, kRail);
            down[0].push(bl * level); down[1].push(br * level); down[2].push(pv * .1);
            if (voices) for (int i = 0; i < kVoices; ++i) down[(size_t)(3 + i)].push(v[(size_t)i] * .1);
        }
        l = (float)(down[0].get(os) * kOut); r = (float)(down[1].get(os) * kOut); ph = (float)down[2].get(os);
        if (voices) for (int i = 0; i < kVoices; ++i) voices[i] = (float)down[(size_t)(3 + i)].get(os);
    }
    std::array<Drum, 5> drums; Metal cym, hat; NoiseSources src;
    std::array<double, kVoices> flash{};
    static constexpr double kOut = .80;                 // volts on the bus to digital full scale
private:
    static double overload(double x, double power) {    // square-ish op-amp clipping, lower on one side
        const double hi = .52 * power, lo = .45 * power, lim = x > 0 ? hi : lo, u = x / lim, u2 = u * u;
        return x / std::sqrt(std::sqrt(1 + u2 * u2));
    }
    double metalOct = 0, metalStep = 1, crossVolts = 0, sag = 0, ripple = 0, load = 0, driveMix = 0, driveGain = 1.5;
    struct Halfband {                                   // 31-tap half-band for the 2x rate
        std::array<double, 32> z{}; int w = 0;
        void push(double x) { z[(size_t)(w++ & 31)] = x; }
        double get(int os) const {
            if (os == 1) return z[(size_t)((w - 1) & 31)];
            static const auto h = [] { std::array<double, 8> a{}; double s = 0;
                for (int i = 0; i < 8; ++i) { const int n = 2 * i + 1; a[(size_t)i] = std::sin(pi * n / 2) / (pi * n) * (.42 + .5 * std::cos(pi * n / 16) + .08 * std::cos(2 * pi * n / 16)); s += 2 * a[(size_t)i]; }
                for (auto& x : a) x *= .5 / s;
                return a; }();
            const int c = w - 16; double y = .5 * z[(size_t)(c & 31)];
            for (int i = 0; i < 8; ++i) { const int n = 2 * i + 1; y += h[(size_t)i] * (z[(size_t)((c - n) & 31)] + z[(size_t)((c + n) & 31)]); }
            return y;
        }
    };
    std::array<Halfband, 3 + kVoices> down;
    int os = 2; double fs = 88200, smooth = 0, level = 0, phLevel = 0; bool pedalDown = false;
};

} // namespace rk
