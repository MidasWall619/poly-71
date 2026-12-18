// Polymoog emulation engine.
//
// Signal flow follows the Polymoog Block Diagram (service manual drawing 993-040808):
//
//  ref osc -> PLL -> 2 MHz VCO -> top-octave synth (TOS) -> binary dividers
//     (one chain per rank: sawtooth rank #1, rectangular rank #2)
//  -> 71 per-key Polycom "articulators" (waveshape, pulse width, VCA contour,
//     keyboard dynamics) on the Low/Med/High mother boards
//  -> sums -> Direct output
//          -> per-key articulator filter -> Mode input level network -> fixed Mode filter board
//          -> Resonators (3 state-variable filters, LP/BP/HP)
//          -> VCF (mono Moog ladder, contour, LFO, S&H, keyboard bus with glide)
//  -> Master gain controls -> Mix
#pragma once
#include <array>
#include <cmath>
#include <cstdint>
#include <algorithm>
#include "Params.h"
#include "Presets.h"
#include "Filters.h"

namespace poly {

constexpr int kNumKeys = 71;      // E .. D, 71 keys
constexpr int kLowestMidi = 28;   // E1 at 8' footage
constexpr int kSplitKeys = 24;    // lower "keyboard" = bottom two octaves

// MK50240-style top-octave synthesizer divisors (C#..C), applied to the 2 MHz VCO.
// C uses the /239 output divided once more (/478) so the table forms one octave.
static constexpr int kTosDiv[12] = { 478, 451, 426, 402, 379, 358, 338, 319, 301, 284, 268, 253 };
constexpr int kTopOctaveMidi = 108;  // C8: top-octave pitch class 0 when A = 440

class PolyEngine {
public:
    void prepare(double sampleRate) {
        fs = sampleRate;
        modeFilter.prepare(fs);
        vcf.prepare(fs);
        for (auto& r : res) r.reset();
        reset();
    }

    void reset() {
        for (auto& k : keys) k = Key{};
        for (auto& r : P) for (auto& p : r) p = 0;
        modeFilter.reset(); vcf.reset();
        for (auto& r : res) r.reset();
        dcD = dcM = dcR = dcV = DCBlock{};
        vcfEnv = 0; vcfStage = 0; monoCv = monoTarget = 60; anyVcfHeld = false;
    }

    // ---- MIDI ---------------------------------------------------------------
    void noteOn(int midi, float vel) {
        const int k = keyIndex(midi);
        Key& key = keys[k];
        key.gate = true; key.held = true; key.active = true;
        key.vel = vel; key.stage = 1;
        key.order = ++noteCounter;
        key.artLP.z = 0; key.artLP2.z = 0;
        if (inVcfZone(k)) {
            if (!params.singleTrig || !anyVcfGateHeld()) { vcfStage = 1; }
        }
        updateMonoTarget();
    }
    void noteOff(int midi) {
        const int k = keyIndex(midi);
        keys[k].held = false;
        if (!sustainPedal) keys[k].gate = false;
        updateMonoTarget();
    }
    void setSustain(bool on) {
        sustainPedal = on;
        if (!on) for (auto& k : keys) if (!k.held) k.gate = false;
    }
    void setPitchBend(float v) { bend = v; }        // -1..1 (ribbon)
    void setModWheel(float v) { modWheel = v; }      // 0..1 (MOD AMT pedal input)
    void setSwell(float v) { swell = v; }            // 0..1 (Swell pedal)

    Params params;

    // ---- Audio ----------------------------------------------------------------
    void process(float* outL, float* outR, int n) {
        resolve();
        for (int i = 0; i < n; ++i) {
            const float y = (float)tick();
            outL[i] = y; if (outR) outR[i] = y;
        }
    }

private:
    struct DCBlock {
        double x1 = 0, y1 = 0;
        inline double process(double x, double R) { const double y = x - x1 + R * y1; x1 = x; y1 = y; return y; }
    };
    struct Key {
        bool active = false, gate = false, held = false;
        int stage = 0;           // 0 idle, 1 attack, 2 decay/sustain, 3 release
        float env = 0, vel = 1;
        uint32_t order = 0;
        OnePole artLP, artLP2;
    };

    // Resolved (Preset or Variable) settings for the current block
    struct Resolved {
        int waveLower, waveUpper, sawFoot, rectFoot, lock, finalDecay, board;
        VarSections v;
        float artRatio, modeInGain;
    } R{};

    static float lfoRateHz(float x) { return 0.1f * std::pow(300.f, x / 10.f); }
    static float timeSec(float x, float lo, float hi) { return lo * std::pow(hi / lo, x / 10.f); }

    int keyIndex(int midi) const {
        int m = midi;
        while (m < kLowestMidi) m += 12;
        while (m >= kLowestMidi + kNumKeys) m -= 12;
        return m - kLowestMidi;
    }
    bool inZone(int k, int zone) const {
        if (zone == ZoneAll) return true;
        return zone == ZoneLow ? k < kSplitKeys : k >= kSplitKeys;
    }
    bool inVcfZone(int k) const { return params.vcfSplit ? inZone(k, params.vcfKbZone) : true; }
    bool anyVcfGateHeld() const {
        for (int k = 0; k < kNumKeys; ++k) if (keys[k].held && inVcfZone(k)) return true;
        return false;
    }
    void updateMonoTarget() {
        // Mono keyboard bus: highest key of the UPPER keyboard, or lowest of the LOWER
        int best = -1;
        for (int k = 0; k < kNumKeys; ++k) {
            if (!keys[k].held) continue;
            if (params.vcfKbZone == ZoneLow) { if (k < kSplitKeys && (best < 0 || k < best)) best = k; }
            else { if (k >= kSplitKeys && k > best) best = k; }
        }
        if (best >= 0) monoTarget = (float)(kLowestMidi + best);
    }

    void resolve() {
        const Params& p = params;
        const int voice = std::clamp(p.voice, 1, 9);
        const bool all = voice == 9;
        const int mi = all ? std::clamp(p.modeFilter, 1, 8) - 1 : voice - 1;
        const ModePreset& m = kModes[mi];
        R.board = mi;
        R.waveLower = p.waveLower >= 0 ? p.waveLower : m.waveLower;
        R.waveUpper = p.waveUpper >= 0 ? p.waveUpper : m.waveUpper;
        R.sawFoot = p.sawFoot >= 0 ? p.sawFoot : m.sawFoot;
        R.rectFoot = p.rectFoot >= 0 ? p.rectFoot : m.rectFoot;
        R.lock = p.lock >= 0 ? p.lock : m.lock;
        R.finalDecay = p.finalDecay >= 0 ? p.finalDecay : m.finalDecay;
        R.artRatio = m.articulatorRatio;
        R.modeInGain = m.modeLevel;
        const VarSections& s = m.v; const VarSections& u = p.var;
        VarSections& o = R.v; o = s;
        if (all || p.varSawMix) { o.sawLevelLower = u.sawLevelLower; o.sawLevelUpper = u.sawLevelUpper; }
        if (all || p.varRect) { o.rectShapeLower = u.rectShapeLower; o.rectShapeUpper = u.rectShapeUpper;
                                o.rectAmtLower = u.rectAmtLower; o.rectAmtUpper = u.rectAmtUpper; o.rectRate = u.rectRate; }
        if (all || p.varFm) { o.sawFmRate = u.sawFmRate; o.sawFmAmt = u.sawFmAmt; o.rectFmRate = u.rectFmRate; o.rectFmAmt = u.rectFmAmt; }
        if (all || p.varTune) { o.rankTune = u.rankTune; }
        if (all || p.varLoud) { o.kbDyn = u.kbDyn; o.attack = u.attack; o.decayLower = u.decayLower;
                                o.decayUpper = u.decayUpper; o.sustain = u.sustain; }
        if (all || p.varVcf) { o.cutoff = u.cutoff; o.emph = u.emph; o.kb = u.kb; o.modRate = u.modRate; o.modAmt = u.modAmt;
                               o.sh = u.sh; o.contAmt = u.contAmt; o.contAttack = u.contAttack; o.contDecay = u.contDecay;
                               o.contSustain = u.contSustain; }

        // ---- per-block derived coefficients
        const double ifs = 1.0 / fs;
        // Loudness contour (RC-style exponential segments). Attack never exceeds decay (manual p.21).
        const float decL = timeSec(o.decayLower, 0.02f, 12.f), decU = timeSec(o.decayUpper, 0.02f, 12.f);
        const float att = std::min(timeSec(o.attack, 0.002f, 6.f) * (o.attack > 0.05f ? 1.f : 0.f), std::max(decL, decU));
        attCoef = (float)(1.0 - std::exp(-ifs / std::max(att / 3.0, 1e-4)));
        decCoef[0] = (float)(1.0 - std::exp(-ifs / (decL / 5.0)));
        decCoef[1] = (float)(1.0 - std::exp(-ifs / (decU / 5.0)));
        dampCoef = (float)(1.0 - std::exp(-ifs / 0.006));      // key-up damping in Manual mode
        sustainLvl = o.sustain / 10.f;
        dynFloor = o.kbDyn / 10.f;

        // VCF contour
        const float ca = timeSec(o.contAttack, 0.002f, 6.f), cd = timeSec(o.contDecay, 0.01f, 10.f);
        vAttCoef = (float)(1.0 - std::exp(-ifs / (ca / 3.0)));
        vDecCoef = (float)(1.0 - std::exp(-ifs / (cd / 5.0)));
        glideRate = p.extGlide > 0.05f ? (float)(48.0 / (10.0 * std::pow(p.extGlide / 10.0, 2.0)) * ifs) : 1e9f;

        for (int z = 0; z < 3; ++z) {
            static const float lo[3] = { 60.f, 300.f, 1500.f };
            const float fc = lo[z] * std::pow(5.f, p.resCf[z] / 10.f);
            const float q = 0.5f * std::pow(40.f, p.resEmph[z] / 10.f);
            res[z].set(fc, q, fs);
        }
        // Rate of the modulation oscillators
        lfoInc[0] = lfoRateHz(o.sawFmRate) * ifs;
        lfoInc[1] = lfoRateHz(o.rectFmRate) * ifs;
        lfoInc[2] = lfoRateHz(o.rectRate) * ifs;
        lfoInc[3] = lfoRateHz(o.modRate) * ifs;
        // per-key articulator filters
        for (int k = 0; k < kNumKeys; ++k) {
            const double f = 440.0 * std::pow(2.0, (kLowestMidi + k - 69) / 12.0);
            keys[k].artLP.setCutoff(f * R.artRatio, fs);
            keys[k].artLP2.setCutoff(f * R.artRatio * 1.5, fs);
        }
        // master gains (audio taper)
        auto gainLaw = [](float x) { return 1.5f * std::pow(std::clamp(x, 0.f, 10.f) / 10.f, 1.6f); };
        gD = gainLaw(p.gDirect); gM = gainLaw(p.gMode); gR = gainLaw(p.gRes); gV = gainLaw(p.gVcf);
        for (int z = 0; z < 3; ++z) { octGain[z] = p.octBal[z] / 5.f; resG[z] = p.resGain[z] / 5.f; }
    }

    static inline float tri(double ph) { return (float)(ph < 0.5 ? 4.0 * ph - 1.0 : 3.0 - 4.0 * ph); }
    static inline float blep(double t, double dt) {
        if (t < dt) { t /= dt; return (float)(t + t - t * t - 1.0); }
        if (t > 1.0 - dt) { t = (t - 1.0) / dt; return (float)(t * t + t + t + 1.0); }
        return 0.f;
    }

    double tick() {
        const Params& p = params;
        const VarSections& o = R.v;
        // ---- modulation oscillators (Modulator board / Reference & Modulation osc board)
        for (int j = 0; j < 4; ++j) { lfoPh[j] += lfoInc[j]; if (lfoPh[j] >= 1.0) { lfoPh[j] -= 1.0; if (j == 3) shValue = noise(); } }
        const float wheel = modWheel * 7.f;
        const float sawFmDepth = std::pow(std::min(o.sawFmAmt + wheel, 10.f) / 10.f, 2.f) * 1.0f;   // semitones
        const float rectAmt = std::min(o.rectFmAmt + wheel, 10.f) / 10.f;
        const float fm1 = tri(lfoPh[0]) * sawFmDepth;
        const float lfoRect = tri(lfoPh[1]);
        const float pwm = tri(lfoPh[2]);

        // ---- rank clocks: PLL-locked 2 MHz VCOs, expressed as top-octave semitone offsets
        const double base = p.fineTune + bend * p.bendRange;
        const bool locked = R.lock == 1;
        const double semis1 = base + o.rankTune + fm1;
        double semis2;
        double pmOffset = 0;
        if (locked) { semis2 = semis1; pmOffset = 0.45 * rectAmt * rectAmt * lfoRect; }   // Rect FM/PM -> phase
        else { semis2 = base + p.beat + lfoRect * rectAmt * rectAmt * 1.0; }               // Free: own tuning & FM
        const double clk1 = std::pow(2.0, semis1 / 12.0), clk2 = std::pow(2.0, semis2 / 12.0);
        double inc1[12], inc2[12];
        for (int pc = 0; pc < 12; ++pc) {
            const double fTop = 1999360.0 / kTosDiv[pc];   // TOS output frequency at nominal tuning
            inc1[pc] = fTop * clk1 / fs; inc2[pc] = fTop * clk2 / fs;
            P[0][pc] += inc1[pc]; if (P[0][pc] >= 4096.0) P[0][pc] -= 4096.0;
            if (locked) { P[1][pc] = P[0][pc]; inc2[pc] = inc1[pc] + (pmOffset - lastPm); }
            else { P[1][pc] += inc2[pc]; if (P[1][pc] >= 4096.0) P[1][pc] -= 4096.0; }
        }
        lastPm = pmOffset;

        // ---- per-key articulators
        double direct = 0, modeIn = 0, resIn = 0, vcfIn = 0;
        bool vcfGate = false;
        for (int k = 0; k < kNumKeys; ++k) {
            Key& key = keys[k];
            if (!key.active) continue;
            const bool lower = k < kSplitKeys;
            // contour
            const float peak = dynFloor + (1.f - dynFloor) * key.vel;
            const float sus = sustainLvl * (peak + (1.f - peak) * sustainLvl);   // sustain "defeats" dynamics
            if (key.stage == 1) {
                key.env += attCoef * (1.08f * peak - key.env);
                if (key.env >= peak) { key.env = peak; key.stage = 2; }
                if (!key.gate) key.stage = 3;
            } else if (key.stage == 2) {
                key.env += decCoef[lower ? 0 : 1] * (sus - key.env);
                if (!key.gate) key.stage = 3;
            } else if (key.stage == 3) {
                const bool finalDecay = R.finalDecay == 1 || sustainPedal;
                key.env += (finalDecay ? decCoef[lower ? 0 : 1] : dampCoef) * (0.f - key.env);
                if (key.gate) key.stage = 2;
                if (key.env < 1e-5f) { key.active = false; key.env = 0; continue; }
            }
            if (key.held && inVcfZone(k)) vcfGate = true;

            // oscillators: divided-down, phase-coherent across octaves
            const int midi = kLowestMidi + k;
            const int wave = lower ? R.waveLower : R.waveUpper;
            float sig = 0.f;
            if (wave != WaveRect) {
                const float lvl = (lower ? o.sawLevelLower : o.sawLevelUpper) / 10.f;
                const int m = midi + (R.sawFoot == 1 ? 12 : 0);
                const int pc = m % 12; const int d = std::max(0, (kTopOctaveMidi + pc - m) / 12);
                const double scale = 1.0 / (double)(1 << d);
                const double t = std::fmod(P[0][pc] * scale, 1.0); const double dt = inc1[pc] * scale;
                sig += lvl * (float)(2.0 * t - 1.0 - blep(t, dt));
            }
            if (wave != WaveSaw) {
                const float shape = (lower ? o.rectShapeLower : o.rectShapeUpper) / 100.f;
                const float amt = std::min((lower ? o.rectAmtLower : o.rectAmtUpper), 10.f) / 10.f;
                const float pw = std::clamp(shape + 0.45f * amt * pwm, 0.03f, 0.97f);
                const int m = midi - (R.rectFoot == 0 ? 12 : 0);
                const int pc = ((m % 12) + 12) % 12; const int d = std::max(0, (kTopOctaveMidi + pc - m) / 12);
                const double scale = 1.0 / (double)(1 << d);
                double t = std::fmod((P[1][pc] + (locked ? pmOffset : 0.0)) * scale, 1.0); if (t < 0) t += 1.0;
                const double dt = std::max(inc2[pc] * scale, 1e-7);
                double t2 = t + 1.0 - pw; if (t2 >= 1.0) t2 -= 1.0;
                const float naive = t < pw ? 1.f : -1.f;
                sig += 0.8f * (naive + blep(t, dt) - blep(t2, dt));
            }
            const float og = octGain[k < 24 ? 0 : (k < 48 ? 1 : 2)];
            const float v = sig * key.env * og;
            direct += v;
            modeIn += key.artLP2.process(key.artLP.process(v));
            if (p.resOn && inZone(k, p.resZone)) resIn += v;
            if (p.vcfOn && inVcfZone(k)) vcfIn += v;
        }

        // ---- VCF contour generator (single / multiple triggering)
        if (!vcfGate) vcfStage = 3;
        else if (vcfStage == 0 || vcfStage == 3) { if (!anyVcfHeldPrev) vcfStage = 1; }
        anyVcfHeldPrev = vcfGate;
        const float cSus = o.contSustain / 10.f;
        if (vcfStage == 1) { vcfEnv += vAttCoef * (1.08f - vcfEnv); if (vcfEnv >= 1.f) { vcfEnv = 1.f; vcfStage = 2; } }
        else if (vcfStage == 2) vcfEnv += vDecCoef * (cSus - vcfEnv);
        else vcfEnv += vDecCoef * (0.f - vcfEnv);

        // mono keyboard bus with Ext KB Glide
        if (monoCv < monoTarget) monoCv = std::min(monoTarget, monoCv + glideRate);
        else monoCv = std::max(monoTarget, monoCv - glideRate);

        const double cvOct = o.cutoff                          // 20 Hz * 2^cutoff
                           + (o.kb / 10.0) * (monoCv - 60.0) / 12.0
                           + (o.contAmt / 10.0) * 8.0 * vcfEnv
                           + (o.modAmt / 10.0) * 3.0 * tri(lfoPh[3])
                           + (o.sh / 10.0) * 3.0 * shValue;
        const double fc = 20.0 * std::pow(2.0, cvOct);
        const double kOut = 0.07;
        const double vcfOut = vcf.process(dcV.process(vcfIn * kOut, 0.9995), fc, o.emph / 10.0);

        double resOut = 0;
        const double rIn = dcR.process(resIn * kOut, 0.9995);
        for (int z = 0; z < 3; ++z) resOut += resG[z] * res[z].process(rIn, p.passMode);

        const double modeOut = modeFilter.process(R.board, modeIn * kOut * R.modeInGain) * 2.0;
        const double dir = dcD.process(direct * kOut, 0.9995);

        double mix = gD * dir + gM * modeOut + gR * resOut + gV * vcfOut;
        mix *= p.master * (0.35 + 0.65 * swell);
        // output Sum & Drive amp (A20B): gentle op-amp style soft limiting
        return std::tanh(mix * 0.8) / 0.8;
    }

    float noise() { rng = rng * 1664525u + 1013904223u; return (float)((rng >> 8) * (1.0 / 8388608.0) - 1.0); }

    double fs = 48000.0;
    Key keys[kNumKeys]{};
    double P[2][12] = {};
    double lastPm = 0;
    double lfoPh[4] = {}, lfoInc[4] = {};
    float shValue = 0;
    uint32_t rng = 22222u, noteCounter = 0;
    float bend = 0, modWheel = 0, swell = 1;
    bool sustainPedal = false;

    float attCoef = 0.1f, decCoef[2] = {0.001f, 0.001f}, dampCoef = 0.01f, sustainLvl = 1, dynFloor = 0;
    float vAttCoef = 0.01f, vDecCoef = 0.001f, vcfEnv = 0; int vcfStage = 0; bool anyVcfHeld = false, anyVcfHeldPrev = false;
    float monoCv = 60, monoTarget = 60, glideRate = 1e9f;
    float gD = 0, gM = 1, gR = 0, gV = 0, octGain[3] = {1, 1, 1}, resG[3] = {1, 1, 1};

    ModeFilter modeFilter;
    SVF res[3];
    LadderVCF vcf;
    DCBlock dcD, dcM, dcR, dcV;
};

} // namespace poly
