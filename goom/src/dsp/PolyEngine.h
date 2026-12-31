// Goom - Polymoog emulation engine.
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
//
// On top of the stock instrument: an ARP 2600-style patch bay (Patch.h) whose
// inputs are normalled to the stock wiring, a ring modulator, and a set of
// "hardware mods" modelled on things people really did to gear of the era.
#pragma once
#include <cmath>
#include <cstdint>
#include <algorithm>
#include "Params.h"
#include "Presets.h"
#include "Filters.h"
#include "Patch.h"

namespace poly {

constexpr int kNumKeys = 71;      // E .. D, 71 keys
constexpr int kLowestMidi = 28;   // E1 at 8' footage
constexpr int kSplitKeys = 24;    // lower "keyboard" = bottom two octaves
constexpr int kNumVoices = 23;    // 1-8 203A, 9 Variable, 10-23 280A

// MK50240-style top-octave synthesizer divisors (C#..C), applied to the 2 MHz VCO.
// C uses the /239 output divided once more (/478) so the table forms one octave.
static constexpr int kTosDiv[12] = { 478, 451, 426, 402, 379, 358, 338, 319, 301, 284, 268, 253 };
constexpr int kTopOctaveMidi = 108;  // C8: top-octave pitch class 0 when A = 440

inline const char* voiceName(int voice) {
    if (voice == 9) return "Variable";
    const int idx = voice <= 8 ? voice - 1 : voice - 2;
    return kModes[std::clamp(idx, 0, 21)].name;
}

class PolyEngine {
public:
    void prepare(double sampleRate) {
        fs = sampleRate;
        modeFilter.prepare(fs);
        vcf.prepare(fs);
        reset();
    }

    void reset() {
        for (auto& k : keys) k = Key{};
        for (auto& r : P) for (auto& p : r) p = 0;
        modeFilter.reset(); vcf.reset();
        for (auto& r : res) r.reset();
        dcD = dcR = dcV = dcX = DCBlock{};
        vcfEnv = 0; vcfStage = 0; monoCv = monoTarget = 60;
        for (auto& v : sv) v = 0;
        follower = 0; drift = flutter = 0; prevMix = 0; shPrevClk = 0; trigPrev = false;
    }

    // ---- MIDI ---------------------------------------------------------------
    void noteOn(int midi, float vel) {
        const int k = keyIndex(midi);
        Key& key = keys[k];
        key.gate = true; key.held = true; key.active = true;
        key.vel = vel; key.stage = 1;
        key.artLP.z = 0; key.artLP2.z = 0;
        if (inVcfZone(k) && params.patch[DstContourTrig] < 0) {
            if (!params.singleTrig || !anyVcfGateHeld()) vcfStage = 1;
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
        OnePole artLP, artLP2;
    };

    struct Resolved {
        int waveLower, waveUpper, sawFoot, rectFoot, lock, finalDecay, board;
        VarSections v;
        float artRatio, modeInGain, detune;
    } R{};

    static float lfoRateHz(float x) { return 0.1f * std::pow(300.f, x / 10.f); }
    static float timeSec(float x, float lo, float hi) { return lo * std::pow(hi / lo, x / 10.f); }
    static uint32_t hash(uint32_t x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
    static float hash01(uint32_t x) { return (hash(x) & 0xffffff) / 16777216.f; }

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

    // Value at an input jack: the patched source, or the normal signal.
    inline double jack(int dst, double normal) const {
        const int s = params.patch[dst];
        return (s >= 0 && s < kNumSrc) ? sv[s] : normal;
    }
    inline bool patched(int dst) const { const int s = params.patch[dst]; return s >= 0 && s < kNumSrc; }

    void resolve() {
        const Params& p = params;
        const int voice = std::clamp(p.voice, 1, kNumVoices);
        const bool all = voice == 9;
        int mi;
        if (all) mi = std::clamp(p.modeFilter, 1, 8) - 1;
        else mi = voice <= 8 ? voice - 1 : voice - 2;
        const ModePreset& m = kModes[mi];
        R.board = m.board;
        R.waveLower = p.waveLower >= 0 ? p.waveLower : m.waveLower;
        R.waveUpper = p.waveUpper >= 0 ? p.waveUpper : m.waveUpper;
        R.sawFoot = p.sawFoot >= 0 ? p.sawFoot : m.sawFoot;
        R.rectFoot = p.rectFoot >= 0 ? p.rectFoot : m.rectFoot;
        R.lock = p.lock >= 0 ? p.lock : m.lock;
        R.finalDecay = p.finalDecay >= 0 ? p.finalDecay : m.finalDecay;
        R.artRatio = m.articulatorRatio;
        R.modeInGain = m.modeLevel;
        R.detune = all ? 0.f : m.detune;
        const VarSections& u = p.var;
        VarSections& o = R.v; o = m.v;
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

        const double ifs = 1.0 / fs;
        // Loudness contour (RC-style exponential segments). Attack never exceeds decay (manual p.21).
        const float decL = timeSec(o.decayLower, 0.02f, 12.f), decU = timeSec(o.decayUpper, 0.02f, 12.f);
        const float att = std::min(timeSec(o.attack, 0.002f, 6.f) * (o.attack > 0.05f ? 1.f : 0.f), std::max(decL, decU));
        attCoef = (float)(1.0 - std::exp(-ifs / std::max(att / 3.0, 1e-4)));
        decCoef[0] = (float)(1.0 - std::exp(-ifs / (decL / 5.0)));
        decCoef[1] = (float)(1.0 - std::exp(-ifs / (decU / 5.0)));
        dampCoef = (float)(1.0 - std::exp(-ifs / 0.006));
        sustainLvl = o.sustain / 10.f;
        dynFloor = o.kbDyn / 10.f;

        const float ca = timeSec(o.contAttack, 0.002f, 6.f), cd = timeSec(o.contDecay, 0.01f, 10.f);
        vAttCoef = (float)(1.0 - std::exp(-ifs / (ca / 3.0)));
        vDecCoef = (float)(1.0 - std::exp(-ifs / (cd / 5.0)));
        glideRate = p.extGlide > 0.05f ? (float)(48.0 / (10.0 * std::pow(p.extGlide / 10.0, 2.0)) * ifs) : 1e9f;

        for (int z = 0; z < 3; ++z) {
            static const float lo[3] = { 60.f, 300.f, 1500.f };
            resBase[z] = lo[z] * std::pow(5.f, p.resCf[z] / 10.f);
            resQ[z] = 0.5f * std::pow(40.f, p.resEmph[z] / 10.f);
            res[z].set(resBase[z], resQ[z], fs);
        }
        lfoInc[0] = lfoRateHz(o.sawFmRate) * ifs;
        lfoInc[1] = lfoRateHz(o.rectFmRate) * ifs;
        lfoInc[2] = lfoRateHz(o.rectRate) * ifs;
        lfoInc[3] = lfoRateHz(o.modRate) * ifs;
        for (int k = 0; k < kNumKeys; ++k) {
            const double f = 440.0 * std::pow(2.0, (kLowestMidi + k - 69) / 12.0);
            keys[k].artLP.setCutoff(f * R.artRatio, fs);
            keys[k].artLP2.setCutoff(f * R.artRatio * 1.5, fs);
        }
        auto gainLaw = [](float x) { return 1.5f * std::pow(std::clamp(x, 0.f, 10.f) / 10.f, 1.6f); };
        gD = gainLaw(p.gDirect); gM = gainLaw(p.gMode); gR = gainLaw(p.gRes); gV = gainLaw(p.gVcf); gX = gainLaw(p.gRing);
        for (int z = 0; z < 3; ++z) { octGain[z] = p.octBal[z] / 5.f; resG[z] = p.resGain[z] / 5.f; }

        // mods: per-sample coefficients
        followCoef = (float)(1.0 - std::exp(-ifs / 0.08));
        driftCoef = (float)(1.0 - std::exp(-ifs * 2.0 * kPi * 0.4));
        flutterCoef = (float)(1.0 - std::exp(-ifs * 2.0 * kPi * 9.0));
        humInc = 120.0 * ifs;   // full-wave rectified 60 Hz mains ripple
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

        // ---- control sources (computed first: patched CV reaches its input this sample)
        for (int j = 0; j < 4; ++j) { lfoPh[j] += lfoInc[j]; if (lfoPh[j] >= 1.0) lfoPh[j] -= 1.0; }
        const float nz = noise();
        sv[SrcNoise] = nz;
        sv[SrcLfoSawFm] = tri(lfoPh[0]); sv[SrcLfoRect] = tri(lfoPh[1]);
        sv[SrcLfoPwm] = tri(lfoPh[2]); sv[SrcLfoVcf] = tri(lfoPh[3]);
        // sample & hold: input normalled to noise, clock normalled to the VCF LFO
        {
            const double clk = jack(DstShClock, sv[SrcLfoVcf]);
            if (shPrevClk <= 0.0 && clk > 0.0) shValue = (float)jack(DstShIn, nz);
            shPrevClk = clk;
            sv[SrcSH] = shValue;
        }
        sv[SrcRibbon] = bend; sv[SrcWheel] = modWheel;

        // mono keyboard bus with Ext KB Glide
        if (monoCv < monoTarget) monoCv = std::min(monoTarget, monoCv + glideRate);
        else monoCv = std::max(monoTarget, monoCv - glideRate);
        sv[SrcKbCv] = (monoCv - 60.0) / 12.0;

        // ---- mod: master clock bend (loosened PLL loop) - slow drift + flutter
        const float clockAmt = p.modClock / 10.f;
        double clockBend = 0;
        if (clockAmt > 0) {
            drift += driftCoef * (noise() * 3.f - drift);
            flutter += flutterCoef * (noise() * 3.f - flutter);
            clockBend = clockAmt * clockAmt * (0.45 * drift + 0.12 * flutter);   // semitones
        }
        // ---- mod: starved supply - everything droops and compresses as the load rises
        const float sagAmt = p.modSag / 10.f;
        const double sagDroop = -sagAmt * 0.6 * follower;     // semitones

        // ---- modulation oscillators -> rank clocks
        const float wheel = modWheel * 7.f;
        const float sawFmDepth = std::pow(std::min(o.sawFmAmt + wheel, 10.f) / 10.f, 2.f);
        const float rectAmt = std::min(o.rectFmAmt + wheel, 10.f) / 10.f;
        const float fm1 = sv[SrcLfoSawFm] * sawFmDepth;
        const float lfoRect = (float)sv[SrcLfoRect];
        const float pwm = (float)sv[SrcLfoPwm];

        const double base = p.fineTune + bend * p.bendRange + clockBend + sagDroop;
        const bool locked = R.lock == 1;
        const double sawPitchCv = patched(DstSawPitch) ? jack(DstSawPitch, 0) * p.cvSawPitch * 1.2 : 0.0;
        const double rectPitchCv = patched(DstRectPitch) ? jack(DstRectPitch, 0) * p.cvRectPitch * 1.2 : 0.0;
        const double semis1 = base + o.rankTune + fm1 + sawPitchCv;
        double semis2, pmOffset = 0;
        if (locked) { semis2 = semis1 + rectPitchCv; pmOffset = 0.45 * rectAmt * rectAmt * lfoRect; }
        else { semis2 = base + p.beat + R.detune + lfoRect * rectAmt * rectAmt + rectPitchCv; }
        const double clk1 = std::pow(2.0, semis1 / 12.0), clk2 = std::pow(2.0, semis2 / 12.0);
        double inc1[12], inc2[12];
        const bool rectOwnClock = !locked || patched(DstRectPitch);
        for (int pc = 0; pc < 12; ++pc) {
            const double fTop = 1999360.0 / kTosDiv[pc];
            inc1[pc] = fTop * clk1 / fs; inc2[pc] = fTop * clk2 / fs;
            P[0][pc] += inc1[pc]; if (P[0][pc] >= 4096.0) P[0][pc] -= 4096.0; if (P[0][pc] < 0) P[0][pc] += 4096.0;
            if (!rectOwnClock) { P[1][pc] = P[0][pc]; inc2[pc] = inc1[pc] + (pmOffset - lastPm); }
            else { P[1][pc] += inc2[pc]; if (P[1][pc] >= 4096.0) P[1][pc] -= 4096.0; if (P[1][pc] < 0) P[1][pc] += 4096.0; }
        }
        lastPm = pmOffset;
        const double pwmCv = patched(DstPwm) ? jack(DstPwm, 0) * p.cvPwm * 0.045 : 0.0;

        // ---- mods on the key cards
        const float rot = p.modRot / 10.f;
        const float bleed = p.modBleed / 10.f;
        if (rot > 0) { crackle += 0.002f * (noise() - crackle); }

        // ---- per-key articulators
        double direct = 0, sawSum = 0, rectSum = 0, modeIn = 0, resIn = 0, vcfIn = 0;
        bool vcfGate = false;
        for (int k = 0; k < kNumKeys; ++k) {
            Key& key = keys[k];
            const bool leaking = bleed > 0.f;
            if (!key.active && !leaking) continue;
            const bool lower = k < kSplitKeys;
            float env = 0.f;
            if (key.active) {
                const float peak = dynFloor + (1.f - dynFloor) * key.vel;
                const float sus = sustainLvl * (peak + (1.f - peak) * sustainLvl);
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
                    if (key.env < 1e-5f) { key.active = false; key.env = 0; }
                }
                env = key.env;
                if (key.held && inVcfZone(k)) vcfGate = true;
            }
            // Leaky VCA: the card never fully shuts off
            env += bleed * 0.006f;
            if (env <= 0.f) continue;

            // divider rot: this key's divider is one of the bad chips (fixed per key, like real hardware)
            int octErr = 0; bool sawDead = false; float crackGate = 1.f;
            if (rot > 0) {
                const float h = hash01((uint32_t)k * 2654435761u + 17u);
                if (h < rot * 0.45f) {
                    const float kind = hash01((uint32_t)k * 40503u + 99u);
                    if (kind < 0.35f) octErr = hash01((uint32_t)k + 7u) < 0.5f ? -1 : 1;   // wrong division
                    else if (kind < 0.65f) sawDead = true;                               // missing ramp
                    else crackGate = (crackle * 40.f + hash01((uint32_t)k * 3u) - 0.5f) > 0.f ? 1.f : 0.f; // dirty contact
                }
            }

            const int midi = kLowestMidi + k;
            const int wave = lower ? R.waveLower : R.waveUpper;
            float saw = 0.f, rect = 0.f;
            if (wave != WaveRect && !sawDead) {
                const float lvl = (lower ? o.sawLevelLower : o.sawLevelUpper) / 10.f;
                const int m = std::clamp(midi + (R.sawFoot == 1 ? 12 : 0) + 12 * octErr, 0, kTopOctaveMidi + 11);
                const int pc = m % 12; const int d = std::max(0, (kTopOctaveMidi + pc - m) / 12);
                const double scale = 1.0 / (double)(1 << d);
                const double t = std::fmod(P[0][pc] * scale, 1.0); const double dt = std::max(inc1[pc] * scale, 1e-7);
                saw = lvl * (float)(2.0 * t - 1.0 - blep(t, std::min(dt, 0.5)));
            }
            if (wave != WaveSaw) {
                const float shape = (lower ? o.rectShapeLower : o.rectShapeUpper) / 100.f;
                const float amt = (lower ? o.rectAmtLower : o.rectAmtUpper) / 10.f;
                const float pw = std::clamp((float)(shape + 0.45f * amt * pwm + pwmCv), 0.03f, 0.97f);
                const int m = std::clamp(midi - (R.rectFoot == 0 ? 12 : 0) + 12 * octErr, 0, kTopOctaveMidi + 11);
                const int pc = m % 12; const int d = std::max(0, (kTopOctaveMidi + pc - m) / 12);
                const double scale = 1.0 / (double)(1 << d);
                double t = std::fmod((P[1][pc] + (rectOwnClock ? 0.0 : pmOffset)) * scale, 1.0); if (t < 0) t += 1.0;
                const double dt = std::min(std::max(std::fabs(inc2[pc]) * scale, 1e-7), 0.5);
                double t2 = t + 1.0 - pw; if (t2 >= 1.0) t2 -= 1.0;
                const float naive = t < pw ? 1.f : -1.f;
                rect = 0.8f * (naive + blep(t, dt) - blep(t2, dt));
            }
            const float og = octGain[k < 24 ? 0 : (k < 48 ? 1 : 2)] * env * crackGate;
            const float v = (saw + rect) * og;
            direct += v; sawSum += saw * og; rectSum += rect * og;
            modeIn += key.artLP2.process(key.artLP.process(v));
            if (p.resOn && inZone(k, p.resZone)) resIn += v;
            if (p.vcfOn && inVcfZone(k)) vcfIn += v;
        }
        const double kOut = 0.07;
        direct *= kOut; sawSum *= kOut; rectSum *= kOut; modeIn *= kOut; resIn *= kOut; vcfIn *= kOut;

        // starved supply: compress the load and add rectifier hum
        follower += followCoef * ((float)std::min(1.0, std::fabs(direct) * 4.0) - follower);
        sv[SrcFollower] = follower;
        if (sagAmt > 0) {
            const double squash = 1.0 / (1.0 + sagAmt * 2.5 * follower);
            direct *= squash; sawSum *= squash; rectSum *= squash; modeIn *= squash; resIn *= squash; vcfIn *= squash;
            humPh += humInc; if (humPh >= 1.0) humPh -= 1.0;
            const double hum = sagAmt * 0.004 * (1.0 + 3.0 * follower) * (std::fabs(std::sin(kPi * humPh)) - 0.637);
            direct += hum; vcfIn += hum; resIn += hum;
        }
        sv[SrcGate] = vcfGate ? 1.0 : 0.0;

        // ---- VCF contour generator (keyboard gate, or the TRIG jack)
        bool gate = vcfGate;
        if (patched(DstContourTrig)) {
            gate = jack(DstContourTrig, 0) > 0.25;
            if (gate && !trigPrev) vcfStage = 1;
            trigPrev = gate;
        }
        if (!gate) vcfStage = 3;
        else if (vcfStage == 0 || vcfStage == 3) { if (!anyVcfHeldPrev) vcfStage = 1; }
        anyVcfHeldPrev = gate;
        const float cSus = o.contSustain / 10.f;
        if (vcfStage == 1) { vcfEnv += vAttCoef * (1.08f - vcfEnv); if (vcfEnv >= 1.f) { vcfEnv = 1.f; vcfStage = 2; } }
        else if (vcfStage == 2) vcfEnv += vDecCoef * (cSus - vcfEnv);
        else vcfEnv += vDecCoef * (0.f - vcfEnv);
        sv[SrcContour] = vcfEnv;

        // ---- outputs that are audio sources for other jacks are written below; reads of them
        //      above this point see last sample's value (one-sample patch delay).
        sv[SrcDirect] = direct; sv[SrcSawSum] = sawSum; sv[SrcRectSum] = rectSum;

        // ---- VCF
        const double cvOct = o.cutoff
                           + (o.kb / 10.0) * (monoCv - 60.0) / 12.0
                           + (o.contAmt / 10.0) * 8.0 * vcfEnv
                           + (o.modAmt / 10.0) * 3.0 * sv[SrcLfoVcf]
                           + (o.sh / 10.0) * 3.0 * shValue
                           + (patched(DstVcfCv) ? jack(DstVcfCv, 0) * p.cvVcf * 0.5 : 0.0);
        const double fc = 20.0 * std::pow(2.0, std::clamp(cvOct, -2.0, 12.0));
        double vIn = jack(DstVcfIn, vcfIn);
        vIn += (p.modFeedback / 10.0) * 2.2 * prevMix;                        // Minimoog feedback loop mod
        const double drive = 1.0 + 2.5 * (p.modDrive / 10.0);                  // hot input stage
        if (p.modSelfOsc) vIn += 1e-4 * nz;                                    // a little hiss to start it ringing
        double emph = o.emph / 10.0 + (patched(DstEmphCv) ? jack(DstEmphCv, 0) * p.cvEmph * 0.1 : 0.0);
        emph = std::clamp(emph, 0.0, 1.0);
        const double vcfOut = vcf.process(dcV.process(vIn * drive, 0.9995), fc, emph, p.modSelfOsc ? 4.6 : 3.85)
                              / (1.0 + 0.45 * (drive - 1.0));
        sv[SrcVcf] = vcfOut;

        // ---- Resonators
        if (patched(DstResCv)) {
            const double mult = std::pow(2.0, jack(DstResCv, 0) * p.cvRes * 0.3);
            for (int z = 0; z < 3; ++z) res[z].set(resBase[z] * mult, resQ[z], fs);
        }
        double resOut = 0;
        const double rIn = dcR.process(jack(DstResIn, resIn), 0.9995);
        for (int z = 0; z < 3; ++z) resOut += resG[z] * res[z].process(rIn, p.passMode);
        sv[SrcRes] = resOut;

        // ---- Mode filter board, with the op-amp gain hot-rod
        double modeOut = modeFilter.process(R.board, jack(DstModeIn, modeIn) * R.modeInGain) * 2.0;
        if (p.modRail > 0) {
            const double g = 1.0 + 6.0 * (p.modRail / 10.0);
            const double x = modeOut * g;
            // 1458 into its rails: harder clip on the negative swing, like a worn output stage
            modeOut = (x > 0 ? std::tanh(x * 1.1) : std::tanh(x * 1.6) / 1.2) / std::sqrt(g) * 1.4;
        }
        sv[SrcMode] = modeOut;

        // ---- Ring modulator (A normalled to the saw rank, B to the rect rank)
        const double ring = 6.0 * jack(DstRingA, sawSum) * jack(DstRingB, rectSum);
        sv[SrcRing] = ring;

        const double dir = dcD.process(direct, 0.9995);
        double mix = gD * dir + gM * modeOut + gR * resOut + gV * vcfOut + gX * dcX.process(ring, 0.9995);
        sv[SrcMix] = mix;
        prevMix = std::tanh(mix);
        const double amp = patched(DstAmp) ? std::max(0.0, 1.0 + jack(DstAmp, 0) * p.cvAmp * 0.1) : 1.0;
        mix *= amp * p.master * (0.35 + 0.65 * swell);
        // output Sum & Drive amp (A20B): gentle op-amp style soft limiting
        return std::tanh(mix * 0.8) / 0.8;
    }

    float noise() { rng = rng * 1664525u + 1013904223u; return (float)((rng >> 8) * (1.0 / 8388608.0) - 1.0); }

    double fs = 48000.0;
    Key keys[kNumKeys]{};
    double P[2][12] = {};
    double lastPm = 0;
    double lfoPh[4] = {}, lfoInc[4] = {};
    double sv[kNumSrc] = {};
    float shValue = 0; double shPrevClk = 0;
    uint32_t rng = 22222u;
    float bend = 0, modWheel = 0, swell = 1;
    bool sustainPedal = false, trigPrev = false;

    float attCoef = 0.1f, decCoef[2] = {0.001f, 0.001f}, dampCoef = 0.01f, sustainLvl = 1, dynFloor = 0;
    float vAttCoef = 0.01f, vDecCoef = 0.001f, vcfEnv = 0; int vcfStage = 0; bool anyVcfHeldPrev = false;
    float monoCv = 60, monoTarget = 60, glideRate = 1e9f;
    float gD = 0, gM = 1, gR = 0, gV = 0, gX = 0, octGain[3] = {1, 1, 1}, resG[3] = {1, 1, 1};
    float resBase[3] = {100, 500, 2500}, resQ[3] = {1, 1, 1};

    // mod state
    float follower = 0, followCoef = 0.001f, drift = 0, flutter = 0, driftCoef = 0, flutterCoef = 0, crackle = 0;
    double humPh = 0, humInc = 0, prevMix = 0;

    ModeFilter modeFilter;
    SVF res[3];
    LadderVCF vcf;
    DCBlock dcD, dcR, dcV, dcX;
};

} // namespace poly
