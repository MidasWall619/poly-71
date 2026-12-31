// Four sounds around a joystick, in the way of the vector synths: A left, B top, C right, D bottom. They are layered note by note, or melted into one voice.
#pragma once
#include "Canvas.h"

namespace kg {
struct Sound { Program p; ImageSettings set = imageStart(); std::vector<PathPoint> path; PicturePtr a, b; };
using SoundPtr = std::shared_ptr<const Sound>;

// Which values can glide between two voices. The rest (waves, types, wiring) come from the sound that weighs most.
inline const std::vector<uint8_t>& glides() {
    static const std::vector<uint8_t> g = [] {
        std::vector<uint8_t> v; for (auto& d : defs()) v.push_back(d.words == nullptr); for (int c : { (int) Tuning, (int) PmDev, (int) AmDev, (int) FmDev, (int) PanLfoDev, (int) PanBiasDev, (int) CutDev, (int) EgDev, (int) VolDev, (int) Ctl1Dev, (int) Ctl2Dev, (int) Ctl1Par, (int) Ctl2Par, (int) Fx1Type, (int) Fx2Type }) v[(size_t) c] = 0;
        for (int e = 0; e < 4; ++e) { for (int f : { (int) Algo, (int) WaveNo, (int) WaveBank }) v[(size_t) (elementAt(e) + f)] = 0; for (int o = 0; o < 6; ++o) for (int f : { (int) In1, (int) In2, (int) Dest, (int) Acc, (int) Corr, (int) OpWave, (int) Loop, (int) Fixed }) v[(size_t) (opAt(e, o) + f)] = 0; }
        return v;
    }();
    return g;
}
inline int heaviest(const Sound* const* s, const float* w, int now) { int b = now >= 0 && now < 4 && s[now] ? now : -1; for (int k = 0; k < 4; ++k) if (s[k] && (b < 0 || w[k] > w[b] + (b == now ? .04f : 0.f))) b = k; return b; }   // a small lead is needed to take over
// Writes the mixture into out. w adds up to 1 over the sounds that are there.
inline void melt(const Sound* const* s, const float* w, int heavy, int16_t* out, ImageSettings& set) {
    if (heavy < 0) return; const auto& g = glides(); const Program& h = s[heavy]->p; bool fm = true, two = false; for (int k = 0; k < 4; ++k) if (s[k]) { const int m = s[k]->p.c(Mode); fm &= m == 3 || m == 4; two |= m == 4; }
    float a[4]; int n = 0; const Sound* q[4]; for (int k = 0; k < 4; ++k) if (s[k] && w[k] > 0) { a[n] = w[k]; q[n++] = s[k]; }
    for (int i = 0; i < kTotal; ++i) { if (!g[(size_t) i]) { out[i] = h.v[(size_t) i]; continue; } float x = 0; for (int k = 0; k < n; ++k) x += a[k] * (float) q[k]->p.v[(size_t) i]; out[i] = (int16_t) std::lround(x); }
    for (int u : { (int) Fx1Type, (int) Fx2Type }) { bool same = true; for (int k = 0; k < n; ++k) same &= q[k]->p.v[(size_t) u] == h.v[(size_t) u]; if (!same) for (int i = 1; i <= 10; ++i) out[u + i] = h.v[(size_t) (u + i)]; }
    if (fm && two) { out[Mode] = 4; for (int i = 0; i < 1; ++i) { float x = 0; int from = -1; float most = -1; for (int k = 0; k < n; ++k) { const bool has = q[k]->p.c(Mode) == 4; if (has) x += a[k] * (float) q[k]->p.e(1, Level); if (has && a[k] > most) { most = a[k]; from = k; } } if (from < 0) for (int k = 0; k < 4 && from < 0; ++k) if (s[k] && s[k]->p.c(Mode) == 4) { for (int f = 0; f < kElement; ++f) out[elementAt(1) + f] = s[k]->p.v[(size_t) (elementAt(1) + f)]; from = 9; }
        // a sound without a second element must not pull the other's second element towards its idle settings
        if (from >= 0 && from < 9) for (int f = 0; f < kElement; ++f) { const int at = elementAt(1) + f; if (!g[(size_t) at]) { out[at] = q[from]->p.v[(size_t) at]; continue; } float y = 0, z = 0; for (int k = 0; k < n; ++k) if (q[k]->p.c(Mode) == 4) { y += a[k] * (float) q[k]->p.v[(size_t) at]; z += a[k]; } out[at] = (int16_t) std::lround(y / z); } out[elementAt(1) + Level] = (int16_t) std::lround(x); } }
    for (int i = 0; i < kImage; ++i) { if (imageDefs()[(size_t) i].words) { set[(size_t) i] = s[heavy]->set[(size_t) i]; continue; } float x = 0; for (int k = 0; k < n; ++k) x += a[k] * (float) q[k]->set[(size_t) i]; set[(size_t) i] = (int) std::lround(x); }
}
// The same for good: one sound that can be kept, with the pictures mixed as well.
inline Sound melted(const Sound* const* s, const float* w) {
    const int h = heaviest(s, w, -1); if (h < 0) return {}; Sound r = *s[h]; melt(s, w, h, r.p.v.data(), r.set); r.p.name = "Blend"; const auto mix = [&](bool second) -> PicturePtr { bool any = false, same = true; const Picture* first = nullptr; for (int k = 0; k < 4; ++k) if (s[k]) { const auto& p = second ? s[k]->b : s[k]->a; if (p) { any = true; if (!first) first = p.get(); } same &= p.get() == first; } if (!any) return {}; if (same) return second ? s[h]->b : s[h]->a; auto o = std::make_shared<Picture>(); o->name = "Blend"; for (size_t i = 0; i < o->d.size(); ++i) { float x = 0; for (int k = 0; k < 4; ++k) if (s[k]) if (const auto& p = second ? s[k]->b : s[k]->a) x += w[k] * (float) p->d[i]; o->d[i] = (uint8_t) std::min(255.f, x + .5f); } return o; };
    r.a = mix(false); r.b = mix(true); return r;
}

// Writes the blend's hold into the envelopes, for a voice that has to ring without the joystick.
inline void settle(Program& p, float hold) {
    if (hold <= 0) return; const int drop = (int) std::lround((1 - hold) * 32); for (int e = 0; e < 4; ++e) for (int o = 0; o < 6; ++o) { int top = 0; for (int i = 0; i < 4; ++i) { auto& l = p.v[(size_t) (opAt(e, o) + L1 + i)]; top = std::max(top, (int) l); l = (int16_t) std::max((int) l, top - drop); } }
}

// Pictures grow very loud and very soft voices. This brings them to one loudness by their carriers only, so the timbre stays.
inline float loudest(const Program& p) {                            // dB over the loudest 100 ms of one second, one note, no effects
    auto e = std::make_unique<Engine>(); e->prog = p; e->machine.effects = false; e->ensureWaves(); e->prepare(48000); e->noteOn(57, 100); std::array<float, 4800> l, r; float top = 1e-9f; for (int i = 0; i < 10; ++i) { e->process(l.data(), r.data(), 4800); float s = 0; for (size_t k = 0; k < l.size(); ++k) s += l[k] * l[k] + r[k] * r[k]; top = std::max(top, s / 9600); } return 10 * std::log10(top);
}
inline Program grown(const Picture& pic, int variation, bool two) {
    Program p = grow(pic, variation, two); for (int pass = 0; pass < 3; ++pass) { const float off = -21 - loudest(p); if (std::abs(off) < 1) break; const int step = (int) std::lround(std::clamp(off, -20.f, 40.f) / .75f); for (int e = 0; e < (two ? 2 : 1); ++e) { const auto w = wiringOf(routeOf(p, e)); for (int o = 0; o < 6; ++o) if (w.carrier[o]) { int16_t& v = p.o(e, o, OpLevel); int left = step; if (left > 0 && p.o(e, o, Corr) > 0 && v + left > 127) { left -= (int) std::lround(corrDb(p.o(e, o, Corr)) / .75f); p.o(e, o, Corr) = 0; } v = (int16_t) std::clamp(v + left, 40, 127); } } } return p;
}
} // namespace kg
