// The nine SYNTHESIS knobs, which reach into the sixteen points as if they were an ordinary attack, decay, sustain and release.
#pragma once
#include "Sound.h"
namespace ads {
enum Knob { KDelay, KAttack, KPeak, KDecay, KSustain, KRelease, KCoarse, KFine, KAmplitude, kKnobs };
inline const std::vector<float>& ratios() { static const std::vector<float> r { .125f, .25f, .5f, .75f, 1, 1.25f, 1.414f, 1.5f, 1.75f, 2, 2.5f, 2.756f, 3, 3.5f, 4, 4.5f, 5, 5.404f, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 24, 28, 32 }; return r; }
inline float timeOf(float x, float top) { return top * x * x * x; }
inline float placeOf(float t, float top) { return std::cbrt(std::clamp(t / top, 0.f, 1.f)); }
inline void stretch(Env& e, int a, int b, float want) { const float now = e.length(a, b); if (b < a) return; for (int i = a; i <= b; ++i) e.p[(size_t) i].time = now > 1e-5f ? e.p[(size_t) i].time * want / now : want / (float) (b - a + 1); }
inline bool insertPoint(Env& e, int at, Point q) { if (e.n >= kPoints) return false; for (int i = e.n; i > at; --i) e.p[(size_t) i] = e.p[(size_t) i - 1]; e.p[(size_t) at] = q; ++e.n; if (e.d >= at) ++e.d; if (e.s >= at) ++e.s; return true; }
inline void removePoint(Env& e, int at) { if (e.n <= 1) return; for (int i = at; i + 1 < e.n; ++i) e.p[(size_t) i] = e.p[(size_t) i + 1]; --e.n; if (e.d > at) --e.d; if (e.s > at) --e.s; e.s = std::clamp(e.s, 0, e.n - 1); e.d = std::clamp(e.d, 0, e.s); }
inline float knob(const Osc& o, bool pitch, int k) {
    const Env& e = pitch ? o.pitch : o.amp; const float top = pitch ? 2.f : 1.f;
    switch (k) {
        case KDelay: return placeOf(e.delay, 5); case KAttack: return placeOf(e.length(0, e.d), 10); case KPeak: return std::clamp(e.p[(size_t) e.d].level / top, 0.f, 1.f); case KDecay: return placeOf(e.length(e.d + 1, e.s), 20);
        case KSustain: return std::clamp(e.p[(size_t) e.s].level / top, 0.f, 1.f); case KRelease: return placeOf(e.length(e.s + 1, e.n - 1), 10); case KFine: return (o.fine + 100) / 200; case KAmplitude: return std::sqrt(o.level);
        default: { size_t b = 0; for (size_t i = 0; i < ratios().size(); ++i) if (std::abs(ratios()[i] - o.ratio) < std::abs(ratios()[b] - o.ratio)) b = i; return (float) b / (float) (ratios().size() - 1); }
    }
}
inline void turn(Osc& o, bool pitch, int k, float x) {
    Env& e = pitch ? o.pitch : o.amp; const float top = pitch ? 2.f : 1.f; x = std::clamp(x, 0.f, 1.f);
    const auto apart = [&] { if (e.s == e.d && insertPoint(e, e.s + 1, { 0, e.p[(size_t) e.s].level })) ++e.s; };          // decay and sustain need a point of their own
    switch (k) {
        case KDelay: e.delay = timeOf(x, 5); break; case KAttack: stretch(e, 0, e.d, timeOf(x, 10)); break; case KDecay: apart(); stretch(e, e.d + 1, e.s, timeOf(x, 20)); break;
        case KPeak: { apart(); const float was = e.p[(size_t) e.d].level, to = x * top; for (int i = 0; i <= e.d; ++i) { auto& l = e.p[(size_t) i].level; l = was > 1e-4f && i < e.d ? l * to / was : i == e.d ? to : l; } break; }
        case KSustain: { apart(); const float a = e.p[(size_t) e.d].level, was = e.p[(size_t) e.s].level, to = x * top; for (int i = e.d + 1; i <= e.s; ++i) { auto& l = e.p[(size_t) i].level; l = std::abs(was - a) > 1e-3f ? a + (l - a) * (to - a) / (was - a) : a + (to - a) * (float) (i - e.d) / (float) (e.s - e.d); }
            if (!pitch) for (int i = e.s + 1; i < e.n - 1; ++i) e.p[(size_t) i].level = was > 1e-3f ? e.p[(size_t) i].level * to / was : to * (float) (e.n - 1 - i) / (float) (e.n - 1 - e.s); break; }
        case KRelease: if (e.s == e.n - 1) e.to(0, pitch ? e.p[(size_t) e.s].level : 0); stretch(e, e.s + 1, e.n - 1, timeOf(x, 10)); break;
        case KCoarse: o.ratio = ratios()[(size_t) std::lround(x * (float) (ratios().size() - 1))]; break; case KFine: o.fine = x * 200 - 100; break; default: o.level = x * x;
    }
    e.tidy(pitch ? 4.f : 1.5f);
}
// Only what one oscillator puts out, with everything that modulates it.
inline Sound alone(Sound s, int o) {
    std::array<bool, kOscs> keep {}; keep[(size_t) o] = true; for (int n = 0; n < kOscs; ++n) for (int i = 0; i < s.count; ++i) if (const int t = s.osc[(size_t) i].to; t > 0 && keep[(size_t) t - 1]) keep[(size_t) i] = true;
    for (int i = 0; i < s.count; ++i) if (!keep[(size_t) i]) s.osc[(size_t) i].level = 0; s.osc[(size_t) o].to = 0; return s;
}
}
