#pragma once
#include <algorithm>
#include <cmath>
#include <vector>
#include "Program.h"
// The analog side: the output stage of each voice card (Fig. 29 of the service
// manual) and the audio board AF 21 (Fig. 31b) with its filter, distortion,
// noise, WersiVoice-type ensemble and output amplifiers. Signals are in volts.
// Component values are from the drawings unless a comment says otherwise.
namespace ex20 {

constexpr double kPi = 3.14159265358979323846;

// One-pole low pass, trapezoidal.
struct Pole {
    float g = 1, z = 0;
    void hz(double f, double fs) { const double t = std::tan(kPi * std::min(f, fs * 0.45) / fs); g = (float) (t / (1 + t)); }
    void rc(double r, double c, double fs) { hz(1.0 / (2 * kPi * r * c), fs); }
    float lp(float x) { const float v = (x - z) * g, y = v + z; z = y + v; return y; }
    float hp(float x) { return x - lp(x); }
    void reset() { z = 0; }
};

// Multiple-feedback low pass: r1 in, r2 feedback, r3 to the op-amp, c1 to ground, c2 feedback.
struct Mfb {
    double b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0, s1 = 0, s2 = 0;
    void set(double r1, double r2, double r3, double c1, double c2, double fs) {
        const double w2 = 1 / (r2 * r3 * c1 * c2), d = (1 / r1 + 1 / r2 + 1 / r3) / c1, k = r2 / r1 * w2;
        const double w0 = std::sqrt(w2), c = w0 / std::tan(std::min(w0 / (2 * fs), 1.45));
        const double n = c * c + d * c + w2;
        b0 = b2 = k / n; b1 = 2 * b0; a1 = 2 * (w2 - c * c) / n; a2 = (c * c - d * c + w2) / n;
    }
    float run(float x) { // the inversion is left to the caller
        const double y = b0 * x + s1; s1 = b1 * x - a1 * y + s2; s2 = b2 * x - a2 * y; return (float) y;
    }
    void reset() { s1 = s2 = 0; }
};

// Two-pole follower that smooths each held control voltage: 330k, 330k, 22n and c.
struct ControlSmoother {
    double s1 = 0, s2 = 0, w0 = 0, damp = 0, h = 0;
    void set(double c, double fs) { w0 = 1 / (330e3 * std::sqrt(22e-9 * c)); damp = 2 / (330e3 * 22e-9); h = 1 / fs; }
    float run(double in) { // slow against the sample rate, so plain integration is exact enough
        s2 += h * (w0 * w0 * (in - s1) - damp * s2); s1 += h * s2; return (float) s1;
    }
    void reset(double v = 0) { s1 = v; s2 = 0; }
};

// Band-limited steps for the converters, whose clock follows the note and not our sample rate.
struct StepTable {
    static constexpr int kHalf = 8, kPhases = 64;
    float t[kPhases + 1][2 * kHalf];
    StepTable() {
        constexpr int N = 2 * kHalf * kPhases; std::vector<double> h(N + 1), c(N + 1); double sum = 0;
        for (int i = 0; i <= N; ++i) {
            const double x = (double) (i - N / 2) / kPhases, w = 0.42 + 0.5 * std::cos(kPi * x / kHalf) + 0.08 * std::cos(2 * kPi * x / kHalf);
            h[(size_t) i] = (std::abs(x) < 1e-9 ? 0.9 : std::sin(kPi * 0.9 * x) / (kPi * x)) * w; sum += h[(size_t) i]; c[(size_t) i] = sum;
        }
        for (int p = 0; p <= kPhases; ++p) for (int k = 0; k < 2 * kHalf; ++k) {
            const int i = std::min(N, k * kPhases + p); t[p][k] = (float) (c[(size_t) i] / sum) ;
        }
    }
    static const StepTable& get() { static const StepTable s; return s; }
};

// A staircase signal built from steps at any moment in time. Output lags by kHalf samples.
class Staircase {
public:
    void step(double samplesFromNow, float delta) { // 0..1, inside the coming sample
        const auto& T = StepTable::get();
        const int p = std::clamp((int) std::lround((1.0 - samplesFromNow) * StepTable::kPhases), 0, StepTable::kPhases);
        for (int k = 0; k < 2 * StepTable::kHalf; ++k) buf[(pos + k) & 31] += delta * (T.t[p][k] - (k ? T.t[p][k - 1] : 0.f));
    }
    float next() { level += buf[pos]; buf[pos] = 0; pos = (pos + 1) & 31; return level; }
    void reset() { std::fill(std::begin(buf), std::end(buf), 0.f); level = 0; pos = 0; }
private:
    float buf[32] {}; int pos = 0; float level = 0;
};

// Output stage of one voice.
struct VoiceStage {
    static constexpr double kFull = 5.0;      // volts at full envelope; the scale is not printed on the drawings
    Staircase stair; Pole dac, couple, tone, bright; double env = 0, target = 0, h = 0; bool isBright = false;
    void prepare(double fs) {
        h = 1 / fs; dac.rc(15e3, 1e-9, fs); couple.rc(5e3, 2.2e-6, fs);
        tone.rc(47e3, 51.7e-9, fs); bright.rc(5.94e3, 4.7e-9, fs);
    }
    void reset() { stair.reset(); dac.reset(); couple.reset(); tone.reset(); bright.reset(); env = target = 0; }
    float run() {
        // 1k and 2.2uF, with a pair of diodes across the resistor that hurry large jumps
        const double d = target - env, over = std::abs(d);
        double rate = 1 / 1e3; if (over > 0.35) rate += 2 * 4e-9 * std::sinh(std::min(over, 0.75) / 0.0475) / over;
        env += d * (1 - std::exp(-h * rate / 2.2e-6));
        const float x = couple.hp(dac.lp(stair.next() * (float) (env / 15e3 * 5e3))); // open-circuit volts behind 5k
        return isBright ? bright.lp(x) * (5.94f / 5.f) : tone.lp(x) * (47.f / 5.f);
    }
    bool silent() const { return env < 1e-5 && target == 0; }
};

// SSM 2045. The data sheet could not be found, so the inside is inferred: the
// four capacitors (10n, 3.3n, 10n, 680p) form two equal-resistor sections. Read
// that way they give a flat response with a steep edge, which is a good sign.
// Resonance is taken as feedback from the last output to the input, with
// oscillation at 6 V on the Q line, as the test-point table says.
struct Filter2045 {
    static constexpr double kQ1 = 0.8704, kQ2 = 1.9174, kRatio = 2.2028; // from the capacitor ratios
    static constexpr float kLimit = 0.30f;                             // input stage, volts at the output
    double a1 = 0, a2 = 0, b1 = 0, b2 = 0, fs = 96000, lastHz = -1, g1 = 0, g2 = 0, d1 = 0, d2 = 0; float k = 0;
    float two = 0, four = 0;
    static double oscillationGain() {                                  // feedback needed where the phase has turned by 180 degrees
        double lo = 0.5, hi = 3; for (int i = 0; i < 50; ++i) { const double m = (lo + hi) / 2; (phase(m) < kPi ? lo : hi) = m; } const double w = lo;
        return 1 / (mag(w, 1, kQ1) * mag(w, kRatio, kQ2));
    }
    static double mag(double w, double w0, double q) { const double r = w / w0; return 1 / std::hypot(1 - r * r, r / q); }
    static double phase(double w) { auto p = [w](double w0, double q) { const double r = w / w0; return std::atan2(r / q, 1 - r * r); }; return p(1, kQ1) + p(kRatio, kQ2); }
    void prepare(double rate) { fs = rate; lastHz = -1; reset(); }
    void reset() { a1 = a2 = b1 = b2 = 0; two = four = 0; }
    void set(double hz, float feedback) {
        k = feedback; if (std::abs(hz - lastHz) < lastHz * 1e-5) return; lastHz = hz;
        // the pair of sections puts the edge near 1.5 times the first section's frequency
        const double f1 = hz / 1.5;
        g1 = std::tan(kPi * std::min(f1, fs * 0.2) / fs); g2 = std::tan(kPi * std::min(f1 * kRatio, fs * 0.45) / fs);
        d1 = 1 / (1 + g1 / kQ1 + g1 * g1); d2 = 1 / (1 + g2 / kQ2 + g2 * g2);
    }
    static float soft(float x) { return kLimit * std::tanh(x / kLimit); }
    void run(float x) {
        auto low = [](double u, double g, double q, double d, double s1, double s2) { return ((u * g + s1) * g + s2 * (1 + g / q)) * d; };
        // answer of the whole chain to its input: y = G u + S
        const double S1 = low(0, g1, kQ1, d1, a1, a2), G1 = g1 * g1 * d1, S = low(S1, g2, kQ2, d2, b1, b2), G = G1 * g2 * g2 * d2;
        const double y = (G * x + S) / (1 + k * G);
        const double u = soft((float) (x - k * y));
        tick(u, g1, kQ1, d1, a1, a2, two); tick(two, g2, kQ2, d2, b1, b2, four);
    }
private:
    static void tick(double u, double g, double q, double d, double& s1, double& s2, float& out) {
        const double hp = (u - (1 / q + g) * s1 - s2) * d, v1 = g * hp, bp = v1 + s1; s1 = bp + v1;
        const double v2 = g * bp, lp = v2 + s2; s2 = lp + v2; out = (float) lp;
    }
};

// One bucket-brigade chip (MN 3004, 512 stages) with its own clock.
struct Bucket {
    std::vector<float> x, f; int w = 0, mask = 0; double rd = 0, fs = 96000; Pole in, out; float control = 0; double cs = 0, cg = 0;
    void prepare(double rate) {
        fs = rate; int n = 1; while (n < rate * 0.05) n <<= 1; x.assign((size_t) n, 0.f); f.assign((size_t) n, 40000.f); mask = n - 1; w = 0; rd = -1;
        in.rc(909.1 * 10, 1e-9, rate); out.rc(5e3, 680e-12, rate); cg = 1 - std::exp(-1 / (rate * 220e3 * 220e-9));
    }
    static double clockHz(double volts) { // 4046 with 470p, 10k and 220k on a 14 V supply
        const double c = 470e-12 + 32e-12, low = 1 / (220e3 * c), span = 1 / (10e3 * c);
        return low + span * std::clamp((volts - 0.8) / 12.4, 0.0, 1.0);
    }
    float run(float input, float volts) {
        if (rd < 0) { cs = volts; std::fill(f.begin(), f.end(), (float) clockHz(cs)); }
        cs += (volts - cs) * cg; const float hz = (float) clockHz(cs);
        x[(size_t) w] = in.lp(input); f[(size_t) w] = hz;
        if (rd < 0) rd = mask + 1 + w - 256.0 / hz * fs;             // two clock phases a stage: 256 periods
        // a sample leaves after 256 clock periods, so the reading point moves at the ratio of the two clocks
        const int i = (int) rd; const float fr = (float) (rd - i);
        const float y0 = x[(size_t) ((i - 1) & mask)], y1 = x[(size_t) (i & mask)], y2 = x[(size_t) ((i + 1) & mask)], y3 = x[(size_t) ((i + 2) & mask)];
        const float c1 = 0.5f * (y2 - y0), c2 = y0 - 2.5f * y1 + 2 * y2 - 0.5f * y3, c3 = 0.5f * (y3 - y0) + 1.5f * (y1 - y2);
        const float y = ((c3 * fr + c2) * fr + c1) * fr + y1;
        rd += hz / f[(size_t) (i & mask)]; if (rd >= 2.0 * (mask + 1)) rd -= mask + 1;
        while (rd < mask + 1) rd += mask + 1;
        w = (w + 1) & mask;
        return out.lp(2.6f * std::tanh(y / 2.6f));                  // about 1.8 V rms is all the chip takes
    }
    void reset() { std::fill(x.begin(), x.end(), 0.f); rd = -1; in.reset(); out.reset(); }
};

struct BoardControls {
    // switches, latches 7 and 8 of the drawing
    bool vcfLeft = true, vcfRight = true, vcfToEnsemble = false, fourPole = false, noise = false, distortion = false;
    bool wetLeft = true, wetRight = true, flat = false, deep = false;
    bool centred = false;         // not on the instrument: equal ensemble level left and right
    // held control voltages 0..10 V
    double cutoff = 10, q = 0, dist = 0, noiseLevel = 0, delay[3] = { 5, 5, 5 };
};

class AudioBoard {
public:
    struct Out { float l, r; };
    void prepare(double rate) {
        fs = rate;
        for (auto* p : { &busL, &busR, &busW }) p->rc(2.2e3, 4.7e-9, fs);
        busF.rc(1e3, 4.7e-9, fs);
        inL.rc(47e3, 330e-9, fs); inR.rc(47e3, 330e-9, fs);
        distHp.rc(1e3, 2.2e-6, fs); distLp.rc(220e3, 47e-12, fs); noiseHp.rc(220e3 + 2.2e3, 220e-12, fs);
        ensIn.rc(100e3, 330e-9, fs); fbHp.rc(1e5, 2.2e-9, fs); rectIn.hz(3.0, fs);
        cap1.rc(10e3, 1e-6, fs); cap2.rc(10e3, 1e-6, fs); sumHp.rc(3.3e3, 330e-9, fs); sumLp.rc(15e3, 220e-12, fs);
        lp1.set(22e3, 22e3, 22e3, 1e-9, 330e-12, fs); lp2.set(10e3, 10e3, 5.6e3, 2.2e-9, 1e-9, fs); lp3.set(3.3e3, 3.3e3, 4.7e3, 6.8e-9, 1e-9, fs);
        for (auto& b : bbd) b.prepare(fs);
        for (auto& s : sDelay) s.set(22e-9, fs);
        for (auto* s : { &sCut, &sQ, &sDist, &sNoise }) s->set(6.8e-9, fs);
        sCut.reset(10); for (auto& s : sDelay) s.reset(5);
        vcf.prepare(fs); outHpL.hz(3, fs); outHpR.hz(3, fs); kOsc = (float) Filter2045::oscillationGain();
        reset();
    }
    void reset() {
        for (auto* p : { &busL, &busR, &busW, &busF, &inL, &inR, &distHp, &distLp, &noiseHp, &ensIn, &fbHp, &rectIn, &cap1, &cap2, &sumHp, &sumLp, &outHpL, &outHpR }) p->reset();
        lp1.reset(); lp2.reset(); lp3.reset(); for (auto& b : bbd) b.reset(); vcf.reset(); wetOut = 0;
    }
    // Currents of the four card buses, in volts through 1k.
    Out run(float l, float r, float f, float w, const BoardControls& c) {
        const float L = busL.lp(l) * 2.2f, R = busR.lp(r) * 2.2f, F = busF.lp(f), W = busW.lp(w) * 2.2f;

        // ---- filter, with distortion or the direct path in front, and noise
        const float vCut = sCut.run(c.cutoff), vQ = sQ.run(c.q), vDist = sDist.run(c.dist), vNoise = sNoise.run(c.noiseLevel);
        float x;
        if (c.distortion) {
            const float a = std::clamp(distLp.lp(distHp.hp(F) * 220.f), -12.5f, 12.5f);
            x = -diodes(a) * vDist * 0.024f;                       // scaled to the 1 V level given for the distortion output
        } else x = F * kDirect;
        if (c.noise) x += noiseHp.hp(vNoise * noiseBit()) * kDirect * 27.f / 220.f;
        vcf.set(cutoffHz(vCut), kOsc * std::max(0.f, vQ - 0.15f) / 5.85f);
        vcf.run(x + 1e-6f * (noiseWord & 1 ? 1.f : -1.f));
        const float fOut = -(c.fourPole ? vcf.four : vcf.two) * 8.39f;

        // ---- ensemble: compressor, three delay lines, expander
        const float toEns = c.vcfToEnsemble ? fOut * 0.4f : 0.f;     // 3.3k and 3.3k with what hangs on them
        float in = ensIn.hp(W + toEns * (100.f / 33.f)) ;
        if (c.deep) in += fbHp.hp(wetOut * 0.5f);
        const float comp = compress(in);
        const float d = lp1.run(comp);
        float s = 0; for (int i = 0; i < 3; ++i) s += bbd[i].run(d, sDelay[i].run(c.delay[i]));
        s = -sumLp.lp(sumHp.hp(s * 1.5f)); s = lp3.run(lp2.run(s));
        // The expander takes its level from the compressor's output, before the delay
        // lines, so the ensemble neither pumps nor squares its own beating.
        const float e = s * 20.f / 53.f, lev = cap2.lp(std::abs(comp));
        wetOut = std::clamp(-5.f * e * lev / 0.70f * 1.79f * kBucketLoss, -12.f, 12.f);

        // ---- dry line of the ensemble: grounded unless "flat" is on
        const float gW = 1 / 15.f, gL = 1 / 22.f, gR = 1 / 15.f, gV = 1 / 7.8f;
        const float dry = c.flat ? (W * gW + toEns * gV) / (gW + gL + gR + gV) : 0.f;
        // wet: 2.2k source, each switch adds 2.2k to ground and its summing resistor
        float g = 0; if (c.wetLeft) g += 1 / 2.2f + 1 / 22.f; if (c.wetRight) g += 1 / 2.2f + 1 / 12.f; if (c.flat) g += 1 / 2.2f;
        const float wet = wetOut * (1 / 2.2f) / (1 / 2.2f + g);
        float gf = 0; if (c.vcfLeft) gf += 1 / 2.2f + 1 / 22.f; if (c.vcfRight) gf += 1 / 2.2f + 1 / 22.f;
        const float flt = fOut * (1 / 2.2f) / (1 / 2.2f + gf);

        const float sumL = -22.f * (inL.hp(L) / 47.f + (c.vcfLeft ? flt / 22.f : 0.f) + (c.wetLeft ? wet / 22.f : 0.f) + dry / 22.f);
        const float sumR = -22.f * (inR.hp(R) / 47.f + (c.vcfRight ? flt / 22.f : 0.f) + (c.wetRight ? wet / (c.centred ? 22.f : 12.f) : 0.f));
        // the dry line reaches the right channel after its summing stage, so it arrives in opposite phase
        const float oL = sumL, oR = sumR + dry * 33.f / 15.f;
        return { outHpL.hp(oL), outHpR.hp(oR) };
    }
    static double cutoffHz(double v) { return 20.0 * std::pow(2.0, v * 409.0 / 420.0); } // 42 steps an octave, 10 V is step 409

private:
    static constexpr float kBucketLoss = 0.55f; // set so that TP 16 reads like TP 20, as the table says
    static constexpr float kDirect = 0.24f;  // filter input volts per volt at TP 19, from the levels in the test-point table
    double fs = 96000; float kOsc = 1, wetOut = 0, clip = 0;
    Pole busL, busR, busW, busF, inL, inR, distHp, distLp, noiseHp, ensIn, fbHp, rectIn, cap1, cap2, sumHp, sumLp, outHpL, outHpR;
    Mfb lp1, lp2, lp3; Bucket bbd[3]; ControlSmoother sDelay[3], sCut, sQ, sDist, sNoise; Filter2045 vcf;
    u32 noiseWord = 0x1ffff; double noisePhase = 0; float noiseVal = 0;

    // 10k into a silicon diode one way, germanium and silicon the other way.
    float diodes(float in) {
        double v = clip;
        for (int i = 0; i < 6; ++i) {
            const double s = 4e-9, n = 0.0475, ge = 1.5e-6, ng = 0.034;
            const double e1 = std::exp(std::clamp(v / n, -20.0, 20.0)), e2 = std::exp(std::clamp(-v / n, -20.0, 20.0)), e3 = std::exp(std::clamp(-v / ng, -20.0, 20.0));
            const double f = (v - in) / 10e3 + s * (e1 - e2) - ge * (e3 - 1), d = 1 / 10e3 + s / n * (e1 + e2) + ge / ng * e3;
            v -= std::clamp(f / d, -0.12, 0.12);
        }
        return clip = (float) v;
    }
    // MN 5837: 17-stage shift register, about 80 kHz.
    float noiseBit() {
        const double inc = 80e3 / fs; double left = 1, acc = 0;
        while (left > 0) {
            const double t = std::min(left, (1 - noisePhase) / inc); acc += t * noiseVal; noisePhase += t * inc; left -= t;
            if (noisePhase >= 1 - 1e-9) { noisePhase = 0; const u32 b = (noiseWord >> 16 ^ noiseWord >> 13) & 1; noiseWord = (noiseWord << 1 | b) & 0x1ffff; noiseVal = (float) b; }
        }
        return (float) acc;
    }
    // Half of an NE 571 with 100k in front instead of its own 20k.
    float compress(float in) {
        const float lev = std::max(cap1.z, 0.004f), y = std::clamp(-in / 5.f * 0.70f / lev, -6.f, 6.f);
        cap1.lp(std::abs(rectIn.hp(y))); return y;
    }
};
}
