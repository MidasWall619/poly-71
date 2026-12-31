// The instrument: two keyboards, each split in two, up to four sounds on every part, and one pool of oscillators for all of it.
#pragma once
#include <memory>
#include "Output.h"
#include "Band.h"
namespace ads {
enum Tuning { Equal, Just, Pythagorean, Meantone, Werckmeister, QuarterTones, Nineteen, BohlenPierce, kTunings };
enum ArpWay { ArpUp, ArpDown, ArpUpDown, ArpRandom, ArpPlayed };
inline double tuningCents(int kind, int stepsFromRoot) {       // from the root key
    static const double t[4][12] = { { 0, 111.73, 203.91, 315.64, 386.31, 498.04, 590.22, 701.96, 813.69, 884.36, 1017.60, 1088.27 }, { 0, 113.69, 203.91, 294.13, 407.82, 498.04, 611.73, 701.96, 815.64, 905.87, 996.09, 1109.78 },
        { 0, 76.05, 193.16, 310.26, 386.31, 503.42, 579.47, 696.58, 772.63, 889.74, 1006.84, 1082.89 }, { 0, 90.22, 192.18, 294.13, 390.22, 498.04, 588.27, 696.09, 792.18, 888.27, 996.09, 1092.18 } };
    const int o = (int) std::floor(stepsFromRoot / 12.), k = stepsFromRoot - o * 12;
    switch (kind) { case Just: case Pythagorean: case Meantone: case Werckmeister: return o * 1200. + t[kind - Just][k]; case QuarterTones: return stepsFromRoot * 50.; case Nineteen: return stepsFromRoot * 1200. / 19; case BohlenPierce: return stepsFromRoot * 1901.955 / 13; default: return stepsFromRoot * 100.; }
}
struct Perf {
    float volume = .7f, lower = 1, upper = 1, vibDepth = 0, vibRate = 5.5f, wheelSense = .5f, timbre = 1, glide = 0, tune = 0, touch = 0, release[2] { 1, 1 }, bend[2] { 2, 2 }; int transpose = 0, temperament = Equal, root = 0;
    int cards = 256, splitLower = 60, splitUpper = 60; bool solo[kSecs] {}, hold[kSecs] {}, roll[kSecs] {}, arp[kSecs] {}; int arpWay = ArpUp, arpOctaves = 1; float arpGate = .6f; double bpm = 120, arpBeats[2] { .25, .25 };          // [2]: lower and upper keyboard, as on the panel
    Service service;
};
class Engine {
public:
    static constexpr int kVoices = 256; Perf perf;
    Engine() : ens(std::make_shared<Ensemble>()) { voices.resize(kVoices); scratch.reserve(64); for (auto& s : sec) { s.keys.reserve(64); s.latched.reserve(64); s.sounding.reserve(64); } allOff(true); }
    void prepare(double hostRate) { host = hostRate; service = perf.service; for (int i = 0; i < 4; ++i) smooth[i].prepare(host, i & 2 ? kRate : kMeasuredClock, i & 1); for (auto& t : iron) t.prepare(host); for (auto& h : hist) h.assign((size_t) kHist, 0.f); have = Smoother::kTaps; pos = Smoother::kTaps / 2; allOff(true); tick = 0; vib = 0; beat = 0; shownStep[0] = shownStep[1] = -1; }
    double clockHz() const { return service.sheetClock ? kRate : kMeasuredClock; }
    int latency() const { return (int) std::lround((Smoother::kTaps / 2 - 1) * host / kRate); }
    std::shared_ptr<const Ensemble> swapEnsemble(std::shared_ptr<const Ensemble> e) { std::swap(ens, e); for (auto& v : voices) if (v.on) { auto& s = slotOf(v); const int n = s.sound.count; if (!s.on) fade(v); if (n != v.count) { for (int i = v.count; i < n; ++i) startOsc(v, i, true);
        v.count = n; } } return e; }
    const Ensemble& ensemble() const { return *ens; }
    // The parts of a piece stand behind the four of the keyboards: section kSecs + part. They answer to velocity and to swells, which the keyboards never do.
    std::shared_ptr<const Band> swapBand(std::shared_ptr<const Band> b) { for (auto& v : voices) if (v.sec >= kSecs) v.on = false; std::swap(band, b); return b; }
    void bandOn(int part, int key, float velocity) { if (!band || part >= (int) band->parts.size()) return; bandOff(part, key); vel[key & 127] = 1; startSlot(kSecs + part, 0, key & 127, key & 127); newest->touch = velocity; for (int i = 0; i < newest->count; ++i) startOsc(*newest, i, false); }
    void bandOff(int part, int key) { stop(kSecs + part, key & 127); }
    void bandSwell(int part, float x) { swell[part & (kBand - 1)] = x; }
    void bandQuiet() { for (auto& v : voices) if (v.on && v.held && v.sec >= kSecs) release(v); }
    void bandSilence(uint32_t parts) { silent = parts; }
    uint32_t bandSounds() const { uint32_t m = 0; for (auto& v : voices) if (v.on && v.held && v.sec >= kSecs) m |= 1u << (v.sec - kSecs); return m; }

    void noteOn(int manual, int note, float velocity) {
        note &= 127; const int s = manual ? (note < perf.splitUpper ? UpperL : UpperR) : (note < perf.splitLower ? LowerL : LowerR);
        if (where[manual][note] >= 0) noteOff(manual, note);
        where[manual][note] = (int8_t) s; vel[note] = velocity; press(s, note);
        const int c = ens->sec[(size_t) s].couple; if (c >= 0 && c != s) press(c, note);
    }
    void noteOff(int manual, int note) { note &= 127; const int s = where[manual][note]; if (s < 0) return; where[manual][note] = -1; lift(s, note); const int c = ens->sec[(size_t) s].couple; if (c >= 0 && c != s) lift(c, note); }
    void setBend(float x) { bend[0] = bend[1] = x; } void setBend(int manual, float x) { bend[manual] = x; }
    void setWheel(float x) { wheel = x; }
    void setPedal(bool on) { pedal = on; if (!on) for (int s = 0; s < kSecs; ++s) if (!latched(s)) letGo(s); }
    double beatNow() const { return beat; }
    void setBeat(double b) { beat = b; }                       // where the host's song is, in quarter notes
    void allOff(bool now) { for (auto& w : where) for (auto& x : w) x = -1; for (auto& s : sec) { s.keys.clear(); s.latched.clear(); s.step = 0; s.sounding.clear(); } pedal = false; for (auto& v : voices) if (v.on) { if (now) v.on = false; else release(v); } }

    void process(float* l, float* r, int n) {
        applyService(); const double step = clockHz() / host;
        while (n > 0) {
            const int part = std::min(n, 256); const int need = (int) (pos + step * part) + Smoother::kTaps / 2 + 2; if (need > have) { core(need - have); }
            const float g = perf.volume * perf.volume * 2;
            for (int i = 0; i < part; ++i) { const int k = (int) pos; const double f = pos - k; for (int c = 0; c < 2; ++c) { float y = smooth[(service.sheetClock ? 2 : 0) + service.filter].read(hist[c].data() + k, f); if (service.transformer) y = iron[c].run(y); (c ? r : l)[i] = y * g; } pos += step; }
            const int drop = (int) pos - Smoother::kTaps / 2; if (drop > 0) { for (auto& h : hist) std::memmove(h.data(), h.data() + drop, (size_t) (have - drop) * sizeof(float)); have -= drop; pos -= drop; }
            l += part; r += part; n -= part;
        }
    }
    int activeVoices() const { int n = 0; for (auto& v : voices) n += v.on; return n; }
    int oscillatorsInUse() const { int n = 0; for (auto& v : voices) if (v.on && !v.fading) n += v.count; return n; }
    float peak(int c) { const float p = peaks[c]; peaks[c] = 0; return p; }
    bool clipped() { const bool c = clip; clip = false; return c; }
    // Where the newest voice of this slot stands: for the screen.
    bool look(int s, int t, int osc, bool pitch, float& value, int& point) const { const Voice* b = nullptr; for (auto& v : voices) if (v.on && !v.fading && v.sec == s && v.slot == t && (!b || v.age > b->age)) b = &v; if (!b || osc >= b->count) return false; auto& q = b->run[(size_t) osc]; value = pitch ? (float) (q.hz.value / (double) kHz / std::max(1e-9, q.base)) : (float) (q.amp.value / (double) kFull / std::max(1e-9, q.scale)); point = pitch ? q.f.at : q.a.at; return true; }
private:
    static constexpr int kHist = 4096;
    struct Voice { bool on = false, held = false, fading = false; int sec = 0, slot = 0, key = 0, note = 0, count = 0, glide = 0, glideWait = 0; uint64_t age = 0; float touch = 1, gain = 1, gainL = 0, gainR = 0; std::array<Run, kOscs> run; };
    struct Part { std::vector<int> keys, latched, sounding; int step = 0, rollAt = 0, last = -1; double gateEnd = -1; };
    const Slot& slotOf(const Voice& v) const { return slotAt(v.sec, v.slot); }
    const Slot& slotAt(int s, int t) const { return s >= kSecs ? band->parts[(size_t) (s - kSecs)].slot : ens->sec[(size_t) s].slot[(size_t) t]; }
    bool latched(int s) const { return perf.hold[s] || pedal; }

    // ---- keys
    void press(int s, int note) {
        auto& p = sec[(size_t) s]; if (p.keys.empty() && latched(s) && perf.arp[s]) { p.latched.clear(); p.step = 0; }
        if (p.keys.size() < 64) p.keys.push_back(note);
        if (perf.arp[s]) { add(p.latched, note); if (p.keys.size() == 1 && !hostRuns) { p.step = 0; const double b = perf.arpBeats[s / 2]; beat = std::ceil(beat / b) * b; shownStep[0] = shownStep[1] = -1; } return; } chord(s, note);
    }
    void lift(int s, int note) { auto& p = sec[(size_t) s]; if (auto i = std::find(p.keys.begin(), p.keys.end(), note); i != p.keys.end()) p.keys.erase(i); if (latched(s)) return; drop(p.latched, note); if (!perf.arp[s]) stop(s, note); }
    void letGo(int s) { auto& p = sec[(size_t) s]; p.latched = p.keys; if (perf.arp[s]) return; for (auto& v : voices) if (v.on && v.held && v.sec == s && std::find(p.keys.begin(), p.keys.end(), v.key) == p.keys.end()) release(v); }
    static void add(std::vector<int>& v, int n) { if (std::find(v.begin(), v.end(), n) == v.end() && v.size() < 64) v.push_back(n); }
    static void drop(std::vector<int>& v, int n) { v.erase(std::remove(v.begin(), v.end(), n), v.end()); }
    void chord(int s, int key) { if (perf.solo[s]) for (auto& v : voices) if (v.on && v.held && v.sec == s) release(v); for (int k : ens->sec[(size_t) s].chord) start(s, key, key + k); sec[(size_t) s].last = key; }
    void stop(int s, int key) { for (auto& v : voices) if (v.on && v.held && v.sec == s && v.key == key) release(v); }

    void start(int s, int key, int note) {
        auto& slots = ens->sec[(size_t) s].slot; auto& p = sec[(size_t) s]; int from = 0, to = kSlots;
        if (perf.roll[s]) { for (int i = 0; i < kSlots; ++i) { const int k = (p.rollAt + i) % kSlots; if (slots[(size_t) k].on) { from = k; to = k + 1; break; } } if (key == note || ens->sec[(size_t) s].chord.back() == note - key) p.rollAt = from + 1; }
        for (int t = from; t < to; ++t) if (slots[(size_t) t].on) startSlot(s, t, key, note);
    }
    void startSlot(int s, int t, int key, int note) {
        const auto& sl = slotAt(s, t); const int need = sl.sound.count; int used = oscillatorsInUse();
        while (used + need > perf.cards) { Voice* w = nullptr; for (auto& v : voices) if (v.on && !v.fading && (!w || std::make_pair(v.held, v.age) < std::make_pair(w->held, w->age))) w = &v; if (!w) break; used -= w->count; fade(*w); }
        Voice* v = nullptr; for (auto& x : voices) if (!x.on) { v = &x; break; }
        if (!v) { for (auto& x : voices) if (!v || std::make_pair(!x.fading, x.age) < std::make_pair(!v->fading, v->age)) v = &x; }
        *v = Voice(); newest = v; v->on = v->held = true; v->sec = s; v->slot = t; v->key = key; v->note = std::clamp(note + sl.transpose, -12, 150); v->count = need; v->age = ++clock; v->touch = 1 - perf.touch * (1 - vel[key & 127]);
        if (s < kSecs && perf.glide > .5f && sec[(size_t) s].last >= 0) v->glide = std::clamp(sec[(size_t) s].last - key, -60, 60); v->glideWait = glideSamples();
        for (int i = 0; i < need; ++i) startOsc(*v, i, false);
    }
    int glideSamples() const { return std::max(1, (int) (clockHz() / std::max(1.f, perf.glide))); }            // steps a second
    double noteHz(int note) const { const int k = note + perf.transpose - 60 - perf.root; const double root = tuningCents(Equal, perf.root + 60 - 69); return 440 * std::exp2((tuningCents(perf.temperament, k) + root + perf.tune) / 1200); }
    static double oscBase(const Osc& o, double hz) { return std::min(17000., (o.fixed ? 100. * o.ratio : hz * o.ratio) * std::exp2(o.fine / 1200)); }
    static double oscScale(const Osc& o, int note, float touch) { return o.level * std::min(1., std::pow(10., o.keyScale * (note - 60) / 240.)) * touch; }
    void startOsc(Voice& v, int i, bool late) {
        auto& q = v.run[(size_t) i]; const auto& o = slotOf(v).sound.osc[(size_t) i]; q = Run(); q.seed = (uint32_t) (v.age * 7919 + (uint64_t) i * 104729) | 1u; q.phase = (uint32_t) (int64_t) (o.phase * 4294967296.); q.base = oscBase(o, noteHz(v.note + v.glide)); q.scale = oscScale(o, v.note, v.touch);
        q.hz.value = q.hz.goal = toHz(q.base * o.pitch.start); q.a = begin(o.amp); q.f = begin(o.pitch); if (late && !v.held) { q.a.stage = Walker::Done; }
        q.amp.value = q.amp.goal = toAmp(o.amp.start * q.scale); if (q.a.left == 0) next(q, o, false, v); if (q.f.left == 0) next(q, o, true, v);
    }
    Walker begin(const Env& e) { Walker w; w.stage = Walker::Wait; w.at = -1; w.left = samples(e.delay); return w; }
    int samples(float s) const { return (int) std::lround(s * clockHz() / guess::kTick) * guess::kTick; }
    int toHz(double hz) const { return (int) std::clamp(hz * kHz, 0., (double) kTopHz); }
    static int toAmp(double a) { return (int) std::clamp(a * kFull, 0., (double) kFull); }
    // The control processor's part: the next point of an envelope goes into the hardware.
    void next(Run& q, const Osc& o, bool pitch, const Voice& v) {
        const Env& e = pitch ? o.pitch : o.amp; auto& w = pitch ? q.f : q.a; auto& r = pitch ? q.hz : q.amp; const int step = pitch ? kMaxHzStep : kMaxAmpStep;
        while (true) {
            const int to = w.at + 1; if ((!w.released && w.at >= e.s) || to >= e.n) { w.stage = w.released ? Walker::Done : Walker::Held; if (w.stage == Walker::Done && !pitch && r.goal > 0) r.go(0, 352, step); return; }
            w.at = to; w.stage = Walker::Run; const auto& p = e.p[(size_t) to]; const int n = std::max(1, samples(p.time * (w.released && v.sec < kSecs ? perf.release[v.sec / 2] : 1.f))); r.go(pitch ? toHz(q.base * p.level) : toAmp(p.level * q.scale), n, step); w.left = n; return;
        }
    }
    void release(Voice& v) { if (!v.held) return; v.held = false; const auto& s = slotOf(v).sound; for (int i = 0; i < v.count; ++i) { auto& q = v.run[(size_t) i]; const auto& o = s.osc[(size_t) i]; for (bool pitch : { false, true }) { auto& w = pitch ? q.f : q.a; w.released = true; w.at = std::max(w.at, (pitch ? o.pitch : o.amp).s); next(q, o, pitch, v); } } }
    void fade(Voice& v) { if (v.fading) return; v.fading = true; v.held = false; for (int i = 0; i < v.count; ++i) { auto& q = v.run[(size_t) i]; q.a.stage = Walker::Done; q.a.released = true; q.a.left = 0; q.amp.go(0, 106, kMaxAmpStep); } }

    // ---- once every millisecond
    void control() {
        const double dt = guess::kTick / clockHz(); vib += dt * perf.vibRate; vib -= std::floor(vib); const double tri = vib < .5 ? 4 * vib - 1 : 3 - 4 * vib;
        const double cents = tri * 100 * (perf.vibDepth + perf.wheelSense * wheel) ; pitchMul[2] = 4294967296. / (clockHz() * kHz); for (int m = 0; m < 2; ++m) pitchMul[m] = std::exp2((cents + bend[m] * perf.bend[m] * 100) / 1200) * 4294967296. / (clockHz() * kHz);
        for (int s = 0; s < kSecs; ++s) { if (wasHeld[s] && !perf.hold[s] && !pedal) letGo(s); wasHeld[s] = perf.hold[s]; if (wasArp[s] != perf.arp[s]) { wasArp[s] = perf.arp[s]; auto& p = sec[(size_t) s]; for (auto& v : voices) if (v.on && v.held && v.sec == s) release(v); p.sounding.clear(); p.latched.clear(); if (perf.arp[s]) p.latched = p.keys; } }
        arpeggiate(dt);
        for (auto& v : voices) if (v.on) {
            const auto& sl = slotOf(v); const auto& sound = sl.sound;
            if (v.glide != 0 && (v.glideWait -= guess::kTick) <= 0) { v.glide += v.glide > 0 ? -1 : 1; v.glideWait += glideSamples(); } if (perf.glide <= .5f) v.glide = 0;
            const double hz = noteHz(v.note + v.glide); bool alive = false;
            for (int i = 0; i < v.count; ++i) {
                auto& q = v.run[(size_t) i]; const auto& o = sound.osc[(size_t) i]; if (const double b = oscBase(o, hz); std::abs(b - q.base) > 1e-6 * b) { const double m = q.base > 0 ? b / q.base : 1; q.hz.value = toHz(q.hz.value / (double) kHz * m); q.hz.goal = toHz(q.hz.goal / (double) kHz * m); q.hz.step = (int) std::clamp(q.hz.step * m, q.hz.step > 0 ? 1. : 0., (double) kMaxHzStep); q.base = b; }
                if (!v.fading) {
                    q.scale = oscScale(o, v.note, v.touch);
                    if (q.a.stage == Walker::Held) { const int g = toAmp(o.amp.p[(size_t) std::clamp(q.a.at, 0, o.amp.n - 1)].level * q.scale); if (g != q.amp.goal) q.amp.go(g, 704, kMaxAmpStep); } else if (q.a.stage != Walker::Done && (q.a.left -= guess::kTick) <= 0) next(q, o, false, v);
                    if (q.f.stage == Walker::Held) { const int g = toHz(q.base * o.pitch.p[(size_t) std::clamp(q.f.at, 0, o.pitch.n - 1)].level); if (std::abs(g - q.hz.goal) > 1) q.hz.go(g, 704, kMaxHzStep); } else if (q.f.stage != Walker::Done && (q.f.left -= guess::kTick) <= 0) next(q, o, true, v);
                }
                alive |= o.to == 0 && (q.amp.value > 0 || q.amp.goal > 0 || (!v.fading && (q.a.stage == Walker::Wait || q.a.stage == Walker::Run)));
            }
            const float sg = v.sec >= kSecs ? (silent >> (v.sec - kSecs) & 1 ? 0.f : sl.volume * swell[v.sec - kSecs]) : (v.sec < 2 ? perf.lower : perf.upper) * sl.volume; v.gainL = sl.out != 2 ? sg : 0; v.gainR = sl.out != 1 ? sg : 0; if (!alive) v.on = false;
        }
    }
    void arpeggiate(double dt) {
        beat += dt * perf.bpm / 60; bool isNew[2]; double ats[2]; for (int m = 0; m < 2; ++m) { ats[m] = beat / perf.arpBeats[m]; const auto now = (long long) std::floor(ats[m] + 1e-9); isNew[m] = now != shownStep[m]; shownStep[m] = now; }
        for (int s = 0; s < kSecs; ++s) {
            auto& p = sec[(size_t) s]; const bool fresh = isNew[s / 2]; const double at = ats[s / 2]; const auto step = shownStep[s / 2]; if (!p.sounding.empty() && (fresh || at - (double) step > perf.arpGate || !perf.arp[s])) { for (int k : p.sounding) stop(s, k); p.sounding.clear(); }
            if (!perf.arp[s] || !fresh || p.latched.empty()) continue;
            auto& v = scratch; v = p.latched; if (perf.arpWay != ArpPlayed) std::sort(v.begin(), v.end()); const int n = (int) v.size(), all = n * std::clamp(perf.arpOctaves, 1, 4); int i = p.step % all;
            if (perf.arpWay == ArpDown) i = all - 1 - i; else if (perf.arpWay == ArpUpDown && all > 1) { const int c = 2 * all - 2; i = p.step % c; if (i >= all) i = c - i; } else if (perf.arpWay == ArpRandom) { dice = dice * 1664525u + 1013904223u; i = (int) ((dice >> 16) % (uint32_t) all); }
            ++p.step; const int key = std::min(127, v[(size_t) (i % n)] + 12 * (i / n)); vel[key] = vel[v[(size_t) (i % n)]]; chord(s, key); p.sounding.push_back(key);
        }
    }
    void applyService() { service = perf.service; }

    // ---- every sample
    void core(int n) {
        while (n > 0) {
            if (tick == 0) control(); const int part = std::min({ n, guess::kTick - tick, 64 }); std::array<int32_t, 64> l {}, r {};
            for (auto& v : voices) if (v.on) render(v, l.data(), r.data(), part);
            for (int i = 0; i < part; ++i) { const int a = l[(size_t) i] >> guess::kMixShift, b = r[(size_t) i] >> guess::kMixShift; clip |= a > 32767 || a < -32768 || b > 32767 || b < -32768; const float x = (float) std::clamp(a, -32768, 32767) / 32768.f, y = (float) std::clamp(b, -32768, 32767) / 32768.f; hist[0][(size_t) have] = x; hist[1][(size_t) have] = y; ++have; peaks[0] = std::max(peaks[0], std::abs(x)); peaks[1] = std::max(peaks[1], std::abs(y)); }
            tick = (tick + part) % guess::kTick; n -= part;
        }
    }
    void render(Voice& v, int32_t* l, int32_t* r, int n) {
        const double turn = pitchMul[std::min(2, v.sec / 2)];
        const auto& s = slotOf(v).sound; const auto& tables = Tables::get().t; const int cut = 32 - service.tableBits, up = Tables::bits - service.tableBits; const uint32_t mask = service.finePitch ? ~0u << 11 : ~0u << 14;
        const float pmTurn = service.pmCycles * perf.timbre * 131072.f; const double fmTurn = 2 * 3.14159265358979323846 * service.pmCycles * perf.timbre / 32768; const int gl = (int) std::lround(v.gainL * 4096), gr = (int) std::lround(v.gainR * 4096);
        for (int k = 0; k < n; ++k) {
            int64_t pm[kOscs] {}; double fm[kOscs] {}; int32_t sum = 0;
            for (int i = 1; i < v.count; ++i) if (const auto& o = s.osc[(size_t) i]; o.to > i + 1 && o.to <= v.count) feed(o, v.run[(size_t) i], pm, fm, pmTurn, fmTurn);          // a feed to a later oscillator arrives one sample late
            if (const auto& o = s.osc[0]; o.to > 1 && o.to <= v.count) feed(o, v.run[0], pm, fm, pmTurn, fmTurn);
            for (int i = v.count - 1; i >= 0; --i) {
                auto& q = v.run[(size_t) i]; const auto& o = s.osc[(size_t) i]; const double f = (double) q.hz.next() * turn; const uint32_t inc = (uint32_t) (int64_t) std::min(f, 2147483647.) & mask; const int amp = (int) ((int64_t) q.amp.next() * 32768 / kFull);
                const uint32_t ph = q.phase + (uint32_t) pm[i]; int x;
                if (o.wave == Noise) { const uint32_t at = service.whiteNoise ? q.noiseStep + 1 : (uint32_t) (((uint64_t) ph * guess::kNoiseSteps) >> 32); if (at != q.noiseStep) { q.noiseStep = at; q.seed ^= q.seed << 13; q.seed ^= q.seed >> 17; q.seed ^= q.seed << 5; q.noise = (int16_t) (q.seed >> 16); } x = q.noise; }
                else { const auto& t = tables[(size_t) o.wave]; const uint32_t at = ph >> cut; x = t[(size_t) at << up]; if (service.interpolate) { const int y = t[((size_t) at + 1) << up]; x += (int) (((int64_t) (y - x) * (int64_t) (ph & ((1u << cut) - 1))) >> cut); } }
                q.out = (int16_t) std::clamp((x * amp + 16384) >> 15, -32768, 32767); q.phase += inc + (uint32_t) (int64_t) std::clamp(fm[i], -9e15, 9e15); q.lastInc = inc;
                if (o.to == 0) sum += q.out; else if (o.to < i + 1) feed(o, q, pm, fm, pmTurn, fmTurn);
            }
            l[k] += (sum * gl) >> 12; r[k] += (sum * gr) >> 12;
        }
    }
    static void feed(const Osc& o, const Run& q, int64_t* pm, double* fm, float pmTurn, double fmTurn) { if (o.how == PM) pm[o.to - 1] += (int64_t) ((float) q.out * pmTurn); else fm[o.to - 1] += q.out * fmTurn * q.lastInc; }

    std::shared_ptr<const Ensemble> ens; std::shared_ptr<const Band> band; std::array<float, kBand> swell {}; uint32_t silent = 0; Voice* newest = nullptr; std::vector<Voice> voices; std::array<Part, kSecs> sec; int8_t where[2][128]; float vel[128] {}; bool pedal = false, clip = false, wasHeld[kSecs] {}, wasArp[kSecs] {}; float bend[2] {}, wheel = 0, peaks[2] {}; uint64_t clock = 0; uint32_t dice = 1;
    double host = 48000, pos = 0, vib = 0, pitchMul[3] {}, beat = 0; long long shownStep[2] { -1, -1 }; int have = 0, tick = 0; Service service; Smoother smooth[4]; std::vector<int> scratch; Transformer iron[2]; std::vector<float> hist[2];
public:
    bool hostRuns = false;
};
}
