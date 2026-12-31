#pragma once
#include <atomic>
#include <memory>
#include "Analog.h"
#include "Sound.h"
// Twenty voices, the note handling of the main processor and the control
// voltages it multiplexes to the audio board.
namespace ex20 {

struct Performance {              // front-panel and pedal settings
    float volume = 0.8f;          // master slider
    int   velocityCurve = 0;
    int   ensembleMode = -1;      // -1: as stored in the sound. 0 rotor slow, 1 rotor fast, 2 flanger, 3 strings, 4 chorus
    int   flat = -1, deep = -1;   // likewise
    int   cutoff = 0, resonance = 0, t1 = 0, t2 = 0; // added to the stored filter values
    bool  vibrato = true;         // releases the vibrato held in the pitch programs
    float bendRange = 2, wheelVibrato = 0.5f, vibratoRate = 5.6f;
    bool  wheelToFilter = false, touchToFilter = false;
    float tuning = 0;             // cents
    bool  centred = false;        // ensemble equally loud left and right; the drawings give the right side 5 dB more
};

// Noise envelopes. The instrument keeps three of its own; these are ours.
inline std::array<u8, 44> noiseProgram(int type) {
    std::array<u8, 44> p {}; std::vector<u8> b;
    if (type == 0)      b = { 2, 0x80, 0xf1, 0xff, 0xb4, 0xb8, 0x70, 0x04 };                                  // short burst
    else if (type == 1) b = { 2, 11, 0x05, 0x08, 0x0d, 0xf0, 0x42, 0x00, 0x80, 0x70, 0x07, 0xb4, 0xd0, 0x70, 0x0b }; // on while held
    else                b = { 2, 14, 0xf1, 0xff, 0xb4, 0xd8, 0x09, 0x38, 0x44, 0x00, 0x80, 0x70, 0x09, 0x00, 0xb4, 0xd0, 0x70, 0x0e }; // chiff, then breath
    std::copy(b.begin(), b.end(), p.begin()); return p;
}

// The slow modulation of the three delay lines: a triangle of about 5 Hz and a
// slower one whose speed is the mode's, both running a third apart per line.
struct EnsembleMode { const char* name; int speed; struct Line { int start, step, high, low, phase, centre, slow, fast; } line[3]; };
inline const EnsembleMode& ensembleModes(int i) {
    static const EnsembleMode m[5] = {
        { "Rotor slow",  280, { { 0, 1, 7, -8, 0x00, 0x10, 0xb3, 0 }, { 4, -1, 7, -8, 0x55, 0x48, 0x92, 0 }, { -6, -1, 7, -8, 0xaa, 0x70, 0x70, 0 } } },
        { "Rotor fast", 2460, { { 0, 1, 7, -8, 0x00, 0x10, 0xb3, 0 }, { 4, -1, 7, -8, 0x55, 0x48, 0x92, 0 }, { -6, -1, 7, -8, 0xaa, 0x70, 0x70, 0 } } },
        { "Flanger",     133, { { 0, 1, 7, -8, 0x00, 0x20, 0xc0, 0 }, { 4, -1, 7, -8, 0x55, 0x20, 0xc0, 0 }, { -6, -1, 7, -8, 0xaa, 0x20, 0xc0, 0 } } },
        { "Strings",     224, { { 0, 1, 7, -8, 0x00, 0x48, 0x65, 4 }, { 4, -1, 7, -8, 0x55, 0x48, 0x65, 4 }, { -6, -1, 7, -8, 0xaa, 0x48, 0x65, 4 } } },
        { "Chorus",      200, { { 0, 1, 10, -11, 0x00, 0x30, 0x2d, 2 }, { 4, -1, 6, -7, 0x55, 0x48, 0x2d, 2 }, { -6, -1, 23, -24, 0xaa, 0x60, 0x2d, 2 } } } };
    return m[std::clamp(i, 0, 4)];
}

class EnsembleSweep {
public:
    void select(int mode, bool glide) {        // rotor speeds glide into each other
        if (mode == now) return;
        const bool rotor = mode <= 1 && now >= 0 && now <= 1 && glide;
        ramp = rotor ? (mode == 1 ? 12 : -12) : 0; now = mode; const auto& m = ensembleModes(mode);
        for (int i = 0; i < 3; ++i) { pos[i] = m.line[i].start; step[i] = m.line[i].step; }
        if (!rotor) speed = m.speed;
    }
    double next(int i) {                       // called for each line every 6 ms, returns volts
        const auto& m = ensembleModes(now); const auto& l = m.line[i];
        if (i == 0) { if (ramp > 0) speed = std::min(m.speed, speed + ramp); else if (ramp < 0) speed = std::max(m.speed, speed + ramp); else speed = m.speed; phase = (u16) (phase + speed); }
        pos[i] += step[i];
        if (step[i] > 0 ? pos[i] >= l.high : pos[i] <= l.low) step[i] = -step[i];
        int t = ((phase >> 8) + l.phase) & 255; if (t & 128) t = 255 - t; t = 2 * t + 1;
        const int v = (l.centre + (t * l.slow >> 8) + pos[i] * l.fast) & 255, sq = v * v;
        return ((((sq >> 8) + 0x3c) & 255) * 256 + (sq & 255)) / 65536.0 * 10.0;
    }
private:
    int now = -1, pos[3] {}, step[3] {}, ramp = 0, speed = 280; u16 phase = 0;
};

// The two-segment envelope of the filter, in steps of 6 ms.
class FilterEnvelope {
public:
    void start(const std::array<u8, 10>& v, int vel, int t1, int t2, bool force) {
        type = v[3] >> 5 & 3; i1 = (int8_t) v[6]; o1 = (int8_t) v[7]; i2 = (int8_t) v[8]; o2 = (int8_t) v[9];
        setTimes(v, t1, t2);
        if (type == 3) { if (v[3] & 16) { state = Hold; value = v[7] * 2 & 255; flags = 0; return; } if (state != First && state != Second) { state = First; phase = 0; } flags = 0x60; return; }
        if (!force && !(v[3] & 16)) return;
        static const int amount[4] = { 0, 85, 170, 255 };
        if (const int a = amount[v[3] & 3]) {              // velocity moves the end points
            const int d = (a * ((vel >> 1) - 64)) >> 8, end2 = i2 + o2;
            const int top = std::clamp(d + o2, 0, 127); o2 = top; i1 = top - o1;
            i2 = std::clamp((d >> 1) + end2, 0, 127) - top;
        }
        flags = type == 1 ? 0x40 : 0; state = First; phase = 0;
    }
    void setTimes(const std::array<u8, 10>& v, int t1, int t2) {
        auto r = [](int t) { const int c = 255 - std::clamp(t, 0, 255); return 0x106 + (c * c >> 8) * 0x3f; };
        r1 = r(v[4] + t1); r2 = r(v[5] + t2);
    }
    void release() { if (type == 2) { state = Second; phase = 0; flags = 0x40; } }
    int next() {
        if (state == First) {
            const int old = phase; phase += r1;
            if (phase > 0xffff) { phase &= 0xffff; value = (i1 + o1) * 2 & 255; if (flags & 0x40) { state = Second; phase = 0; } else if (flags & 0x20) phase = 0; else state = Hold; }
            else value = segment(old, i1, o1);
        } else if (state == Second) {
            const int old = phase; phase += r2;
            if (phase > 0xffff) { value = (i2 + o2) * 2 & 255; if (flags & 0x20) { state = First; phase = 0; } else state = Hold; }
            else value = segment(old, i2, o2);
        }
        return value;
    }
    void reset() { state = Hold; value = 0; }
private:
    enum { First, Second, Hold } state = Hold; int type = 0, i1 = 0, o1 = 0, i2 = 0, o2 = 0, r1 = 0x106, r2 = 0x106, phase = 0, flags = 0, value = 0;
    static int segment(int ph, int depth, int offset) { const int d = ((ph >> 8) * depth) + (offset * 256) + 0xff; return (d * 2 >> 8) & 255; }
};

class Engine {
public:
    static constexpr int kVoices = 20;
    Performance perf;

    void prepare(double hostRate) {
        over = hostRate < 70000 ? 2 : 1; fs = hostRate * over;
        for (auto& v : voice) { v.stage.prepare(fs); v.stage.reset(); v = Voice(v.stage); }
        held.reserve(256); order.clear(); order.reserve(kVoices + 1); for (int i = kVoices - 1; i >= 0; --i) order.push_back(i);
        board.prepare(fs); noise = Loudness(); sweep = EnsembleSweep(); env.reset(); held.clear(); tickAt = 0; muxAt = 0; sustain = false;
        for (auto& h : half) h.reset();
        bend = wheel = touch = 0; vibPhase = 0; volume = perf.volume;
    }
    void setSound(std::shared_ptr<const Sound> s) { swapSound(std::move(s)); }
    std::shared_ptr<const Sound> swapSound(std::shared_ptr<const Sound> s) { sound.swap(s); if (sound && !sound->layers.empty()) applyRouting(); return s; }
    const Sound* current() const { return sound.get(); }

    void noteOn(int midi, int velocity) {
        if (!sound || sound->layers.empty()) return;
        const int v = velocityCurve(perf.velocityCurve, velocity); const int key = midi - 24;
        held.push_back({ midi, false });
        const Layer& f = filterLayer();
        int highest = 0; for (auto& h : held) highest = std::max(highest, h.midi);
        const int tn = highest + 0; track = (f.vcf[3] & 0x80) && tn >= 50 && tn <= 114 ? (tn - 50) * 7 / 2 : 0;
        for (const Layer& l : sound->layers) startLayer(l, key, midi, v);
        const bool first = !envHeld; envHeld = true;
        env.start(f.vcf, v, perf.t1, perf.t2, first);
        if (f.vcf[0] & 0x20) {
            const int t = f.vcf[3] >> 2 & 3; const auto prog = t < 3 ? noiseProgram(t) : f.ampl;
            noise.start(prog.data(), std::clamp(3 * (key - 5), 1, 255), v, (u16) (0xff * v), false);
        }
    }
    void noteOff(int midi) {
        for (auto it = held.begin(); it != held.end(); ++it) if (it->midi == midi && !it->up) { if (sustain) { it->up = true; return; } held.erase(it); break; }
        letGo(midi);
    }
    void setSustain(bool on) {
        sustain = on; if (on) return;
        std::vector<int> off; for (size_t i = 0; i < held.size();) if (held[i].up) { off.push_back(held[i].midi); held.erase(held.begin() + (long) i); } else ++i;
        for (int m : off) letGo(m);
    }
    void allOff(bool now) {
        held.clear(); sustain = false; envHeld = false; for (auto& v : voice) if (v.on) { if (now) stop(v); else v.release(); }
        if (noise.active) { if (now) noise.kill(); else noise.release(0x40); }
    }
    void setBend(float x) { bend = x; }
    void setWheel(float x) { wheel = x; }
    void setTouch(float x) { touch = x; }
    int  activeVoices() const { int n = 0; for (auto& v : voice) n += v.on; return n; }

    void process(float* L, float* R, int n) {
        volumeStep = 1 - std::exp(-1 / (0.01f * (float) (fs / over)));
        for (int i = 0; i < n; ++i) {
            AudioBoard::Out o {};
            for (int k = 0; k < over; ++k) { const auto s = sample(); if (over == 2) half[0].push(s.l), half[1].push(s.r); o = s; }
            if (over == 2) { o.l = half[0].out(); o.r = half[1].out(); }
            volume += (perf.volume - volume) * volumeStep; trim += ((sound ? sound->volume : 1.f) - trim) * volumeStep; const float g = 0.42f * volume * volume * trim;
            L[i] = o.l * g; R[i] = o.r * g;
        }
    }

    const BoardControls& controls() const { return ctl; }

private:
    struct Voice {
        VoiceStage stage; VoiceChip chip; Loudness loud; bool on = false, held = false; int midi = 0, bus = 0; double wait = 0; u8 shown = 0x80;
        Voice() = default; explicit Voice(const VoiceStage& s) : stage(s) {}
        void release() { held = false; loud.release(0x40); chip.release(0x40); }
    };
    // Halfband for the way back to the host's rate.
    struct Half {
        static constexpr int N = 47; float z[N] {}; int p = 0;
        static const float* taps() { static const auto t = [] { std::array<float, N> h {}; double s = 0; for (int i = 0; i < N; ++i) { const double x = i - N / 2; const double w = 0.42 + 0.5 * std::cos(2 * kPi * x / (N + 1)) + 0.08 * std::cos(4 * kPi * x / (N + 1)); h[(size_t) i] = (float) ((x == 0 ? 0.46 : std::sin(kPi * 0.46 * x) / (kPi * x)) * w); s += h[(size_t) i]; } for (auto& v : h) v /= (float) s; return h; }(); return t.data(); }
        void push(float x) { z[p] = x; p = (p + 1) % N; }
        float out() const { const float* t = taps(); float a = 0; for (int i = 0, q = p; i < N; ++i) { a += t[i] * z[q]; if (++q == N) q = 0; } return a; }
        void reset() { std::fill(std::begin(z), std::end(z), 0.f); p = 0; }
    };
    struct Held { int midi; bool up; };

    std::shared_ptr<const Sound> sound; std::array<Voice, kVoices> voice; std::vector<int> order; std::vector<Held> held;
    AudioBoard board; BoardControls ctl; EnsembleSweep sweep; FilterEnvelope env; Loudness noise; Half half[2];
    double fs = 96000, tickAt = 0, muxAt = 0; int over = 2, mux = 0; bool sustain = false, envHeld = false, qTurn = false;
    int track = 0; float bend = 0, wheel = 0, touch = 0, volume = 0.8f, volumeStep = 0.01f, trim = 1; u16 vibPhase = 0; float vib = 0, bendSent = 0;

    const Layer& filterLayer() const { for (auto& l : sound->layers) if (l.icb[6] & 8) return l; return sound->layers.front(); }
    void applyRouting() {
        const Layer& f = filterLayer(); const Layer& a = sound->layers.front(); const int b = f.vcf[0], w = a.icb[9];
        ctl.vcfLeft = b & 1; ctl.vcfRight = b & 2; ctl.fourPole = b & 8; ctl.vcfToEnsemble = b & 16; ctl.noise = b & 32; ctl.distortion = b & 64;
        ctl.wetLeft = w & 8; ctl.wetRight = w & 16; ctl.flat = perf.flat < 0 ? (w & 64) != 0 : perf.flat != 0; ctl.deep = perf.deep < 0 ? (w & 128) != 0 : perf.deep != 0;
        ctl.centred = perf.centred;
        sweep.select(perf.ensembleMode < 0 ? std::min(w & 7, 4) : perf.ensembleMode, true);
    }
    void stop(Voice& v) { v.on = v.held = false; v.loud.kill(); v.chip.stop(); v.stage.target = 0; }

    int take() {                                       // a free voice, else the longest released, else the oldest
        auto pick = [&](auto ok) { for (size_t i = 0; i < order.size(); ++i) if (ok(voice[(size_t) order[i]])) { const int n = order[i]; order.erase(order.begin() + (long) i); order.push_back(n); return n; } return -1; };
        int n = pick([](const Voice& v) { return !v.on; }); if (n < 0) n = pick([](const Voice& v) { return !v.held; });
        return n < 0 ? pick([](const Voice&) { return true; }) : n;
    }
    void startLayer(const Layer& l, int key, int midi, int vel) {
        int n = l.fixedPitch() ? 0x2d : key;
        const int z = l.zone(); if (z >= 3 && z != zoneOfNote(std::clamp(key, 0, 90))) return;
        n += l.transpose(); while (n < 0) n += 12; while (n > 90) n -= 12;
        const int lev = ((l.wave[0] * 2) & 255) * layerDynamics(l.dynamicsMode(), vel);
        if ((lev >> 8) == 0 || lev <= 0x10) return;
        Voice& v = voice[(size_t) take()]; if (v.on) stop(v);
        NoteOn on; on.waveBlock = l.wave.data(); on.pitchProgram = l.freq.data(); on.timing = noteTiming(n, l.formant());
        on.period = detuned(on.timing.period, l.detune()); on.dynamics = vel; on.effectBit = !perf.vibrato;
        v.chip.setBend(bendSent); v.chip.noteOn(on);
        v.loud.prog.effectBit = !perf.vibrato; v.loud.start(l.ampl.data(), on.timing.key, vel, (u16) lev, false);
        v.on = v.held = true; v.midi = midi; v.bus = l.icb[6]; v.wait = 64; v.stage.isBright = l.icb[6] & 4;
    }
    void letGo(int midi) {
        for (auto& v : voice) if (v.on && v.held && v.midi == midi) v.release();
        bool any = false; for (auto& v : voice) any |= v.on && v.held; if (!held.empty()) any = true;
        if (!any && envHeld) { envHeld = false; env.release(); if (noise.active) noise.release(0x40); }
    }

    void tick() {                                      // 5.12 ms
        for (auto& v : voice) if (v.on) {
            v.loud.tick();
            if (!v.loud.active) { stop(v); continue; }
            v.stage.target = (v.loud.out & 0xfff0) / 65536.0 * VoiceStage::kFull; v.chip.tick();
        }
        noise.tick(); ctl.noiseLevel = noise.active ? (noise.out >> 4) / 4096.0 * 10.0 : 0;
    }
    void multiplex() {                                 // every millisecond one control voltage: three lines, cutoff, Q or distortion, volume
        static const int seq[6] = { 1, 2, 3, 4, 5, 7 }; const int ch = seq[mux]; mux = (mux + 1) % 6;
        if (!sound || sound->layers.empty()) return;
        if (ch <= 3) { if (ch == 1) applyRouting(); ctl.delay[ch - 1] = sweep.next(ch - 1); }
        else if (ch == 4) {
            const auto& f = filterLayer().vcf; env.setTimes(f, perf.t1, perf.t2);
            int c = env.next() + (f[1] == 0x80 ? 0 : (int8_t) f[1]) + perf.cutoff + track + 0x80;
            if (perf.wheelToFilter) c += (int) (wheel * 125.f);
            if (perf.touchToFilter) c += (int) (touch * 125.f);
            c = c < 0 ? 0 : c > 0x199 ? 0xffff : c * 0xa0; ctl.cutoff = (c >> 4) / 4096.0 * 10.0;
        } else if (ch == 5) {
            const auto& f = filterLayer().vcf;
            if (qTurn) ctl.dist = 10.0;
            else { const int q = std::clamp(f[2] + perf.resonance, 0, 255); ctl.q = (f[0] & 0x0b) == 0 ? 0 : (f[0] & 4 ? q : q / 2.0) / 256.0 * 10.0; }
            qTurn = !qTurn;
        } else {                                       // vibrato from the modulation wheel and the bender
            vibPhase = (u16) (vibPhase + (int) (perf.vibratoRate * 0.006f * 65536.f));
            int p = vibPhase >> 8; const bool neg = p & 128; if (p & 64) p = -p; p &= 127;
            const float s = sineTable()[std::min(p, 64)] / 127.f; vib = (neg ? -s : s) * (perf.wheelToFilter ? 0.f : wheel) * perf.wheelVibrato;
            const float b = std::round((bend * perf.bendRange + vib + perf.tuning * 0.01f) * 256.f) / 256.f;
            if (b != bendSent) { bendSent = b; for (auto& v : voice) if (v.on) v.chip.setBend(b); }
        }
    }
    AudioBoard::Out sample() {
        if ((tickAt -= 1) <= 0) { tickAt += fs * kTickSeconds; tick(); }
        if ((muxAt -= 1) <= 0) { muxAt += fs * 0.001; multiplex(); }
        const double pulses = kTimerHz / fs; float bus[4] {};
        for (auto& v : voice) {
            if (v.on) {
                double t = v.wait;
                while (t < pulses) {
                    v.chip.sample(); if (v.chip.out != v.shown) { v.stage.stair.step(t / pulses, (float) (v.chip.out - v.shown) / 128.f); v.shown = v.chip.out; }
                    t += std::max(1, v.chip.interval());
                }
                v.wait = t - pulses;
            } else if (v.stage.silent()) { if (v.shown != 0x80) { v.stage.reset(); v.shown = 0x80; } continue; }
            const float x = v.stage.run();
            static const float one = 1 / 4.7f, two = 1 / 6.8f; // volts through 4.7k to one bus, or 6.8k to each of two
            const int b = v.bus; const int d = (b & 1) + (b >> 1 & 1) + (b >> 3 & 1) + (b >> 4 & 1); const float g = x * (d > 1 ? two : one);
            for (int k : { 0, 1, 2, 3 }) if (b >> (k < 2 ? k : k + 1) & 1) bus[k] += g;
        }
        return board.run(bus[0], bus[1], bus[2], bus[3], ctl);
    }
};
}
