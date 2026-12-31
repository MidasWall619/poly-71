// One element of a sounding note: six operators or one sample, each through two filters, and all their envelopes.
#pragma once
#include "Waves.h"

namespace kg {
// What the image room asks of a note at this moment (Image.h). At rest it changes nothing.
struct Paint {
    float op[6] = { 1, 1, 1, 1, 1, 1 }, fm = 1, fb = 1, cutoff = 0, pitch = 0, noise = 0, gain = 1, pan = 0, hold = 0;       // hold: how far the envelopes are kept from falling while the key is down
    const float* wave = nullptr; const float* wavePrev = nullptr; unsigned waveOps = 0; float w0 = 1, w1 = 1;    // a single cycle read from the picture, for these operators
    const float* toneL = nullptr; const float* toneR = nullptr; float toneFm = 0, toneLevel = 0;   // kTick samples of the picture's own partials
};

// ---- envelopes ----
struct Env {
    enum Kind { Decibels, Straight, PitchKind };
    float v = 0, wait = 0, top = 0; int seg = 0; bool done = false;
    void start(float from, float hold, bool keep = false) { if (!keep) v = from; top = v; wait = hold; seg = 0; done = false; }
    void release(int attacks) { if (seg < 100) { seg = 100; wait = 0; done = false; } (void) attacks; }
    float ring(float hold) { top = std::max(top, v); if (hold > 0 && seg < 100) v = std::max(v, top - (1 - hold) * 48); return v; }   // only for envelopes in dB
    // rate: attack segments then release segments; to: their targets. All in the unit of the envelope (dB, or display steps).
    float tick(const float* rate, const float* to, int attacks, int releases, int loop, Kind kind) {
        float left = (float) kTick / (float) kRate;
        if (wait > 0) { const float u = std::min(wait, left); wait -= u; left -= u; }
        for (int guard = 0; guard < 8 && left > 0 && !done; ++guard) {
            const bool rel = seg >= 100; const int i = rel ? attacks + seg - 100 : seg;
            if (rel ? seg - 100 >= releases : seg >= attacks) { if (!rel && loop < attacks - 1) { seg = loop; continue; } done = rel; break; }
            const float target = to[i], r = std::max(rate[i], 1e-4f);
            if (kind == Decibels && target > v) {
                constexpr float ceil = 102.35f; if (v < 40) v = std::min(40.f, target);             // the chip skips the inaudible part
                const float need = std::log((ceil - v) / (ceil - target)) * 6.02f / r;
                if (need > left) { v = ceil - (ceil - v) * std::exp(-r * left / 6.02f); left = 0; } else { v = target; left -= std::max(need, 0.f); ++seg; }
            } else {
                const float need = std::abs(target - v) / r;
                if (need > left) { v += (target > v ? r : -r) * left; left = 0; } else { v = target; left -= need; ++seg; }
            }
        }
        return v;
    }
};
struct Lfo {
    float ph = 0, held = 0, age = 0; make::Rng rnd { 1 };
    void start(float phase, uint32_t seed) { ph = phase; age = 0; rnd.s = seed | 1; held = rnd(); }
    float tick(int wave, float hz, float secs) {                 // -1..1
        const float x = ph; ph += hz * secs; age += secs; float r = 0;
        switch (wave) { case 0: r = x < .25f ? 4 * x : x < .75f ? 2 - 4 * x : 4 * x - 4; break; case 1: r = 1 - 2 * x; break; case 2: r = 2 * x - 1; break; case 3: r = x < .5f ? 1.f : -1.f; break; case 4: r = std::sin(2 * kPi * x); break; default: r = held; }
        if (ph >= 1) { ph -= std::floor(ph); held = rnd(); } return r;
    }
    float fade(int delay) const { if (!delay) return 1; const float d = .03f * std::exp2((float) delay / 14); return std::clamp((age - d) / (d * .7f + .02f), 0.f, 1.f); }
};
struct Filter {
    float a = 0, b = 0, g = .5f; void clear() { a = b = 0; }
    // 12 dB per octave, low-pass or high-pass. k: damping (1.41 flat, 0 rings for ever)
    void run(float* x, int n, float hz, float k, bool high, float gain) {
        const float to = std::tan(kPi * std::clamp(hz, 5.f, 22500.f) / (float) kRate), step = (to - g) / (float) n;
        for (int i = 0; i < n; ++i) {
            g += step; const float d = 1 / (1 + g * (g + k)), hp = (x[i] - (g + k) * a - b) * d, bp = g * hp + a, lp = g * bp + b; a = g * hp + bp; b = g * bp + lp;
            if (std::abs(a) > 1.5f) a = std::copysign(1.5f + .5f * std::tanh((std::abs(a) - 1.5f) * 2), a);
            x[i] = (high ? hp : lp) * gain;
        }
    }
};

// ---- a note's own values, the same for all its elements ----
struct NoteInfo {
    float key = 60, target = 60, touch = 0, random = 0; int played = 60, vel = 100; uint32_t seed = 1; bool fresh = true;
    std::array<float, 128> const* cc = nullptr; float bend = 0; const std::array<float, 128>* tuning = nullptr; float master = 0;
    float ctl(int dev) const { return dev == 121 ? touch : dev >= 0 && dev < 128 && cc ? (*cc)[(size_t) dev] : 0; }
};

struct ElementVoice {
    bool on = false, released = false, afm = false, needAwm = false; float bias0 = 0;                     // cutoff bias as it was when the key went down
    // envelopes
    Env op[6], pan, peg, f1, f2, amp; Lfo lfo, sub, slow; Filter flt[2], aflt[2];
    // operators
    uint32_t ph[6] {}; float gain[6] {}, y1[3] {}, bus[12] {}; make::Rng noise { 12345 };
    // sample
    const Sample* smp = nullptr; WavePtr keep; double pos = 0; bool ended = false; float ampGain = 0, out = 0, sendGain = 0, panL = 0, panR = 0; float modWave = 0;

    void start(const Program& p, int e, const NoteInfo& n, bool isAfm, bool retrigger) {
        const int16_t* q = p.v.data() + elementAt(e); afm = isAfm; released = false; on = true; const bool k = retrigger && !n.fresh;
        noise.s = n.seed * 2654435761u + (uint32_t) e * 97u + 1; bias0 = n.ctl(p.c(CutDev)) * (float) p.c(CutDepth);
        lfo.start((float) q[LfoPhase] / 100, n.seed + (uint32_t) e); sub.start(0, n.seed * 3u + 5u);
        pan.start(q[PanL0], holdTime(q[PanHold]), k); peg.start(pegOct(q, q[PitL0], n), 0); f1.start(q[F1L0], 0, k); f2.start(q[F1L0 + kFilterSize], 0, k);
        if (afm) for (int o = 0; o < 6; ++o) { const int16_t* d = q + kElementOnly + o * kOperator; op[o].start(1.5f * d[L0], holdTime(d[Hold]), k); if (d[Sync] && !k) ph[o] = (uint32_t) d[Phase] << 25; if (!k) gain[o] = 0; }
        if (!k) { for (auto& x : y1) x = 0; for (auto& x : bus) x = 0; for (auto& x : flt) x.clear(); for (auto& x : aflt) x.clear(); ampGain = out = sendGain = 0; }
        startSample(q, k);
    }
    void startSample(const int16_t* q, bool k) { amp.start(q[AmpMode] ? 94.5f : 0, q[AmpMode] ? holdTime(q[AmpR1]) : 0, k); if (q[AmpMode]) amp.seg = 1; pos = 0; ended = false; smp = nullptr; }
    void release() { if (released) return; released = true; for (auto& x : op) x.release(4); pan.release(4); peg.release(3); f1.release(4); f2.release(4); amp.release(4); if (smp && smp->mode == 0) {} }
    static float holdTime(int h) { return h <= 0 ? 0 : .0025f * std::exp2((float) h / 5.7f); }                                 // up to about 5 s
    static float pegOct(const int16_t* q, float l, const NoteInfo& n) { static const float oct[4] = { 4, 1, .5f, .25f }; float x = l / 64 * oct[q[PitRange] & 3]; if (q[PitVel]) x *= .15f + .85f * (float) n.vel / 127; return x; }

    // -- per tick --
    float lfoV = 0, subV = 0, pegV = 0, pitch = 0, panPos = 0, ampMod = 0, pitMod = 0, cutMod = 0;
    void controls(const Program& p, int e, const NoteInfo& n, const Paint& paint) {
        const int16_t* q = p.v.data() + elementAt(e); const float dt = (float) kTick / (float) kRate;
        lfoV = lfo.tick(q[LfoWave], lfoHz(q[LfoSpeed]), dt); const float in = lfo.fade(q[LfoDelay]);
        static const int subWaves[4] = { 0, 1, 3, 5 }; subV = sub.tick(subWaves[q[SubWave] & 3], .08f * std::exp2((float) q[SubSpeed] / 14.f), dt);
        const float life = .05f * std::exp2((float) q[SubTime] / 13); const float subIn = q[SubMode] ? (q[SubTime] >= 99 ? 1.f : std::max(0.f, 1 - sub.age / life)) : std::clamp((sub.age - (q[SubTime] ? life * .5f : 0)) / (life * .3f + .001f), 0.f, 1.f);
        const auto ctl = [&](int dev, int dep) { return n.ctl(p.c(dev)) * (float) p.c(dep) / 127; };
        pitMod = lfoV * std::min(1.f, (float) q[LfoPm] / 127 * in + ctl(PmDev, PmDepth)) + subV * (float) q[SubPm] / 127 * subIn;            // times the sensitivity of each target
        ampMod = (1 - lfoV) * .5f * std::min(1.f, (float) q[LfoAm] / 127 * in + ctl(AmDev, AmDepth));
        cutMod = lfoV * std::min(1.f, (float) q[LfoFm] / 127 * in + ctl(FmDev, FmDepth));
        // pitch: envelope in octaves
        static const auto pegRate = [](float r) { return r >= 63 ? 1e6f : .047f * std::exp2(r * 8 / 63); };
        float r[6], l[6]; const int ks = rateScale(q[PitScale], n.key);
        for (int i = 0; i < 3; ++i) { r[i] = pegRate((float) std::clamp(q[PitR1 + i] + ks, 0, 63)); l[i] = pegOct(q, q[PitL1 + i], n); } r[3] = pegRate((float) std::clamp(q[PitRR] + ks, 0, 63)); l[3] = pegOct(q, q[PitRL], n);
        pegV = 12 * peg.tick(r, l, 3, 1, 2, Env::PitchKind);
        const int key = std::clamp((int) std::lround(n.key), 0, 127); const float micro = q[Micro] && n.tuning ? (*n.tuning)[(size_t) key] / 100 : 0;
        pitch = n.key + (float) q[Shift] + (float) q[Detune] * .0234f + n.master + n.bend * (float) p.c(BendRange) + n.touch * (float) p.c(TouchBend) + micro + n.random * (float) p.c(RandomPitch) * .06f + paint.pitch;
        // pan
        const float src = q[PanSource] == 0 ? (float) n.vel / 63.5f - 1 : q[PanSource] == 1 ? std::clamp((n.key - 60) / 32, -1.f, 1.f) : lfoV * std::min(1.f, 1.f + 0 * in);
        for (int i = 0; i < 6; ++i) { r[i] = rateDb(q[PanR1 + i]) / 1.5f; l[i] = q[PanL1 + i]; }
        const float ps = pan.tick(r, l, 4, 2, q[PanLoop], Env::Straight);
        panPos = std::clamp(ps / 32 + src * (float) q[PanDepth] / 127 + lfoV * ctl(PanLfoDev, PanLfoDepth) + n.ctl(p.c(PanBiasDev)) * (float) p.c(PanBiasDepth) / 127 + paint.pan, -1.f, 1.f);
    }
    float cutoff(const Program& p, const int16_t* q, int f, Env& env, const NoteInfo& n, const Paint& paint) {
        const int16_t* d = q + f * kFilterSize; const int k = rateScale(d[F1Scale], n.key); float r[6], l[6]; const int mode = d[F1Ctrl]; const float vs = (float) q[FiltVel] / 7;
        const float soft = vs >= 0 ? vs * ((float) n.vel - 127) / 127 : vs * (float) n.vel / 127;                                    // 0 at full effect, down to -1
        for (int i = 0; i < 6; ++i) { int rr = d[F1R1 + i] + k; if (mode == 2 && i == 0) rr += (int) (soft * 20); r[i] = rateDb((float) std::clamp(rr, 0, 63)) / 1.5f; l[i] = d[F1L1 + i]; }
        if (mode == 2) l[0] += soft * 64;
        const float eg = env.tick(r, l, 4, 2, 3, Env::Straight); float c = (float) d[F1Cut] + scaling(d + F1B1, d + F1O1, n.key) + paint.cutoff;
        if (mode == 1) c += cutMod * (float) q[FiltLfo] / 7 * 64 + n.ctl(p.c(CutDev)) * (float) p.c(CutDepth) + soft * 64; else c += eg + bias0 + (mode == 0 ? soft * 64 : 0);
        return cutoffHz(d[F1Type] == 2 ? std::clamp(c, 0.f, 114.f) : std::clamp(c, 0.f, 127.f));
    }
    void filters(const Program& p, const int16_t* q, const NoteInfo& n, const Paint& paint, float* x, Filter* f, bool moveEnvelopes) {
        const int t1 = q[F1Type], t2 = q[F2Type]; const float c1 = moveEnvelopes || t1 ? cutoff(p, q, 0, f1, n, paint) : 0, c2 = moveEnvelopes || t2 ? cutoff(p, q, 1, f2, n, paint) : 0;
        const bool peak = !(t1 == 2 && t2 == 1); const float rs = peak ? (float) q[Reso] / 99 : 0, damp = 1.414f * std::pow(1 - rs, 1.6f) + .004f, low = 1 / (1 + 2.2f * rs * rs);
        const bool r2 = t2 == 1; if (t1) f[0].run(x, kTick, c1, r2 ? 1.414f : damp, t1 == 2, r2 ? 1 : low); if (t2) f[1].run(x, kTick, c2, damp, false, low);
    }
    float biasDb(const Program& p, const NoteInfo& n) const { const int d = p.c(EgDepth); return d ? (1 - n.ctl(p.c(EgDev))) * (float) d / 127 : 0; }

    // -- the sample --
    bool awm(const Program& p, int e, const NoteInfo& n, const Paint& paint, const Sample* s, const float* fromAfm, float* x, bool own) {
        const int16_t* q = p.v.data() + elementAt(e); const int k = rateScale(q[AmpScale], n.key) + (q[AmpVelRate] ? (n.vel - 100) / 8 : 0);
        float r[5], l[5]; for (int i = 0; i < 5; ++i) r[i] = rateDb((float) std::clamp(q[AmpR1 + i] + k, 0, 63)); if (q[AmpMode]) r[0] = 1e6f; l[0] = 94.5f; l[1] = 1.5f * q[AmpL2]; l[2] = 1.5f * q[AmpL3]; l[3] = 0; l[4] = 0;
        amp.tick(r, l, 4, 1, 3, Env::Decibels); float db = amp.ring(paint.hold) - 94.5f + std::min(0.f, velDb(q[AmpVel], n.vel)) + .75f * std::min(0.f, scaling(q + AmpB1, q + AmpO1, n.key));
        const float sens = amsDb(q[AmpAms]); db -= std::abs(sens) * biasDb(p, n); if (sens > 0) db -= sens * ampMod;
        const float to = amp.v <= 0 ? 0 : dbGain(db); if (to < 1e-5f && ampGain < 1e-5f && !fromAfm) { std::fill(x, x + kTick, 0.f); ampGain = to; return amp.v > 0; }
        if (fromAfm) std::copy(fromAfm, fromAfm + kTick, x);
        else {
            if (s != smp) { smp = s; pos = 0; ended = !s; }
            if (!s || ended) std::fill(x, x + kTick, 0.f);
            else {
                const float note = (q[WaveFixed] ? (float) q[WaveNote] : pitch) + (float) q[WaveFine] / 64 + pegV + pitMod * pmsDepth(q[WavePms]) * 12;
                read(*s, std::exp2((note - s->key) / 12) * s->rate / (float) kRate, x);
            }
        }
        if (!own) filters(p, q, n, paint, x, flt, true); const float step = (to - ampGain) / kTick; for (int i = 0; i < kTick; ++i) { ampGain += step; x[i] *= ampGain; } ampGain = to; return amp.v > 0 && (fromAfm || !ended);
    }
    void read(const Sample& s, double step, float* x) {
        const int16_t* d = s.d.data(); const int len = std::min(s.end, (int) s.d.size()), a = std::clamp(s.loopA, 0, std::max(0, len - 1)), loop = len - a; const float g = s.gain / 32768; if (len < 2) { std::fill(x, x + kTick, 0.f); ended = true; return; }
        step = std::clamp(step, 0., 24.);
        const auto at = [&](int i) -> float { if (i >= len) { if (!s.loops()) return 0; i = a + (i - a) % loop; } if (i < s.start) return 0; return (float) d[s.backward() ? len - 1 - (i - s.start) : i]; };
        if (pos == 0) pos = s.start;
        for (int i = 0; i < kTick; ++i) {
            const int j = (int) pos; const float t = (float) (pos - j); float y;
            if (j >= s.start + 1 && j + 2 < len && !s.backward()) { const float m = d[j - 1], c = d[j], u = d[j + 1], v = d[j + 2]; y = c + .5f * t * (u - m + t * (2 * m - 5 * c + 4 * u - v + t * (3 * (c - u) + v - m))); }
            else { const float m = j > s.start ? at(j - 1) : 0, c = at(j), u = at(j + 1), v = at(j + 2); y = c + .5f * t * (u - m + t * (2 * m - 5 * c + 4 * u - v + t * (3 * (c - u) + v - m))); }
            x[i] = y * g; pos += step;
            if (pos >= len) { if (!s.loops()) { for (++i; i < kTick; ++i) x[i] = 0; ended = true; return; } pos = a + std::fmod(pos - a, (double) loop); }
        }
    }

    // -- six operators --
    bool operators(const Program& p, int e, const NoteInfo& n, const Paint& paint, const Route& rt, const float* awmIn, float* x) {
        const int16_t* q = p.v.data() + elementAt(e); const auto& tab = opWaves(); float to[6], step[6], g0[6], g1[6], ga[6], gb[6]; uint32_t inc[6]; int i0[6], i1[6], reg[6]; const float* wv[6]; bool alive = false; const float bias = biasDb(p, n); bool audible = false;
        float mix[2] = { 0, 0 }; mix[1] = 1; (void) mix;
        for (int o = 0; o < 6; ++o) {
            const int16_t* d = q + kElementOnly + o * kOperator; const int k = rateScale(d[RateScale], n.key) + (d[VelRate] ? (n.vel - 100) / 8 : 0);
            float r[7], l[7]; for (int i = 0; i < 6; ++i) { r[i] = rateDb((float) std::clamp(d[R1 + i] + k, 0, 63)); l[i] = 1.5f * d[L1 + i]; } r[6] = rateDb(24); l[6] = 0;                    // a last level above zero fades away after release
            op[o].tick(r, l, 4, 3, d[Loop], Env::Decibels); const float lv = op[o].ring(paint.hold); const float sens = amsDb(d[Ams]);
            const float tl = std::clamp((float) d[OpLevel] + scaling(d + B1, d + O1, n.key), 0.f, 127.f);
            const float db = lv - 94.5f - .75f * (127 - tl) + std::min(3.f, velDb(d[Vel], n.vel)) - sens * (ampMod + bias) - corrDb(d[Corr]);
            to[o] = d[OpOn] && lv > 0 && tl > 0 ? dbGain(db) * paint.op[o] : 0; step[o] = (to[o] - gain[o]) / kTick; if (rt.acc[o] >= 2 && (!released || lv > 6)) alive = true; if (to[o] > 1e-5f || gain[o] > 1e-5f) audible = true;
            float hz; const float bend = (d[PegSw] ? pegV : 0) + pitMod * pmsDepth(d[Pms]) * 12;
            if (d[Fixed]) hz = fixedHz(d[Coarse], d[Fine]) * std::exp2((bend + (float) d[OpDetune] * .01172f) / 12); else hz = 440 * std::exp2((pitch + bend + (float) d[OpDetune] * .01172f - 69) / 12) * ratioOf(d[Coarse], d[Fine]);
            inc[o] = (uint32_t) (std::min(hz, (float) kRate * .5f) / (float) kRate * 4294967296.f);
            i0[o] = rt.in0[o]; i1[o] = rt.in1[o]; const auto g = [&](int code, int shift) { return shift ? std::exp2((float) shift - 7) * (code >= 6 && code <= 8 ? paint.fb : paint.fm) : 0.f; }; g0[o] = g(i0[o], d[Gain1]); g1[o] = g(i1[o], d[Gain2]);
            ga[o] = rt.acc[o] & 1 ? 1.f : 0.f; gb[o] = rt.acc[o] >= 2 ? 1.f : 0.f; reg[o] = rt.dest[o] ? 2 + rt.dest[o] : 11; wv[o] = tab.t[(d[OpWave] - 1) & 15];
        }
        if (!audible) { std::fill(x, x + kTick, 0.f); for (int o = 0; o < 6; ++o) { ph[o] += inc[o] * (uint32_t) kTick; gain[o] = to[o]; } return alive; }
        const bool pic = paint.wave && paint.waveOps; const float nz = paint.noise, tfm = paint.toneL ? paint.toneFm : 0;
        for (int i = 0; i < kTick; ++i) {
            float acc = 0; bus[0] = 0; bus[1] = 0; bus[2] = awmIn ? awmIn[i] : 0; bus[10] = noise(); const float hiss = nz > 0 ? noise() * nz : 0, push = tfm > 0 ? (paint.toneL[i] + paint.toneR[i]) * tfm : 0;
            for (int o = 5; o >= 0; --o) {
                bus[9] = acc; const float m = bus[i0[o]] * g0[o] + bus[i1[o]] * g1[o] + hiss + push * gb[o]; const uint32_t z = ph[o] + (uint32_t) (int64_t) (m * 8589934592.f); ph[o] += inc[o];
                const uint32_t a = z >> (32 - kWaveBits); const float f = (float) (z & ((1u << (32 - kWaveBits)) - 1)) * (1.f / (float) (1u << (32 - kWaveBits)));
                float s = wv[o][a] + f * (wv[o][a + 1] - wv[o][a]);
                if (pic && (paint.waveOps >> o & 1)) { const float w = paint.w0 + (paint.w1 - paint.w0) * (float) i / kTick, u = paint.wavePrev[a] + f * (paint.wavePrev[a + 1] - paint.wavePrev[a]), v = paint.wave[a] + f * (paint.wave[a + 1] - paint.wave[a]); s = u + w * (v - u); }
                gain[o] += step[o]; const float y = s * gain[o]; bus[1] = y; bus[reg[o]] = y; acc = acc * ga[o] + y * gb[o];
            }
            for (int b = 0; b < 3; ++b) { bus[6 + b] = (y1[b] + bus[3 + b]) * .25f; y1[b] = bus[3 + b]; }
            x[i] = acc;
        }
        for (int o = 0; o < 6; ++o) gain[o] = to[o]; return alive;
    }
};
} // namespace kg
