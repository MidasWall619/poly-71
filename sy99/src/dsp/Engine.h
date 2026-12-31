// The whole instrument: notes, elements, effects, and the step from its own 48 kHz to the host's rate.
#pragma once
#include "Effects.h"

namespace kg {
// The image room, as the engine sees it. One slot per note.
struct Painter { virtual ~Painter() = default; virtual void start(int slot, int key, int vel, bool legato) = 0; virtual void release(int slot) = 0; virtual void prepareTick(const Program&, const std::array<float, 128>& cc, float touch) = 0; virtual const Paint& at(int slot, float pitch) = 0; };

struct Machine { float volume = .75f, tune = 0; bool roomy = false, effects = true; };         // roomy: 16 notes whatever the voice needs; otherwise the instrument's own limits

class Engine {
public:
    static constexpr int kNotes = 16;
    Program prog; Machine machine; Painter* painter = nullptr;
    std::array<std::array<float, 128>, 2> userTuning {};
    std::shared_ptr<const Bank> bank = std::make_shared<Bank>();
    std::shared_ptr<Library> library = Library::get();
    std::array<float, 128> cc {}; std::array<bool, 128> moved {}; float bend = 0, touch = 0;

    Engine() { resetControls(); }
    void resetControls() { cc.fill(0); moved.fill(false); cc[2] = cc[4] = cc[7] = cc[11] = 1; bend = touch = 0; poly.fill(0); }
    void control(int n, float v) { cc[(size_t) (n & 127)] = v; moved[(size_t) (n & 127)] = true; }
    // A volume controller that was never moved, or none at all (0), leaves the voice at full volume.
    float volumeControl() const { const int d = prog.c(VolDev); return d == 121 ? touch : d == 0 || !moved[(size_t) d] ? 1 : cc[(size_t) d]; }
    void prepare(double hostRate) {
        host = hostRate; ratio = kRate / hostRate; for (auto& f : fx) f.prepare(); kill(); coupling.fill(0); have = 0; at = 0; hist = {}; histW = 0; direct = std::abs(hostRate - kRate) < .5; opWaves();
        // a windowed sinc in 64 steps between samples
        const double cut = std::min(1., hostRate / kRate) * .94; for (int s = 0; s <= kSteps; ++s) { double sum = 0; for (int i = 0; i < kTaps; ++i) { const double x = i - (kTaps / 2 - 1) - (double) s / kSteps, w = .42 + .5 * std::cos(2 * 3.14159265358979 * x / kTaps) + .08 * std::cos(4 * 3.14159265358979 * x / kTaps), y = std::abs(x) < 1e-9 ? cut : std::sin(3.14159265358979 * cut * x) / (3.14159265358979 * x); fir[(size_t) s][(size_t) i] = (float) (y * w); sum += y * w; } for (auto& c : fir[(size_t) s]) c /= (float) sum; }
        gainNow = machine.volume * machine.volume;
    }
    int latency() const { return direct ? 0 : (int) std::lround(kTaps / 2 / ratio); }
    void ensureWaves() { for (int e = 0; e < 4; ++e) if (prog.e(e, WaveBank) == 0) library->ensure(prog.e(e, WaveNo)); if (prog.c(Mode) == 10) for (auto& d : prog.drum) if (d[DrBank] == 0) library->ensure(d[DrWave]); }

    // ---- playing ----
    void noteOn(int key, int vel) {
        if (vel <= 0) { noteOff(key); return; } const auto& m = modeInfo(prog.c(Mode)); held.push_back({ key, vel }); if (held.size() > 32) held.erase(held.begin());
        if (m.mono) {
            Note& x = notes[0]; for (int i = 1; i < kNotes; ++i) notes[(size_t) i].used = false; const bool sliding = x.used && x.down; const bool glide = prog.c(PortaTime) > 0 && lastKey >= 0 && (sliding || prog.c(PortaMode) == 1);
            const float from = x.used ? x.info.key : (float) lastKey; const bool keep = x.used; begin(x, 0, key, vel, keep); if (glide) x.info.key = from; lastKey = key; return;
        }
        for (auto& x : notes) if (x.used && x.info.played == key && x.down) { x.down = false; releaseNote(x); }
        const int cost = std::max(1, costOf()); int slot = -1, room = machine.roomy || prog.c(Mode) == 10 ? kNotes : std::clamp(16 / cost, 1, kNotes); int busy = 0; for (auto& x : notes) busy += x.used && !x.dying ? 1 : 0;
        if (busy >= room) { int v = -1; for (int i = 0; i < kNotes; ++i) { const auto& x = notes[(size_t) i]; if (!x.used || x.dying) continue; if (v < 0) { v = i; continue; } const auto& y = notes[(size_t) v]; if (x.down != y.down ? !x.down : x.born < y.born) v = i; } if (v >= 0) notes[(size_t) v].dying = true; }
        for (int i = 0; i < kNotes && slot < 0; ++i) if (!notes[(size_t) i].used) slot = i;
        if (slot < 0) { for (int i = 0; i < kNotes; ++i) if (notes[(size_t) i].dying && (slot < 0 || notes[(size_t) i].born < notes[(size_t) slot].born)) slot = i; if (slot < 0) slot = 0; notes[(size_t) slot].used = false; }
        begin(notes[(size_t) slot], slot, key, vel, false); if (prog.c(PortaTime) > 0 && prog.c(PortaMode) == 1 && lastKey >= 0) notes[(size_t) slot].info.key = (float) lastKey; lastKey = key;
    }
    void noteOff(int key) {
        held.erase(std::remove_if(held.begin(), held.end(), [&](auto& h) { return h.first == key; }), held.end());
        if (modeInfo(prog.c(Mode)).mono) { Note& x = notes[0]; if (!x.used || x.info.played != key) return; if (!held.empty()) { const auto h = held.back(); const float from = x.info.key; x.info.played = h.first; x.info.target = (float) h.first; x.info.key = prog.c(PortaTime) > 0 ? from : (float) h.first; lastKey = h.first; return; } x.down = false; if (!pedal) releaseNote(x); return; }
        for (auto& x : notes) if (x.used && x.down && x.info.played == key) { x.down = false; if (!pedal) releaseNote(x); }
    }
    void setPedal(bool on) { pedal = on; if (!on) for (auto& x : notes) if (x.used && !x.down) releaseNote(x); }
    void setPoly(int key, float v) { poly[(size_t) (key & 127)] = v; }
    void allOff(bool now) { held.clear(); pedal = false; if (now) { kill(); return; } for (auto& x : notes) if (x.used) { x.down = false; releaseNote(x); } }
    void kill() { for (auto& x : notes) x.used = false; held.clear(); lastKey = -1; }
    int active() const { int n = 0; for (auto& x : notes) n += x.used; return n; }
    int newest() const { int b = -1; for (int i = 0; i < kNotes; ++i) if (notes[(size_t) i].used && (b < 0 || notes[(size_t) i].born > notes[(size_t) b].born)) b = i; return b; }
    float opMeter(int e, int o) const { const int n = newest(); return n < 0 ? 0 : notes[(size_t) n].el[e].gain[o]; }

    // ---- sound. Second pair: what elements send to output 2 (null: both pairs come out together) ----
    void process(float* L, float* R, int n, float* L2 = nullptr, float* R2 = nullptr) {
        routes(); const float target = machine.volume * machine.volume;
        for (int i = 0; i < n; ++i) {
            float o[4];
            if (direct) { if (at >= have) { tick(); at = 0; have = kTick; } for (int c = 0; c < 4; ++c) o[c] = block[c][at]; ++at; }
            else {
                while (frac >= 1) { if (at >= have) { tick(); at = 0; have = kTick; } histW = (histW + 1) % kTaps; for (int c = 0; c < 4; ++c) hist[(size_t) c][(size_t) histW] = hist[(size_t) c][(size_t) (histW + kTaps)] = block[c][at]; ++at; frac -= 1; }
                const float p = (float) frac * kSteps; const int s = std::min((int) p, kSteps - 1); const float w = p - (float) s; const float* a = fir[(size_t) s].data(); const float* b = fir[(size_t) s + 1].data(); const int ch = L2 ? 4 : 4;
                for (int c = 0; c < ch; ++c) { const float* h = &hist[(size_t) c][(size_t) histW + 1]; float y = 0, z = 0; for (int k = 0; k < kTaps; ++k) { y += h[k] * a[k]; z += h[k] * b[k]; } o[c] = y + w * (z - y); } frac += ratio;
            }
            gainNow += .001f * (target - gainNow); if (L2) { L[i] = o[0] * gainNow; R[i] = o[1] * gainNow; L2[i] = o[2] * gainNow; R2[i] = o[3] * gainNow; } else { L[i] = (o[0] + o[2]) * gainNow; R[i] = (o[1] + o[3]) * gainNow; }
        }
    }
    struct Note { bool used = false, down = false, dying = false; float die = 1; long long born = 0; NoteInfo info; ElementVoice el[4]; WavePtr drumKeep; int drumKey = -1; float drumGain = 0; };
    std::array<Note, kNotes> notes;

private:
    static constexpr int kTaps = 32, kSteps = 64;
    double host = 48000, ratio = 1, frac = 1; bool direct = true, pedal = false; int have = 0, at = 0, histW = 0, lastKey = -1; float block[4][kTick] {}, gainNow = .64f; long long clock = 0;
    std::array<std::array<float, kTaps>, kSteps + 1> fir {}; std::array<std::array<float, 2 * kTaps + 1>, 4> hist {};
    std::vector<std::pair<int, int>> held; std::array<float, 128> poly {}; Route rt[4]; std::array<float, 128> tuningNow {}; int tuningShown = -1; std::array<float, 128> seenUser {}; FxUnit fx[2]; Lfo fxLfo; float fxAge = 0; make::Rng rnd { 4711 };

    int costOf() const { const auto& m = modeInfo(prog.c(Mode)); int a = 0, w = 0; for (int e = 0; e < m.elements; ++e) (m.afm[e] ? a : w)++; return std::max(a, w); }
    void routes() { for (int e = 0; e < 4; ++e) rt[e] = routeOf(prog, e); const int t = prog.c(Tuning); if (t < 2) tuningNow = userTuning[(size_t) t]; else if (t != tuningShown) tuningNow = tuningCents(t); tuningShown = t; }
    void begin(Note& x, int slot, int key, int vel, bool keep) {
        if (!keep) { for (auto& e : x.el) e.on = false; } auto& i = x.info; i.fresh = !keep; i.played = key; i.target = i.key = (float) key; i.vel = std::clamp(vel, 1, 127); i.seed = (uint32_t) (++clock) * 2654435761u; i.random = rnd(); i.cc = &cc; i.tuning = &tuningNow; i.touch = 0; i.bend = bend; i.master = machine.tune / 100;
        x.used = x.down = true; x.dying = false; x.die = 1; x.born = clock; x.drumKey = -1; routes(); fxLfo.age = held.size() <= 1 ? 0 : fxLfo.age;
        if (prog.c(Mode) == 10) { startDrum(x, key); return; }
        const auto& m = modeInfo(prog.c(Mode)); for (int e = 0; e < m.elements; ++e) { const bool hit = key >= prog.e(e, NoteLow) && key <= prog.e(e, NoteHigh) && vel >= prog.e(e, VelLow) && vel <= prog.e(e, VelHigh); if (hit) x.el[e].start(prog, e, i, m.afm[e], keep); else if (keep) x.el[e].release(); else x.el[e].on = false; }
        if (painter) painter->start(slot, key, vel, keep);
    }
    void startDrum(Note& x, int key) {
        const int k = key - kDrumLow; if (k < 0 || k >= kDrumKeys) { x.used = false; return; } const auto& d = prog.drum[(size_t) k]; if (d[DrGroup]) for (auto& y : notes) if (&y != &x && y.used && y.drumKey >= 0 && prog.drum[(size_t) y.drumKey][DrGroup]) y.dying = true;
        x.drumKey = k; auto& e = x.el[0]; e = ElementVoice(); e.on = true; e.released = false;
    }
    void releaseNote(Note& x) { if (x.drumKey >= 0) { if (x.el[0].smp && x.el[0].smp->loops()) x.dying = true; return; } for (auto& e : x.el) if (e.on) e.release(); if (painter) painter->release((int) (&x - notes.data())); }
    const Wave* waveOf(int b, int no) const { if (b == 0) return library->at(no); const auto& a = b == 1 ? bank->card : bank->yours; return no >= 1 && no <= (int) a.size() ? a[(size_t) no - 1].get() : nullptr; }

    std::array<float, 8> coupling {};
    void tick() {
        float send[4][kTick] {}, dry[4][kTick] {}; const auto& m = modeInfo(prog.c(Mode)); if (painter) painter->prepareTick(prog, cc, touch); static const Paint still; const int zone = prog.c(TouchZone), split = prog.c(TouchSplit); int top = -1, bottom = 200; for (auto& x : notes) if (x.used && x.down) { top = std::max(top, x.info.played); bottom = std::min(bottom, x.info.played); }
        const float volume = (float) prog.c(Volume) / 127 * ((float) prog.c(VolLow) + (127 - (float) prog.c(VolLow)) * volumeControl()) / 127 * cc[7] * cc[11];
        for (int s = 0; s < kNotes; ++s) {
            Note& x = notes[(size_t) s]; if (!x.used) continue; auto& i = x.info; i.bend = bend; i.master = machine.tune / 100; const int k = i.played; const bool hit = zone == 0 || (zone == 1 && k == top) || (zone == 2 && k == bottom) || (zone == 3 && k >= split) || (zone == 4 && k < split); i.touch += .15f * (std::max(hit ? touch : 0.f, poly[(size_t) (k & 127)]) - i.touch);
            if (i.key != i.target) { const float speed = 60.f / (.02f + 4 * std::pow((float) prog.c(PortaTime) / 127, 2.4f)) * (float) kTick / (float) kRate; i.key = std::abs(i.target - i.key) <= speed || prog.c(PortaTime) == 0 ? i.target : i.key + (i.target > i.key ? speed : -speed); }
            const Paint& paint = painter ? painter->at(s, i.key) : still; if (x.dying) x.die = std::max(0.f, x.die - .16f);
            if (x.drumKey >= 0) { drum(x, volume * paint.gain, dry, send); continue; }
            float out[4][kTick]; bool alive = false, have4[4] {}; float tap[kTick];
            // samples that feed operators come first, unless the sample element is itself set to play the operators
            for (int pass = 0; pass < 2; ++pass) for (int e = 0; e < m.elements; ++e) {
                ElementVoice& v = x.el[e]; if (!v.on || have4[e]) continue; const int half = m.elements / 2; const bool hybrid = prog.c(Mode) == 8 || prog.c(Mode) == 9, afm = m.afm[e]; const int partner = hybrid ? (afm ? e + half : e - half) : -1; const bool wantsAfm = hybrid && !afm && prog.e(e, WaveBank) == 2 && x.el[partner].on;
                if (pass == 0 && (afm || wantsAfm)) continue; v.controls(prog, e, i, paint); bool on;
                if (!afm) on = v.awm(prog, e, i, paint, sampleFor(prog.e(e, WaveBank), prog.e(e, WaveNo), prog.e(e, WaveFixed) ? prog.e(e, WaveNote) : (int) std::lround(i.target) + prog.e(e, Shift)), wantsAfm && have4[partner] ? out[partner] : nullptr, out[e], false);
                else {
                    bool taps = false; for (int o = 0; o < 6; ++o) taps |= rt[e].in0[o] == 2 || rt[e].in1[o] == 2; const float* in = nullptr;
                    if (taps) { if (hybrid && x.el[partner].on && prog.e(partner, WaveBank) != 2) { if (have4[partner]) in = out[partner]; } else { v.awm(prog, e, i, paint, sampleFor(prog.e(e, WaveBank), prog.e(e, WaveNo), prog.e(e, WaveFixed) ? prog.e(e, WaveNote) : (int) std::lround(i.target) + prog.e(e, Shift)), nullptr, tap, true); in = tap; } }
                    on = v.operators(prog, e, i, paint, rt[e], in, out[e]); v.filters(prog, prog.v.data() + elementAt(e), i, paint, out[e], v.flt, true);
                }
                have4[e] = true; if (on) alive = true; else if (v.released || (!afm && v.ended)) { float pk = 0; for (float q : out[e]) pk = std::max(pk, std::abs(q)); if (pk < 1e-5f) v.on = false; else alive = true; } else alive = true;
            }
            const float d1 = x.die; for (int e = 0; e < m.elements; ++e) if (have4[e]) mix(x.el[e], e, out[e], i, volume * d1 * paint.gain * (m.afm[e] ? .56f : .36f), dry, send);
            if (paint.toneL && paint.toneLevel > 0 && x.used) { const float g = paint.toneLevel * volume * d1 * paint.gain * .4f; float pk = 0; for (int n = 0; n < kTick; ++n) { const float l = paint.toneL[n] * g, r = paint.toneR[n] * g; dry[0][n] += l; dry[1][n] += r; pk = std::max(pk, std::abs(l) + std::abs(r)); for (auto& q : send) q[n] += .5f * (l + r); } alive |= x.down || pk > 1e-4f; }
            if (!alive || x.die <= 0) x.used = false;
        }
        // A capacitor at the output, as on any instrument: FM makes standing offsets that nobody hears but that eat the headroom.
        for (int c = 0; c < 4; ++c) for (int w = 0; w < 2; ++w) { float* b = w ? send[c] : dry[c]; float& z = coupling[(size_t) (c + 4 * w)]; for (int n = 0; n < kTick; ++n) { z += .00065f * (b[n] - z); b[n] -= z; } }
        effects(dry, send); for (int c = 0; c < 4; ++c) for (int n = 0; n < kTick; ++n) { const float q = block[c][n]; if (!(std::abs(q) < 60)) block[c][n] = 0; }
    }
    const Sample* sampleFor(int b, int no, int key) const { const Wave* w = waveOf(b, no); return w ? w->at(key) : nullptr; }
    void mix(ElementVoice& v, int e, const float* x, const NoteInfo& n, float level, float (&dry)[4][kTick], float (&send)[4][kTick]) {
        const int16_t* q = prog.v.data() + elementAt(e); const float l = q[Level] ? dbGain(-.4f * (127 - (float) q[Level])) * level : 0; const float a = (v.panPos + 1) * .25f * kPi, tl = l * std::cos(a) * 1.414f, tr = l * std::sin(a) * 1.414f;
        const float sv = q[SendVel] >= 0 ? 1 - (float) q[SendVel] / 7 * (1 - (float) n.vel / 127) : 1 + (float) q[SendVel] / 7 * (float) n.vel / 127, sk = std::clamp(1 + (float) q[SendScale] / 7 * (n.key - 60) / 36, 0.f, 1.5f); const float ts = l * (float) q[SendLevel] / 127 * sv * sk;
        if (v.panL == 0 && v.panR == 0 && v.sendGain == 0) { v.panL = tl; v.panR = tr; v.sendGain = ts; }
        const float dl = (tl - v.panL) / kTick, dr = (tr - v.panR) / kTick, ds = (ts - v.sendGain) / kTick; const float o1 = q[Out1] ? .5f : 0, o2 = q[Out2] ? .5f : 0;
        for (int i = 0; i < kTick; ++i) { v.panL += dl; v.panR += dr; v.sendGain += ds; const float a1 = x[i] * v.panL, b1 = x[i] * v.panR, s = x[i] * v.sendGain; dry[0][i] += a1 * o1; dry[1][i] += b1 * o1; dry[2][i] += a1 * o2; dry[3][i] += b1 * o2; for (int k = 0; k < 4; ++k) if (q[Send1 + k]) send[k][i] += s; }
    }
    void drum(Note& x, float volume, float (&dry)[4][kTick], float (&send)[4][kTick]) {
        const auto& d = prog.drum[(size_t) x.drumKey]; auto& v = x.el[0]; float b[kTick]; const Sample* s = sampleFor(d[DrBank] == 2 ? 3 : d[DrBank], d[DrWave], 60 + d[DrShift]); if (s != v.smp) { v.smp = s; v.pos = 0; v.ended = !s; } if (!s || v.ended) { x.used = false; return; }
        v.read(*s, std::exp2(((float) d[DrShift] + (float) d[DrTune] / 64 + machine.tune / 100 + (s->key == 60 ? 0.f : 60 - s->key)) / 12) * s->rate / (float) kRate, b); const float g = volume * x.die * .55f * dbGain(-.4f * (127 - (float) d[DrLevel])) * (.1f + .9f * std::pow((float) x.info.vel / 127, 1.5f)), a = ((float) d[DrPan] / 32 + 1) * .25f * kPi, l = g * std::cos(a) * 1.414f, r = g * std::sin(a) * 1.414f;
        for (int i = 0; i < kTick; ++i) { const float p = b[i] * l * .5f, q = b[i] * r * .5f; if (d[DrOut1]) { dry[0][i] += p; dry[1][i] += q; for (int k = 0; k < 2; ++k) send[k][i] += b[i] * g; } if (d[DrOut2]) { dry[2][i] += p; dry[3][i] += q; for (int k = 2; k < 4; ++k) send[k][i] += b[i] * g; } }
        if (x.die <= 0) x.used = false;
    }
    void effects(const float (&dry)[4][kTick], const float (&send)[4][kTick]) {
        const int mode = machine.effects ? prog.c(FxMode) : 0; if (mode == 0) { for (int c = 0; c < 4; ++c) std::copy(dry[c], dry[c] + kTick, block[c]); return; }
        float par[2][10], lv[4], mixLevel = (float) prog.c(Fx2Mix) / 100, w1 = (float) prog.c(Wet1) / 100, w2 = (float) prog.c(Wet2) / 100; for (int i = 0; i < 10; ++i) { par[0][i] = (float) prog.c(Fx1P1 + i); par[1][i] = (float) prog.c(Fx2P1 + i); } lv[0] = (float) prog.c(Fx1L1) / 100; lv[1] = (float) prog.c(Fx1L2) / 100; lv[2] = (float) prog.c(Fx2L1) / 100; lv[3] = (float) prog.c(Fx2L2) / 100;
        const float lfo = fxLfo.tick(prog.c(FxLfoWave), lfoHz(prog.c(FxLfoSpeed)), (float) kTick / (float) kRate) * fxLfo.fade(prog.c(FxLfoDelay)); const int nw = newest();
        for (int c = 0; c < 2; ++c) { const int o = c * 4, dev = prog.c(Ctl1Dev + o), target = prog.c(Ctl1Par + o); if (!target) continue; const float v = dev == 121 ? touch : dev == 122 ? (nw < 0 ? 0 : (float) notes[(size_t) nw].info.vel / 127) : dev == 123 ? (nw < 0 ? .5f : notes[(size_t) nw].info.key / 127) : dev == 124 ? .5f + .5f * lfo : cc[(size_t) std::min(dev, 127)];
            const float t = ((float) prog.c(Ctl1Min + o) + v * (float) (prog.c(Ctl1Max + o) - prog.c(Ctl1Min + o))) / 99; if (target <= 10) par[0][target - 1] = t * 10000; else if (target <= 20) par[1][target - 11] = t * 10000; else if (target <= 24) lv[target - 21] = t; else (target == 25 ? mixLevel : target == 26 ? w1 : w2) = t; if (target == 26) w2 = t; }
        float a[2][kTick], b[2][kTick], in[2][kTick]; fx[0].run(prog.c(Fx1Type), par[0], lv[0], lv[1], send[0], send[1], a[0], a[1]);
        if (mode == 1) { for (int i = 0; i < kTick; ++i) { in[0][i] = a[0][i] + send[2][i]; in[1][i] = a[1][i] + send[3][i]; } fx[1].run(prog.c(Fx2Type), par[1], lv[2], lv[3], in[0], in[1], b[0], b[1]); for (int i = 0; i < kTick; ++i) for (int c = 0; c < 2; ++c) a[c][i] += mixLevel * (b[c][i] - a[c][i]); }
        else { fx[1].run(prog.c(Fx2Type), par[1], lv[2], lv[3], send[2], send[3], b[0], b[1]); for (int i = 0; i < kTick; ++i) for (int c = 0; c < 2; ++c) a[c][i] += mixLevel * b[c][i]; }
        const float d1 = std::min(1.f, 2 * (1 - w1)), e1 = std::min(1.f, 2 * w1) * .5f, d2 = std::min(1.f, 2 * (1 - w2)), e2 = std::min(1.f, 2 * w2) * .5f;
        for (int i = 0; i < kTick; ++i) { block[0][i] = dry[0][i] * d1 + a[0][i] * e1; block[1][i] = dry[1][i] * d1 + a[1][i] * e1; block[2][i] = dry[2][i] * d2 + a[0][i] * e2; block[3][i] = dry[3][i] * d2 + a[1][i] * e2; }
    }
};
} // namespace kg
