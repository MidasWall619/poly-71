// The image room's engine: pictures that are scanned while notes sound. Everything here is our own work; the way of thinking
// (height is pitch, brightness is level, left to right is time) comes from the image synths of the 1990s.
#pragma once
#include "Presets.h"
#include "Engine.h"
#include "Stick.h"

namespace kg {
constexpr int kPicW = 512, kPicH = 256;
struct Rgb { float r = 0, g = 0, b = 0; float lum() const { return std::max(r, std::max(g, b)); } };
struct Picture {
    std::vector<uint8_t> d; std::string name; Picture() : d((size_t) (kPicW * kPicH * 3), 0) {}
    uint8_t* px(int x, int y) { return d.data() + 3 * (size_t) (y * kPicW + x); } const uint8_t* px(int x, int y) const { return d.data() + 3 * (size_t) (y * kPicW + x); }
    void set(int x, int y, Rgb c) { if (x < 0 || y < 0 || x >= kPicW || y >= kPicH) return; auto* p = px(x, y); p[0] = (uint8_t) std::clamp(c.r * 255, 0.f, 255.f); p[1] = (uint8_t) std::clamp(c.g * 255, 0.f, 255.f); p[2] = (uint8_t) std::clamp(c.b * 255, 0.f, 255.f); }
    Rgb get(int x, int y) const { x = ((x % kPicW) + kPicW) % kPicW; y = std::clamp(y, 0, kPicH - 1); const auto* p = px(x, y); return { (float) p[0] / 255, (float) p[1] / 255, (float) p[2] / 255 }; }
    // u: 0..1 left to right (wraps), v: 0..1 bottom to top
    Rgb at(float u, float v) const { const float x = u * kPicW - .5f, y = (1 - v) * kPicH - .5f; const int i = (int) std::floor(x), j = (int) std::floor(y); const float a = x - (float) i, b = y - (float) j; const Rgb p = get(i, j), q = get(i + 1, j), r = get(i, j + 1), s = get(i + 1, j + 1); const auto m = [&](float w, float z, float c, float d1) { return (w + a * (z - w)) * (1 - b) + (c + a * (d1 - c)) * b; }; return { m(p.r, q.r, r.r, s.r), m(p.g, q.g, r.g, s.g), m(p.b, q.b, r.b, s.b) }; }
};
using PicturePtr = std::shared_ptr<const Picture>;

enum Img {
    ImOn, ImPath, ImSpeed, ImSync, ImStart, ImLoop, ImTogether, ImKey,
    ImOps, ImWave, ImTone, ImToneFm, ImSpace, ImRows, ImContrast, ImStereo, ImLevel,
    ImRed, ImRedAmt, ImGreen, ImGreenAmt, ImBlue, ImBlueAmt,
    ImWarp, ImSwirl, ImRipple, ImMelt, ImBlur, ImHue, ImMotion,
    ImMorph, ImMorphWheel, kImage
};
namespace words {
#define KG_WORDS(n, ...) inline const char* const n[] = { __VA_ARGS__ }
KG_WORDS(path, "forward", "backward", "ping-pong", "spiral", "orbit", "wander", "drawn"); KG_WORDS(sync, "free", "1/4 bar", "1/2 bar", "1 bar", "2 bars", "4 bars", "8 bars", "16 bars"); KG_WORDS(loopKind, "once", "loop"); KG_WORDS(heads, "per note", "shared");
KG_WORDS(waveTo, "off", "carriers", "modulators", "all ops"); KG_WORDS(space, "harmonics", "semitones", "1/4 tones", "whole tones", "major", "minor", "pentatonic", "micro 31"); KG_WORDS(colourTo, "nothing", "FM depth", "filter", "feedback", "grit", "pitch", "pan", "level");
#undef KG_WORDS
}
inline const std::vector<Def>& imageDefs() {
    static const std::vector<Def> all = [] {
        std::vector<Def> d; const auto n = [&](const char* id, const char* l, int lo, int hi, int st) { d.push_back({ std::string("img_") + id, std::string("Image ") + l, l, lo, hi, st, nullptr, 0 }); }; const auto w = [&](const char* id, const char* l, const char* const* list, int c, int st) { d.push_back({ std::string("img_") + id, std::string("Image ") + l, l, 0, c - 1, st, list, c }); };
#define W(a) words::a, (int) (sizeof(words::a) / sizeof(words::a[0]))
        w("on", "Image engine", W(offOn), 0); w("path", "Path", W(path), 0); n("speed", "Speed", 0, 127, 44); w("sync", "Sync", W(sync), 0); n("start", "Start", 0, 127, 0); w("loop", "Repeat", W(loopKind), 1); w("heads", "Playheads", W(heads), 0); n("key", "Key follow", 0, 127, 0);
        n("ops", "Operators", 0, 127, 90); w("wave", "Wave to", W(waveTo), 0); n("tone", "Partials", 0, 127, 0); n("tonefm", "Partials>FM", 0, 127, 0); w("space", "Tuning", W(space), 0); n("rows", "Rows", 4, 64, 48); n("contrast", "Contrast", 0, 127, 64); w("stereo", "Red L Green R", W(offOn), 0); n("level", "Light>level", 0, 127, 64);
        w("red", "Red to", W(colourTo), 1); n("redamt", "Red", -64, 63, 40); w("green", "Green to", W(colourTo), 2); n("greenamt", "Green", -64, 63, 40); w("blue", "Blue to", W(colourTo), 3); n("blueamt", "Blue", -64, 63, 40);
        n("warp", "Warp", 0, 127, 0); n("swirl", "Swirl", 0, 127, 0); n("ripple", "Ripple", 0, 127, 0); n("melt", "Melt", 0, 127, 0); n("blur", "Blur", 0, 127, 0); n("hue", "Colour turn", 0, 127, 0); n("motion", "Motion", 0, 127, 50);
        n("morph", "Morph A-B", 0, 127, 0); n("morphw", "Wheel>morph", 0, 127, 0);
#undef W
        return d;
    }();
    return all;
}
using ImageSettings = std::array<int, kImage>;
inline ImageSettings imageStart() { ImageSettings s {}; for (int i = 0; i < kImage; ++i) s[(size_t) i] = imageDefs()[(size_t) i].start; return s; }

// The picture as it is at time t: warped, morphed and recoloured. The screen and the sound both look through this.
struct Lens {
    std::array<const Picture*, 4> four {}; std::array<float, 4> weight {}; bool mixed = false;     // four pictures at once, for blended sounds
    const Picture* a = nullptr; const Picture* b = nullptr; float warp = 0, swirl = 0, ripple = 0, melt = 0, blur = 0, hue = 0, morph = 0, gamma = 1, t = 0;
    void set(const ImageSettings& s, float wheel, float time) { warp = (float) s[ImWarp] / 127; swirl = (float) s[ImSwirl] / 127; ripple = (float) s[ImRipple] / 127; melt = (float) s[ImMelt] / 127; blur = (float) s[ImBlur] / 127; hue = (float) s[ImHue] / 127; morph = std::clamp((float) s[ImMorph] / 127 + wheel * (float) s[ImMorphWheel] / 127, 0.f, 1.f); gamma = std::exp2(((float) s[ImContrast] - 64) / 32); t = time; }
    void move(float& u, float& v) const {
        if (warp > 0) { const float k = .09f * warp; const float du = std::sin(5.1f * v + 1.3f * t) + .6f * std::sin(9.7f * v - 2.1f * t + 3 * u), dv = std::sin(6.3f * u - 1.1f * t) + .6f * std::sin(11.3f * u + 1.7f * t + 4 * v); u += k * du; v += k * dv; }
        if (swirl > 0) { const float x = u - std::floor(u) - .5f, y = v - .5f, r2 = x * x + y * y, a1 = swirl * 5 * std::exp(-r2 * 7) * std::sin(.6f * t), c = std::cos(a1), s = std::sin(a1); u = .5f + x * c - y * s; v = .5f + x * s + y * c; }
        if (ripple > 0) { const float x = u - std::floor(u) - .5f, y = v - .5f, r = std::sqrt(x * x + y * y) + 1e-4f, d = .05f * ripple * std::sin(34 * r - 4 * t); u += d * x / r; v += d * y / r; }
        if (melt > 0) { const float drip = .5f + .3f * std::sin(17 * u + 1) + .2f * std::sin(41 * u + 2.3f); const float run = std::fmod(t * .06f * (1 + drip), 2.f), z = run < 1 ? run : 2 - run; v += melt * drip * z * (1.1f - .6f * v); u += .015f * melt * std::sin(23 * v + t); }
    }
    Rgb raw(float u, float v) const { if (mixed) { Rgb o; for (size_t k = 0; k < 4; ++k) if (four[k] && weight[k] > .002f) { const Rgb c = four[k]->at(u, v); o.r += weight[k] * c.r; o.g += weight[k] * c.g; o.b += weight[k] * c.b; } return o; } const Picture* p = a ? a : b; if (!p) return {}; if (!b || !a || morph <= 0) return p->at(u, v); if (morph >= 1) return b->at(u, v); const Rgb y0 = b->at(u, v); const float push = morph * (1 - morph) * .3f * (y0.lum() - .4f); const Rgb x = a->at(u + push, v - push); const auto m = [&](float c, float d) { return c + morph * (d - c); }; return { m(x.r, y0.r), m(x.g, y0.g), m(x.b, y0.b) }; }
    Rgb look(float u, float v) const {
        move(u, v); if (v < 0 || v > 1) { v = v < 0 ? -v : 2 - v; v = std::clamp(v, 0.f, 1.f); } Rgb c = raw(u, v);
        if (blur > 0) { const float d = .035f * blur, e = d * 2; const Rgb p = raw(u + d, v), q = raw(u - d, v), r = raw(u, std::min(1.f, v + e)), s = raw(u, std::max(0.f, v - e)); const float w = .8f * std::min(1.f, blur * 3) * .25f, k = 1 - 4 * w; c = { c.r * k + w * (p.r + q.r + r.r + s.r), c.g * k + w * (p.g + q.g + r.g + s.g), c.b * k + w * (p.b + q.b + r.b + s.b) }; }
        if (hue > 0) { const float z = std::fmod(hue * 3 + hue * t * .35f, 3.f); const int k = (int) z; const float f = z - (float) k; const float x[3] = { c.r, c.g, c.b }; const auto g = [&](int i) { return x[(i + k) % 3] * (1 - f) + x[(i + k + 1) % 3] * f; }; c = { g(0), g(1), g(2) }; }
        if (gamma != 1) { const float l = c.lum(); if (l > 0) { const float k = std::pow(l, gamma) / l; c = { c.r * k, c.g * k, c.b * k }; } } return c;
    }
};

struct PathPoint { float x = 0, y = .5f; };
inline PathPoint pathAt(int kind, float p, float drift, const std::vector<PathPoint>& drawn) {     // p: 0..1 through the path
    const float a = 2 * kPi * p;
    switch (kind) {
        case 0: return { p, .5f }; case 1: return { 1 - p, .5f }; case 2: return { p < .5f ? 2 * p : 2 - 2 * p, .5f };
        case 3: { const float r = .46f * (p < .5f ? 2 * p : 2 - 2 * p); return { .5f + r * std::cos(4 * a), .5f + r * std::sin(4 * a) }; }
        case 4: return { .5f + .36f * std::cos(a), .5f + .36f * std::sin(a) };
        case 5: { const float t = drift; return { .5f + .28f * std::sin(t * 1.7f) + .2f * std::sin(t * 2.93f + 1), .5f + .27f * std::sin(t * 2.21f + 2) + .19f * std::sin(t * 3.47f) }; }
        default: { if (drawn.empty()) return { p, .5f }; if (drawn.size() == 1) return drawn[0]; const float z = p * (float) (drawn.size() - 1); const size_t i = std::min((size_t) z, drawn.size() - 2); const float f = z - (float) i; return { drawn[i].x + f * (drawn[i + 1].x - drawn[i].x), drawn[i].y + f * (drawn[i + 1].y - drawn[i].y) }; }
    }
}
inline float rowPitch(int space, int row) {                        // semitones above the played key
    static const int maj[7] = { 0, 2, 4, 5, 7, 9, 11 }, min[7] = { 0, 2, 3, 5, 7, 8, 10 }, pen[5] = { 0, 2, 4, 7, 9 };
    switch (space) { case 0: return 12 * std::log2((float) (row + 1)); case 1: return (float) row; case 2: return (float) row * .5f; case 3: return (float) row * 2; case 4: return (float) (12 * (row / 7) + maj[row % 7]); case 5: return (float) (12 * (row / 7) + min[row % 7]); case 6: return (float) (12 * (row / 5) + pen[row % 5]); default: return (float) row * 12 / 31; }
}

class ImageEngine : public Painter {
public:
    ImageSettings set = imageStart(); float bpm = 120; const std::vector<PathPoint>* drawn = nullptr; PicturePtr a, b; Lens lens;
    // one of four sounds around the joystick: every note has its own way through the blend
    const Stick* stick = nullptr; int corner = 0; std::array<std::atomic<float>, 16> stickX {}, stickY {}; std::array<float, 16> travelled {};
    struct Head { bool on = false; float x = 0, y = 0; }; std::array<std::atomic<float>, 16> seenX {}, seenY {}; std::array<std::atomic<bool>, 16> seen {}; std::atomic<float> clock { 0 }, wheelNow { 0 };
    ImageEngine() { for (auto& s : slot) s = std::make_unique<Slot>(); for (int i = 0; i < kFft; ++i) { const float p = 2 * kPi * (float) i / kFft; cs[(size_t) i] = std::cos(p); sn[(size_t) i] = std::sin(p); } make::Rng r { 77 }; for (auto& p : phases) p = r() * kPi; }
    void reset() { for (auto& s : slot) s->on = false; for (auto& s : seen) s = false; }
    void start(int i, int key, int, bool legato) override { Slot& s = *slot[(size_t) i]; if (legato && s.on) return; travelled[(size_t) i] = 0; share[(size_t) i] = -1; s.on = true; s.down = true; s.p = 0; s.done = false; s.drift = (float) ((key * 37 + (int) ++count * 11) % 100); s.due = 0; s.fresh = true; s.key = key; for (auto& x : s.amp) x = 0; for (auto& x : s.ampR) x = 0; make::Rng r { count * 7919 + 3 }; for (auto& x : s.ph) x = r() * .5f + .5f; }
    void release(int i) override { slot[(size_t) i]->down = false; }
    void prepareTick(const Program& p, const std::array<float, 128>& cc, float) override {
        const float dt = (float) kTick / (float) kRate; lens.a = a.get(); lens.b = b.get(); wheelNow = cc[1]; time += dt * std::exp2(((float) set[ImMotion] - 64) / 18); if (time > 10000) time -= 10000; clock = time; lens.set(set, cc[1], time); common += dt * rate(60); common -= std::floor(common); drift += dt * rate(60) * 2.5f; program = &p;
    }
    const Paint& at(int i, float pitch) override {
        const Paint& q = seenBy(i, pitch); if (!stick || !stick->on) return q; float x, y, w[4]; travelled[(size_t) i] += (float) kTick / (float) kRate * stick->hz; stick->where(stick->each ? travelled[(size_t) i] : stick->shared, x, y); stickX[(size_t) i] = x; stickY[(size_t) i] = y; Paint& o = given[(size_t) i]; o = q; o.hold = stick->hold; if (stick->melting) return o;
        Stick::gains(x, y, stick->there, w); const float to = w[corner] * stick->level[(size_t) corner]; float& g = share[(size_t) i]; g = g < 0 ? to : g + .15f * (to - g); o.gain *= g; return o;
    }
    const Paint& seenBy(int i, float pitch) {
        Slot& s = *slot[(size_t) i]; if (!set[ImOn] || (!a && !b)) { seen[(size_t) i] = false; return still; } const float dt = (float) kTick / (float) kRate; if (!s.on) return still;
        const float r = rate((float) s.key); if (!s.done) { s.p += dt * r; s.drift += dt * r * 2.5f; } if (s.p >= 1) { if (set[ImLoop]) s.p -= std::floor(s.p); else { s.p = .9999f; s.done = true; } }
        float p = set[ImTogether] ? common : s.p; p += (float) set[ImStart] / 127; p = p >= 1 && set[ImLoop] ? p - std::floor(p) : std::min(p, 1.f); const PathPoint at = pathAt(set[ImPath], p, set[ImTogether] ? drift : s.drift, drawn ? *drawn : none); seenX[(size_t) i] = at.x; seenY[(size_t) i] = at.y; seen[(size_t) i] = true;
        if (--s.due <= 0) { s.due = kEvery; look(s, at); } s.fresh = false;
        ease(s); if (set[ImTone] > 0 || set[ImToneFm] > 0) { tones(s, pitch); s.out.toneL = s.l; s.out.toneR = s.r; } else s.out.toneL = s.out.toneR = nullptr;
        // the operator wave glides from the last one read to the new one
        if (set[ImWave] && program) { s.out.w0 = s.w; s.w = std::min(1.f, s.w + 1.f / kEvery); s.out.w1 = s.w; s.out.wavePrev = s.waveA.data(); s.out.wave = s.waveB.data(); s.out.waveOps = waveMask(); s.hasWave = true; } else { s.out.wave = nullptr; s.out.waveOps = 0; s.hasWave = false; }
        return s.out;
    }
    bool playing(size_t i) const { return slot[i]->on && slot[i]->down; }
    float brightness(int i) const { return slot[(size_t) i]->light; }
private:
    static constexpr int kEvery = 12, kFft = 512, kRows = 64;                       // a new look every 8 ms
    struct Slot { bool on = false, down = false, done = false, fresh = true, hasWave = false; int key = 60, due = 0; float p = 0, drift = 0, light = 0, w = 1; Paint out, to; std::array<float, kRows> amp {}, ampTo {}, ampR {}, ampRTo {}, ph {}; std::array<float, kWaveSize + 1> waveA {}, waveB {}; float l[kTick] {}, r[kTick] {}; };
    std::array<std::unique_ptr<Slot>, 16> slot; std::array<Paint, 16> given; std::array<float, 16> share {}; float time = 0, common = 0, drift = 0; uint32_t count = 0; const Program* program = nullptr; Paint still; std::vector<PathPoint> none; std::array<float, kFft> cs {}, sn {}; std::array<float, kRows> phases {};

    float rate(float key) const { float hz; if (set[ImSync]) { static const float bars[8] = { 1, .25f, .5f, 1, 2, 4, 8, 16 }; hz = bpm / 240 / bars[set[ImSync]]; } else hz = std::exp2((float) set[ImSpeed] / 12.7f - 5); return hz * std::exp2((key - 60) / 12 * (float) set[ImKey] / 127); }     // free: 32 s to 1/32 s
    unsigned waveMask() const { unsigned car = 0; const auto w = wiringOf(routeOf(*program, 0)); for (int o = 0; o < 6; ++o) if (w.carrier[o]) car |= 1u << o; return set[ImWave] == 1 ? car : set[ImWave] == 2 ? ~car & 63u : 63u; }
    static void toward(float& v, float t) { v += .12f * (t - v); }
    void ease(Slot& s) { for (int o = 0; o < 6; ++o) toward(s.out.op[o], s.to.op[o]); toward(s.out.fm, s.to.fm); toward(s.out.fb, s.to.fb); toward(s.out.cutoff, s.to.cutoff); toward(s.out.pitch, s.to.pitch); toward(s.out.noise, s.to.noise); toward(s.out.gain, s.to.gain); toward(s.out.pan, s.to.pan); s.out.toneLevel = (float) set[ImTone] / 127; s.out.toneFm = std::pow((float) set[ImToneFm] / 127, 2.f) * 1.5f; }
    void look(Slot& s, PathPoint at) {
        const int rows = set[ImRows]; const bool free = set[ImPath] >= 3; const float shift = free ? at.y - .5f : 0; float band[6] {}, sum = 0; Rgb mean; float weight = 1e-3f;
        std::array<Rgb, kRows> c; for (int k = 0; k < rows; ++k) { float v = ((float) k + .5f) / (float) rows + shift; v -= std::floor(v); c[(size_t) k] = lens.look(at.x, v); const float l = c[(size_t) k].lum(); band[k * 6 / rows] += l; sum += l; const float near = free ? std::exp(-std::pow((v - at.y) * 5, 2.f)) : 1; mean.r += c[(size_t) k].r * near; mean.g += c[(size_t) k].g * near; mean.b += c[(size_t) k].b * near; weight += near; }
        mean = { mean.r / weight, mean.g / weight, mean.b / weight }; s.light = sum / (float) rows; Paint q; const float ops = (float) set[ImOps] / 127, per = 6.f / (float) rows;
        for (int o = 0; o < 6; ++o) q.op[o] = 1 - ops + ops * std::min(1.6f, std::sqrt(band[o] * per) * 1.35f);
        const float lv = (float) set[ImLevel] / 127; q.gain = 1 - lv + lv * std::min(1.4f, std::sqrt(s.light) * 1.8f);
        const auto colour = [&](int to, int amount, float x) { const float k = (float) amount / 64, y = std::sqrt(x); switch (to) { case 1: q.fm *= std::exp2(k * (y * 6 - 3)); break; case 2: q.cutoff += k * (y * 90 - 40); break; case 3: q.fb *= std::exp2(k * (y * 6 - 2.5f)); break; case 4: q.noise += std::max(0.f, k) * y * y * .35f; break; case 5: q.pitch += k * (y - .4f) * 12; break; case 6: q.pan += k * (y * 2 - .5f); break; case 7: q.gain *= std::clamp(1 + k * (y * 1.6f - .8f), 0.f, 1.8f); break; default: break; } };
        colour(set[ImRed], set[ImRedAmt], mean.r); colour(set[ImGreen], set[ImGreenAmt], mean.g); colour(set[ImBlue], set[ImBlueAmt], mean.b); q.fm = std::min(q.fm, 6.f); q.fb = std::min(q.fb, 4.f); s.to = q; if (s.fresh) { s.out = q; }
        float e = 1e-3f; for (int k = 0; k < rows; ++k) { const float l = c[(size_t) k].lum(); e += l * l; } const float n = 1 / std::sqrt(std::max(1.f, e)); for (int k = 0; k < kRows; ++k) { const Rgb x = k < rows ? c[(size_t) k] : Rgb(); const float tilt = 1 / std::sqrt((float) k * .35f + 1); if (set[ImStereo]) { const float both = x.b * .5f; s.ampTo[(size_t) k] = std::max(x.r, both) * n * tilt; s.ampRTo[(size_t) k] = std::max(x.g, both) * n * tilt; } else s.ampTo[(size_t) k] = s.ampRTo[(size_t) k] = x.lum() * n * tilt; }
        if (set[ImWave]) {
            // the column as a spectrum: a cycle with up to 64 harmonics
            float in[kFft] {}; const int top = std::min(rows, kRows); float power = 1e-4f; std::array<float, kRows> h {}; for (int k = 0; k < top; ++k) { const float l = c[(size_t) k].lum(); h[(size_t) k] = l * l / std::sqrt((float) (k + 1)); power += h[(size_t) k] * h[(size_t) k]; } const float g = std::min(1.f, sum * .5f) * .9f / std::sqrt(power);
            for (int k = 0; k < top; ++k) { const float amp = h[(size_t) k] * g; if (amp < .002f) continue; int j = (int) (phases[(size_t) k] / (2 * kPi) * kFft) & (kFft - 1); if (k == 0) j = 0; const int st = k + 1; for (int i = 0; i < kFft; ++i) { in[i] += amp * sn[(size_t) j]; j = (j + st) & (kFft - 1); } }
            for (int k = 0; k <= kWaveSize; ++k) s.waveA[(size_t) k] += s.w * (s.waveB[(size_t) k] - s.waveA[(size_t) k]); constexpr int up = kWaveSize / kFft; for (int i = 0; i < kFft; ++i) { const float m = in[(i - 1) & (kFft - 1)], y = in[i], z = in[(i + 1) & (kFft - 1)], q2 = in[(i + 2) & (kFft - 1)]; for (int k = 0; k < up; ++k) { const float t = (float) k / up; s.waveB[(size_t) (i * up + k)] = std::clamp(y + .5f * t * (z - m + t * (2 * m - 5 * y + 4 * z - q2 + t * (3 * (y - z) + q2 - m))), -1.5f, 1.5f); } } s.waveB[kWaveSize] = s.waveB[0]; s.w = 0; if (s.fresh || !s.hasWave) { s.waveA = s.waveB; s.w = 1; }
        }
    }
    void tones(Slot& s, float pitch) {
        std::fill(s.l, s.l + kTick, 0.f); std::fill(s.r, s.r + kTick, 0.f); const auto& sine = opWaves().t[0]; const int rows = set[ImRows], space = set[ImSpace];
        for (int k = 0; k < rows; ++k) {
            const float tl = s.ampTo[(size_t) k], tr = s.ampRTo[(size_t) k]; float& a0 = s.amp[(size_t) k]; float& b0 = s.ampR[(size_t) k]; const float hz = 440 * std::exp2((pitch + s.out.pitch + rowPitch(space, k) - 69) / 12); if (hz > 20000 || (tl < 1e-4f && tr < 1e-4f && a0 < 1e-4f && b0 < 1e-4f)) { a0 = b0 = 0; continue; }
            const float an = a0 + .12f * (tl - a0), bn = b0 + .12f * (tr - b0), da = (an - a0) / kTick, db = (bn - b0) / kTick; float p = s.ph[(size_t) k] * kWaveSize; const float st = hz / (float) kRate * kWaveSize;
            for (int i = 0; i < kTick; ++i) { p += st; if (p >= kWaveSize) p -= kWaveSize; const int j = (int) p; const float y = sine[j] + (p - (float) j) * (sine[j + 1] - sine[j]); a0 += da; b0 += db; s.l[i] += y * a0; s.r[i] += y * b0; } s.ph[(size_t) k] = p / kWaveSize;
        }
    }
};

// ---- a whole picture turned into a voice ----
struct Reading { float light = 0, contrast = 0, texture = 0, sat = 0, r = 0, g = 0, b = 0, left = 0, edgeX = 0, edgeY = 0; std::array<float, 12> hues {}; float band[6][4] {}; float bandHue[6] {}, bandLight[6] {}; uint32_t mark = 2166136261u; };
inline float hueOf(Rgb c) { const float m = c.lum(), n = std::min(c.r, std::min(c.g, c.b)), d = m - n; if (d < 1e-4f) return 0; float h = m == c.r ? (c.g - c.b) / d : m == c.g ? 2 + (c.b - c.r) / d : 4 + (c.r - c.g) / d; if (h < 0) h += 6; return h / 6; }
inline Reading readPicture(const Picture& p) {
    Reading q; double s = 0, s2 = 0; float hx[6] {}, hy[6] {}; const float n = kPicW * kPicH / 4.f;
    for (int y = 0; y < kPicH; y += 2) for (int x = 0; x < kPicW; x += 2) { const Rgb c = p.get(x, y); const float l = (c.r + c.g + c.b) / 3, m = c.lum(), st = m > 0 ? (m - std::min(c.r, std::min(c.g, c.b))) / m : 0; s += l; s2 += l * l; q.r += c.r / n; q.g += c.g / n; q.b += c.b / n; q.sat += st / n; const Rgb e = p.get(std::min(kPicW - 1, x + 2), y), f = p.get(x, std::min(kPicH - 1, y + 2)); const float ex = std::abs((e.r + e.g + e.b) / 3 - l), ey = std::abs((f.r + f.g + f.b) / 3 - l); q.edgeX += ex / n; q.edgeY += ey / n; const float h = hueOf(c); q.hues[(size_t) std::min(11, (int) (h * 12))] += st * m / n; const int b = 5 - std::min(5, y * 6 / kPicH), k = std::min(3, x * 4 / kPicW); q.band[b][k] += l * 24 / n; hx[b] += std::cos(2 * kPi * h) * st * m; hy[b] += std::sin(2 * kPi * h) * st * m; if (x < kPicW / 2) q.left += 2 * l / n; q.mark = (q.mark ^ (uint32_t) (l * 255 + c.r * 3)) * 16777619u; }
    q.light = (float) (s / n); q.contrast = std::sqrt(std::max(0.f, (float) (s2 / n) - q.light * q.light)); q.texture = q.edgeX + q.edgeY; q.left = q.light > 0 ? q.left / q.light - 1 : 0; for (int b = 0; b < 6; ++b) { float h = std::atan2(hy[b], hx[b]) / (2 * kPi); if (h < 0) h += 1; q.bandHue[b] = h; for (float x : q.band[b]) q.bandLight[b] += x / 4; } return q;
}
// Colours choose the algorithm and the tuning, light in six bands the operator levels, light from left to right their envelopes,
// contrast how sharp they are, texture the noise and the brightness of the effects. 'variation' asks the same picture again.
inline Program grow(const Picture& pic, int variation, bool two) {
    const Reading q = readPicture(pic); make::Rng r { (q.mark ^ (uint32_t) variation * 2654435761u) | 1 }; r(); const int elements = two ? 2 : 1; build::V v(pic.name.empty() ? "Picture" : pic.name.substr(0, 10).c_str(), "Pictures", two ? 4 : 3);
    std::array<int, 12> order {}; for (int i = 0; i < 12; ++i) order[(size_t) i] = i; std::sort(order.begin(), order.end(), [&](int a, int b) { return q.hues[(size_t) a] > q.hues[(size_t) b]; });
    const float punch = std::clamp(q.contrast * 3.6f - .15f + r() * .12f, 0.f, 1.f), rough = std::clamp(q.texture * 9, 0.f, 1.f); static const float ratios[12] = { 1, 2, 3, 1.5f, 4, .5f, 5, 1, 7, 2.5f, 3.5f, 6 };
    for (int e = 0; e < elements; ++e) {
        const int al = 1 + (order[(size_t) e] * 15 + (int) (q.sat * 13) + (int) ((r() * .5f + .5f) * (variation ? 44 : 3))) % 45; v.al(e, al); const auto w = wiringOf(routeOf(v.p, e)); float mean = 1e-3f; for (float x : q.bandLight) mean += x / 6;
        for (int o = 1; o <= 6; ++o) {
            const int b = (o - 1 + (e ? 3 : 0)) % 6; const float rel = std::clamp(q.bandLight[b] / mean, .1f, 2.5f); const bool car = w.carrier[o - 1]; float ratio = ratios[(size_t) std::min(11, (int) (q.bandHue[b] * 12) + (variation ? (int) ((r() * .5f + .5f) * 4) : 0))]; if (car && ratio > 4) ratio = 1; if (o == 1) ratio = 1; if (!car && rough > .6f && o > 3) ratio += .01f * std::round(rough * 60) * ratio * .5f;
            v.op(e, o, car ? (int) std::clamp(104 + 12 * (rel - 1), 96.f, 122.f) : (int) std::clamp(74 + 26 * (rel - .6f) + r() * 5, 52.f, 104.f), ratio, (int) (r() * (4 + 6 * q.sat)), car ? 1 : 3); float top = 1e-3f; for (float x : q.band[b]) top = std::max(top, x);
            for (int k = 0; k < 4; ++k) { const float l = q.band[b][k] / top; v.opSet(e, o, L1 + k, (int) std::clamp(63 - (1 - l) * 60 - punch * (float) k * (car ? 7.f : 11.f), 0.f, 63.f)); v.opSet(e, o, R1 + k, k == 0 ? (int) (30 + 33 * punch) : (int) (14 + 24 * punch + 6 * r())); } v.opSet(e, o, L1, 63); v.opSet(e, o, L0, 0); v.opSet(e, o, RL1, 0); v.opSet(e, o, RL2, 0); v.opSet(e, o, RR1, (int) (22 + 22 * punch)); v.opSet(e, o, RR2, (int) (22 + 22 * punch)); if (punch < .35f && !car) v.opSet(e, o, Loop, 1); v.opSet(e, o, Pms, 2); v.opSet(e, o, Corr, std::min<int>(2, v.p.o(e, o - 1, Corr)));
            v.wave(e, o, !car && q.sat > .3f ? 1 + (int) (q.bandHue[b] * 7.9f) : 1);
        }
        v.fb(e, 6, (int) std::clamp(q.b / (q.r + q.g + q.b + 1e-3f) * 14, 0.f, 7.f)); if (rough > .35f) v.in(e, 5, 10, (int) (1 + rough * 4)); const float green = q.g / (q.r + q.g + q.b + 1e-3f);
        v.flt(e, 2, 1, (int) std::clamp(70 + 110 * (green - .2f), 60.f, 118.f), punch > .5f ? 20 : -24, punch > .5f ? 20 : 12, 0, 20 + (int) (30 * punch), 18 + (int) (14 * punch)); v.set(e, Reso, (int) (q.sat * 50)); v.pan(e, (int) std::clamp((e ? 18.f : -18.f) * (two ? 1.f : 0.f) - q.left * 30, -32.f, 32.f)); v.set(e, Detune, e ? 4 : -3).set(e, LfoSpeed, (int) std::clamp(40 + q.edgeX / (q.edgeY + 1e-3f) * 18, 20.f, 85.f)).set(e, LfoPm, (int) (rough * 14)).set(e, LfoDelay, 40).set(e, PanLoop, 3);
    }
    static const int fx[12] = { 34, 33, 60, 1, 5, 54, 49, 32, 10, 50, 59, 35 }; return v.fx(1, fx[(size_t) order[1]]).wet((int) (28 + 26 * (1 - punch)));
}

// ---- pictures of our own ----
constexpr int kOwnPictures = 10;
inline const char* const kPictureNames[kOwnPictures] = { "Ribbons", "Fern Waves", "Rings", "Rain", "Harmonic Comb", "Nebula", "Steps", "Two Suns", "Lattice", "Flame Choir" };
inline PicturePtr ownPicture(int n) {
    auto p = std::make_shared<Picture>(); p->name = kPictureNames[n]; make::Rng r { (uint32_t) n * 7723 + 9 }; std::vector<Rgb> f((size_t) (kPicW * kPicH)); const auto add = [&](float x, float y, Rgb c, float k) { const int i = (int) std::floor(x), j = (int) std::floor(y); for (int a = 0; a < 2; ++a) for (int b = 0; b < 2; ++b) { const int u = ((i + a) % kPicW + kPicW) % kPicW, v = j + b; if (v < 0 || v >= kPicH) continue; const float w = k * (a ? x - (float) i : 1 - x + (float) i) * (b ? y - (float) j : 1 - y + (float) j); auto& q = f[(size_t) (v * kPicW + u)]; q.r += c.r * w; q.g += c.g * w; q.b += c.b * w; } };
    const auto dot = [&](float x, float y, float s, Rgb c) { const int k = (int) (s * 2.5f) + 1; for (int j = -k; j <= k; ++j) for (int i = -k; i <= k; ++i) { const float w = std::exp(-(float) (i * i + j * j) / (s * s)); if (w > .02f) add(x + (float) i, y + (float) j, c, w); } }; const float W0 = kPicW, H = kPicH;
    switch (n) {
        case 0: for (int k = 0; k < 9; ++k) for (int x = 0; x < kPicW * 2; ++x) { const float t = (float) x / 2 / W0 * 2 * kPi, y = H * (.5f + .36f * std::sin(t * (float) (1 + k % 3) + (float) k * .7f) * std::cos(t + (float) k)); dot((float) x / 2, y, 1.2f + .4f * (float) (k % 4), k % 3 == 0 ? Rgb { .9f, .25f, .05f } : k % 3 == 1 ? Rgb { .15f, .85f, .1f } : Rgb { .2f, .3f, .9f }); } break;
        case 1: for (int k = 0; k < 60; ++k) for (int s = 0; s < 260; ++s) { const float u = (float) s / 260, a = (float) k / 60; const float x = W0 * (a + .16f * u * u), y = H * (.55f + .2f * std::sin(a * 4 * kPi) + (k & 1 ? 1.f : -1.f) * .42f * u * (1 - .5f * u) + .04f * std::sin(u * 20)); add(x, y, k & 1 ? Rgb { 1, .3f, .05f } : Rgb { .2f, 1, .1f }, .8f * (1 - u)); add(x + 1, y, { .5f, .5f, .05f }, .5f * (1 - u)); } break;
        case 2: for (int k = 0; k < 14; ++k) for (int s = 0; s < 1400; ++s) { const float a = (float) s / 1400 * 2 * kPi, q = 9.f + 13.f * (float) k; add(W0 / 2 + q * 1.3f * std::cos(a), H / 2 + q * .9f * std::sin(a), k % 3 == 0 ? Rgb { .2f, .5f, 1 } : k % 3 == 1 ? Rgb { .1f, .9f, .6f } : Rgb { 1, .4f, .2f }, 1.1f); } break;
        case 3: for (int k = 0; k < 420; ++k) { const float x = (r() * .5f + .5f) * W0, y = (r() * .5f + .5f) * H, l = 14 + 40 * std::abs(r()); const Rgb c = k % 5 ? Rgb { .3f, .6f, 1 } : Rgb { 1, .8f, .3f }; for (int s = 0; s < (int) l; ++s) add(x + (float) s, y, c, 1 - (float) s / l); } break;
        case 4: for (int h = 1; h <= 40; ++h) for (int x = 0; x < kPicW; ++x) { const float y = H - (float) h * 6.3f, g = std::pow(std::max(0.f, std::sin((float) x / W0 * 2 * kPi * (float) (1 + h % 5) + (float) h * .8f)), 3.f) / std::sqrt((float) h) * 2; add((float) x, y, { .9f, .3f + .015f * (float) h, .1f }, g); add((float) x, y + 1, { .4f, .4f, .1f }, g); } break;
        case 5: for (int y = 0; y < kPicH; ++y) for (int x = 0; x < kPicW; ++x) { float c[3] {}; for (int k = 0; k < 3; ++k) { float a = 0, m = 1; const float u = (float) x / W0 * 2 * kPi, v = (float) y / H * 2 * kPi; for (int o = 1; o < 6; ++o) { a += m * std::sin((float) o * u + 1.7f * std::sin((float) o * v * .7f + (float) k * 2) + (float) (k * o)); m *= .62f; } c[k] = std::pow(std::clamp(.45f + .32f * a, 0.f, 1.f), 2.4f); } f[(size_t) (y * kPicW + x)] = { c[0], c[1] * .7f, c[2] }; } break;
        case 6: for (int k = 0; k < 16; ++k) { static const int st[16] = { 0, 7, 12, 3, 10, 15, 5, 12, 0, 19, 7, 14, 3, 22, 10, 17 }; const float x = (float) k * W0 / 16; for (int h = 1; h < 7; ++h) { const float y = H - 14 - (float) (st[k] + 12 * std::log2((float) h)) * 3.4f; for (int s = 0; s < 26; ++s) for (int j = 0; j < 3; ++j) add(x + (float) s, y + (float) j, k % 2 ? Rgb { .1f, 1, .2f } : Rgb { 1, .2f, .1f }, (1 - (float) s / 26) * 1.2f / (float) h); } } break;
        case 7: for (int y = 0; y < kPicH; ++y) for (int x = 0; x < kPicW; ++x) { const float a = std::hypot((float) x - W0 * .3f, ((float) y - H * .4f) * 1.2f), b = std::hypot((float) x - W0 * .72f, ((float) y - H * .62f) * 1.2f); f[(size_t) (y * kPicW + x)] = { std::exp(-a * a / 3200) + .25f * std::pow(std::max(0.f, std::sin(b * .22f)), 6.f), .5f * std::exp(-a * a / 1500) + .6f * std::exp(-b * b / 2400), std::exp(-b * b / 5000) + .2f * std::pow(std::max(0.f, std::sin(a * .3f)), 6.f) }; } break;
        case 8: for (int y = 0; y < kPicH; ++y) for (int x = 0; x < kPicW; ++x) { const float a = (float) (x % 32) / 32, b = (float) (y % 16) / 16; const bool on = ((x / 32) * 5 + (y / 16) * 3) % 7 < 2; f[(size_t) (y * kPicW + x)] = on ? Rgb { 1 - a, .7f * b, .5f + .5f * a } : Rgb { a < .06f ? .3f : 0, b < .12f ? .3f : 0, .02f }; } break;
        default: for (int k = 0; k < 150; ++k) { const float x0 = (r() * .5f + .5f) * W0, l = 30 + 70 * std::abs(r()) * (.4f + std::abs(std::sin(x0 / W0 * 3 * kPi))); const float ph = r() * 9; for (int s = 0; s < 240; ++s) { const float u = (float) s / 240; for (int d = -1; d < 2; d += 2) add(x0 + 5 * std::sin(u * 14 + ph), H / 2 + (float) d * u * l * 1.2f, { .75f, .72f, .7f }, .9f * (1 - u)); } } break;
    }
    for (int y = 0; y < kPicH; ++y) for (int x = 0; x < kPicW; ++x) p->set(x, y, f[(size_t) (y * kPicW + x)]); return p;
}
} // namespace kg
