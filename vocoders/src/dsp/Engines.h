// The two instruments. External signals: digital full scale = 10 V.
#pragma once
#include <atomic>
#include "Ensemble.h"
#include "ToneGenerator.h"
#include "Vocoder.h"

namespace voc {

// Every source can feed the voice side (modulator) and the shaped side (carrier) in any mix.
enum Source { kIn1L, kIn1R, kIn2L, kIn2R, kOsc, kStrings, kHuman, kOrgan, kNoise, kNumSynthSources, kNumRackSources = 6 };
enum RackSource { kRMainL, kRMainR, kRSideL, kRSideR, kRTone, kRNoise };

struct SynthParams {
    // stock panel, 0..1 slider positions
    bool strLower = false, strUpper = false, hvMale8L = false, hvMale4L = false, hvMale8U = false, hvFemale4U = false, hvEnsemble = true;
    bool vocLower = true, vocUpper = true, vocEnsemble = true, hold = false;
    double strTone = .7, strAttack = 0, release = .3, hvAttack = .2, vocTone = 1, micLevel = .5;
    double vibRate = .4, vibDelay = .2, vibDepth = .3, balDirect = 0, balHuman = .9, balStrings = .9, balVocoder = .55, volume = .7, tune = 0;
    int pitchMode = 1; double pitchSet = .3, pitchTime = .3, pitchShift = 0;     // 0 auto, 1 off, 2 manual
    // added
    double fader[11] = {1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1};
    bool organLower = false, organUpper = false; OrganParams organ; double balOrgan = .7; int organMode = 2;
    double mod[kNumSynthSources] = {.5, .5, 0, 0, 0, 0, 0, 0, 0}, car[kNumSynthSources] = {0, 0, 0, 0, 1, 0, 0, 0, 0};
    int bandShift = 0; double bendRange = 2;
};

struct RackParams {
    double fader[11] = {1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1};
    double micLevel = .5, carLevel = .5, harmonics = 0, balance = 1, volume = .7; bool guitar = false, ensemble = true, hold = false, direct = false;
    double mod[kNumRackSources] = {.5, .5, 0, 0, 0, 0}, car[kNumRackSources] = {0, 0, .5, .5, 0, 0};
    int toneRoot = 45, toneChord = 0; double tune = 0; int bandShift = 0;
};

struct Meters { std::atomic<float> mic{0}, car{0}; std::atomic<float> band[kBands]; Meters() { for (auto& b : band) b = 0; } };

class Smooth { public: void prepare(double fs) { a = onePoleCoef(0.008, fs); first = true; } double to(double t) { if (first) { v = t; first = false; } return v += (t - v) * a; } private: double a = 1, v = 0; bool first = true; };

inline double levelGain(double x) { return x <= 0 ? 0 : 4.0 * x * x; }                 // 0.5 = unity, 1 = +12 dB
inline double micGain(double x) { return x <= 0 ? 0 : std::pow(10.0, (x * 40 - 20) / 20); } // -20..+20 dB

class SynthEngine {
public:
    SynthParams p; Meters meters;
    static constexpr int kIns = 4;

    void prepare(double hostFs) {
        over = hostFs < 80000; fs = over ? hostFs * 2 : hostFs;
        tone.prepare(fs); vocoder.prepare(vp330Model(), false, fs); ens.prepare(fs);
        buildStrings(); buildHuman();
        for (auto& h : up) h.reset();
        for (auto& h : dn) h.reset();
        for (auto& s : sm) s.prepare(fs);
        for (auto& s : fad) s.prepare(fs);
        for (auto& s : drw) s.prepare(fs);
        pitchSm.prepare(fs / 16);
        vocTone.reset(); strTone.reset(); strV = hvV = -15; c17 = -6.75; strC = hvC = 0; vibP = 0; vibT = 0; pitchHold = 0; pitchE = 0;
        strToneSet = vocToneSet = -1; wheel = modWheel = 0; dc.setLow(5, fs); dc.reset(); dc2.setLow(5, fs); dc2.reset(); mMic = mCar = 0;
    }
    int latency() const { return over ? Halfband::latency2x : 0; }
    void noteOn(int n) { if (tone.noteOn(n)) gateRise(); }
    void noteOff(int n) { tone.noteOff(n); }
    void allOff() { tone.allOff(); }
    void setWheel(double w) { wheel = w; }
    void setMod(double m) { modWheel = m; }

    // in: 4 host-rate channels (nullptr allowed); out: stereo
    void process(const float* const* in, float* l, float* r, int n) {
        update();
        for (int i = 0; i < n; ++i) {
            double a[kIns], b[kIns];
            for (int c = 0; c < kIns; ++c) { const double x = in[c] ? 10.0 * in[c][i] : 0; if (over) up[c].up(x, a[c], b[c]); else a[c] = x; }
            double l0, r0, l1, r1; tick(a, l0, r0);
            if (over) { tick(b, l1, r1); l0 = dn[0].down(l0, l1); r0 = dn[1].down(r0, r1); }
            l[i] = (float)l0; r[i] = (float)r0;
        }
        publish(meters, vocoder, mMic, mCar);
    }
    static void publish(Meters& m, const Vocoder& v, double& mic, double& car) {
        m.mic = (float)mic; m.car = (float)car; mic *= 0.8; car *= 0.8;
        for (int i = 0; i < kBands; ++i) m.band[i] = (float)clampd(v.cv[i] * 0.1, 0, 1);
    }
    const Vocoder& voc() const { return vocoder; }

private:
    void gateRise() {
        strV = -15;                                             // Q24 empties C16
        hvV = -15; c17 = 15;                                    // Q25/Q27: the choir opens fully, then settles
        vibT = 0; pitchHold = 0.011 * fs; pitchE = 1.377;
    }
    void buildStrings() {
        strNet.clear();                                         // HVH105: two 22 k mixers into the BA662's treble-lift network
        strNet.R(1, 2, 11e3); strNet.R(2, 0, 100e3); strNet.C(2, 0, .001e-6); strNet.C(2, 3, .022e-6);
        strNet.R(3, 4, 47e3); strNet.C(3, 4, .0047e-6); strNet.R(4, 5, 10e3); strNet.R(5, 0, 470);
        strNet.prepare(fs, 5); strNet.reset();
    }
    void buildHuman() {
        static const double c[7] = {.056, .047, .018, .012, .0082, .0039, .0033};
        for (int i = 0; i < 7; ++i) { h1[i].set(68e3, 1.2e3, 220e3, c[i] * 1e-6, fs); h2[i].set(27e3, 1e3, 180e3, c[i] * 1e-6, fs); h1[i].reset(); h2[i].reset(); }
    }
    void update() {
        tone.setRelease(p.release);
        if (p.strTone != strToneSet) { strToneSet = p.strTone; strTone.set(10e3, 10 + 10e3 * p.strTone, .022e-6, fs); }
        if (p.vocTone != vocToneSet) { vocToneSet = p.vocTone; vocTone.set(5e3, 10 + 10e3 * taperA(p.vocTone), .056e-6, fs); }
        const double rate = 4.545 * std::pow(11500.0 / (1500 + 10000 * taperA(1 - p.vibRate)), 0.4386);
        vibInc = rate / fs;
        vibWait = 0.7 * p.vibDelay * fs; vibRise = std::max(0.03, 1.5 * p.vibDelay) * fs;
        strInc = 2.1 / (1e3 + 1e6 * taperA(p.strAttack)) / 1e-6 / fs;          // constant current into 1 uF, volts per sample
        hvInc = 1.35 / (2.2e3 + 100e3 * taperA(p.hvAttack)) / 1e-6 / fs;
        c17k = std::exp(-1.0 / (4.7e-6 * par(180e3, 220e3) * fs));
        pitchK = std::exp(-1.0 / (1e-6 * (2.2e3 + 500e3 * taperA(p.pitchTime)) * fs));
        envLp = onePoleCoef(15e3 * .1e-6, fs);
        organOn = p.organLower || p.organUpper || p.mod[kOrgan] > 0 || p.car[kOrgan] > 0;
    }
    void tick(const double* in, double& l, double& r) {
        // pitch shift (OPH107): only ever bends down
        double down = 0; const double range = 14.0 * p.pitchSet;
        if (p.pitchMode == 0) { if (pitchHold > 0) pitchHold -= 1; else pitchE *= pitchK; down = std::min(1.0, pitchE) * range; }
        else if (p.pitchMode == 2) down = p.pitchShift * range;
        if (++pc >= 16) { pc = 0; tone.setPitch(pitchSm.to(p.tune * 0.01 + wheel * p.bendRange - down)); }

        OrganParams op = p.organ;
        for (int i = 0; i < 6; ++i) op.draw[i] = drw[i].to(op.draw[i]);
        op.bright = drw[6].to(op.bright);
        const ToneBuses t = tone.process(op, organOn);
        const double organ = organOn ? 0.35 * t.organ : 0;

        // strings
        strV = std::min(0.6, strV + strInc); strC += (std::max(0.0, strV + 13.8) - strC) * envLp;
        auto tab = [&](int i, bool on) { return sm[40 + i].to(on ? 1.0 : 0.0); };     // FET switches, softly ramped
        const double sIn = strNet.process(0.5 * (tab(0, p.strUpper) * t.u4 + tab(1, p.strLower) * t.l4));
        const double strings = strTone.process(clampd(ota(sIn, strC / 70e3, 68e3), -kRail, kRail));

        // human voice: seven formant filters, fed through the resistor matrix R100-R115
        c17 = -6.75 + (c17 + 6.75) * c17k;
        hvV = std::min(std::min(13.3, c17 + 1.2), hvV + hvInc);
        hvC += (std::max(0.0, hvV + 13.8) - hvC) * envLp;
        const double f4 = tab(2, p.hvFemale4U) * t.u4, m8u = tab(3, p.hvMale8U) * t.u8, m4l = tab(4, p.hvMale4L) * t.l4, m8l = tab(5, p.hvMale8L) * t.l8;
        const double fi[7] = {
            m8l * (68.0 / 220), m8u * (68.0 / 330) + m4l * (68.0 / 470), f4 * (68.0 / 390) + m8u + m4l + m8l, f4 + m8u + m4l + m8l,
            f4 * (68.0 / 100), (m8u + m4l + m8l) * (68.0 / 220), f4 * (68.0 / 330)};
        const bool hvAny = p.hvFemale4U || p.hvMale8U || p.hvMale4L || p.hvMale8L;
        hvIdle = hvAny ? 0 : std::min(hvIdle + 1, 1 << 20);
        double hs = 0; if (hvIdle < fs) for (int i = 0; i < 7; ++i) hs += h2[i].process(h1[i].process(fi[i]));
        const double human = clampd(ota(hs * 470.0 / 100e3, hvC / 70e3, 27e3), -kRail, kRail);

        // sources and routing
        const double osc = tab(6, p.vocUpper) * t.u8 + tab(7, p.vocLower) * t.l8;
        const double src[kNumSynthSources] = {in[0], in[1], in[2], in[3], osc, strings * 0.8, human * 8, organ * 2.5, noise.next() * 2};
        double m = 0, c = 0;
        for (int i = 0; i < kNumSynthSources; ++i) { m += src[i] * sm[i].to(levelGain(p.mod[i])); c += src[i] * sm[16 + i].to(levelGain(p.car[i]) * 0.25 * (i >= kOsc ? 1 : 4)); }
        m = clampd(m * sm[32].to(micGain(p.micLevel)), -kRail, kRail);
        c = clampd(c, -kRail, kRail);
        mMic = std::max(mMic, std::fabs(m)); mCar = std::max(mCar, std::fabs(c));

        auto vo = vocoder.process(m, c, p.hold, p.bandShift);
        double fd[11]; for (int i = 0; i < 11; ++i) fd[i] = fad[i].to(p.fader[i]);
        const double bands = vocoder.vpOutput(fd);
        const double vsig = 2.0 * vocTone.process(0.5 * (bands + vo.consonant * faderLaw(fd[10])));

        EnsembleInputs ei; EnsembleSwitches sw;
        ei.vocoder = vsig * sm[33].to(taperA(p.balVocoder)); ei.human = human * sm[34].to(taperA(p.balHuman)); ei.strings = strings * 0.67 * sm[35].to(taperA(p.balStrings));
        ei.organ = organHeard(organ) * sm[36].to(taperA(p.balOrgan));
        sw.vocoder = p.vocEnsemble; sw.human = p.hvEnsemble; sw.organ = p.organMode;
        const double depth = std::min(1.0, p.vibDepth + modWheel);
        vibP += vibInc; if (vibP >= 1) vibP -= 1; vibT += 1;
        const double vf = clampd((vibT - vibWait) / vibRise, 0, 1);
        ens.process(ei, sw, depth * vf * std::sin(2 * kPi * vibP), l, r);
        const double dm = m * (100.0 / 220) * sm[37].to(taperA(p.balDirect)), v = sm[38].to(2.0 * taperA(p.volume)) * 0.22;
        l = dc.hp(l + dm) * v; r = dc2.hp(r + dm) * v;
    }
    double organHeard(double o) const { return (p.organLower || p.organUpper) ? o : 0; }

    bool over = true, organOn = false; double fs = 96000;
    ToneGenerator tone; Vocoder vocoder; EnsembleVp ens; Network strNet; ToneShelf strTone, vocTone; MfbBandpass h1[7], h2[7];
    Halfband up[kIns], dn[2]; Smooth sm[48], fad[11], drw[7], pitchSm; OnePole dc, dc2; Noise noise;
    double strV = -15, hvV = -15, c17 = -6.75, c17k = 0, strC = 0, hvC = 0, strInc = 0, hvInc = 0, envLp = 0, strToneSet = -1, vocToneSet = -1;
    double vibP = 0, vibInc = 0, vibT = 0, vibWait = 0, vibRise = 1, pitchHold = 0, pitchE = 0, pitchK = 0, wheel = 0, modWheel = 0, mMic = 0, mCar = 0;
    int pc = 0, hvIdle = 1 << 20;
};

class RackEngine {
public:
    RackParams p; Meters meters;
    static constexpr int kIns = 4;
    void prepare(double hostFs) {
        over = hostFs < 80000; fs = over ? hostFs * 2 : hostFs;
        tone.prepare(fs); vocoder.prepare(svc350Model(), true, fs); ens.prepare(fs);
        for (auto& h : up) h.reset();
        for (auto& h : dn) h.reset();
        for (auto& s : sm) s.prepare(fs);
        for (auto& s : fad) s.prepare(fs);
        gdet.prepare(4.7e6 * .1e-6, 0, fs); hIn.setLow(1.0 / (2 * kPi * 10e3 * .0033e-6), fs); hOut.setLow(154, fs); hIn.reset(); hOut.reset();
        lastRoot = lastChord = -1; mMic = mCar = 0; dc.setLow(5, fs); dc.reset(); dc2.setLow(5, fs); dc2.reset(); toneOn = false;
    }
    int latency() const { return over ? Halfband::latency2x : 0; }
    void process(const float* const* in, float* l, float* r, int n) {
        chord();
        for (int i = 0; i < n; ++i) {
            double a[kIns], b[kIns];
            for (int c = 0; c < kIns; ++c) { const double x = in[c] ? 10.0 * in[c][i] : 0; if (over) up[c].up(x, a[c], b[c]); else a[c] = x; }
            double l0, r0, l1, r1; tick(a, l0, r0);
            if (over) { tick(b, l1, r1); l0 = dn[0].down(l0, l1); r0 = dn[1].down(r0, r1); }
            l[i] = (float)l0; r[i] = (float)r0;
        }
        SynthEngine::publish(meters, vocoder, mMic, mCar);
    }
    const Vocoder& voc() const { return vocoder; }
private:
    void chord() {
        const bool want = p.mod[kRTone] > 0 || p.car[kRTone] > 0;
        if (want == toneOn && p.toneRoot == lastRoot && p.toneChord == lastChord) return;
        toneOn = want; lastRoot = p.toneRoot; lastChord = p.toneChord; tone.allOff();
        static const int ch[7][4] = {{0, -1, -1, -1}, {0, 12, -1, -1}, {0, 7, 12, -1}, {0, 4, 7, 12}, {0, 3, 7, 12}, {0, 4, 7, 11}, {0, 3, 7, 10}};
        if (want) for (int o : ch[(int)clampd(p.toneChord, 0, 6)]) if (o >= 0) tone.noteOn(p.toneRoot + o);
    }
    void tick(const double* in, double& l, double& r) {
        if (++pc >= 16) { pc = 0; tone.setPitch(p.tune * 0.01); }
        double tv = 0;
        if (toneOn) { const ToneBuses t = tone.process(OrganParams{}, false); tv = t.u8 + t.l8; }
        const double src[kNumRackSources] = {in[0], in[1], in[2], in[3], tv, noise.next() * 2};
        double m = 0, c = 0;
        for (int i = 0; i < kNumRackSources; ++i) { m += src[i] * sm[i].to(levelGain(p.mod[i])); c += src[i] * sm[8 + i].to(levelGain(p.car[i])); }
        m = clampd(m * sm[16].to(micGain(p.micLevel)), -kRail, kRail);
        c = clampd(c * sm[17].to(micGain(p.carLevel)), -kRail, kRail);
        mMic = std::max(mMic, std::fabs(m)); mCar = std::max(mCar, std::fabs(c));
        double car = c;
        if (p.guitar) {                                         // GUITAR input: compressor, then the HARMONICS transistor
            const double g = clampd(0.5 * c / (gdet.process(std::fabs(c), false) * 0.1 + 0.005), -kRail, kRail);
            const double q = 6.0 * std::tanh(4.0 * hIn.hp(g) + 0.4) - 2.28;
            car = clampd(g + 1.0 * hOut.hp(q) * sm[18].to(p.harmonics), -kRail, kRail);
        }
        const auto vo = vocoder.process(m, car, p.hold, p.bandShift);
        double fd[11]; for (int i = 0; i < 11; ++i) fd[i] = fad[i].to(p.fader[i]);
        ens.process(vocoder.svcCharacter(fd, vo.consonant), p.ensemble, vocoder.svcExpanderCurrent(), l, r);
        const double bal = sm[19].to(p.direct ? 0.0 : p.balance), dm = m * (1 - bal), v = sm[20].to(2.0 * taperA(p.volume)) * 0.07;
        l = dc.hp(l * bal + dm) * v; r = dc2.hp(r * bal + dm) * v;
    }
    bool over = true, toneOn = false; double fs = 96000, mMic = 0, mCar = 0; int lastRoot = -1, lastChord = -1, pc = 0;
    ToneGenerator tone; Vocoder vocoder; EnsembleSvc ens; Halfband up[kIns], dn[2]; Smooth sm[24], fad[11]; PeakHold gdet; OnePole hIn, hOut, dc, dc2; Noise noise;
};

} // namespace voc
