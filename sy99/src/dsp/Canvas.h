// Painting: brushes that draw on a picture and filters that change all of it. No audio here.
#pragma once
#include "Image.h"

namespace kg {
enum Brush { BrPen, BrAir, BrFilter, BrHarmonics, BrAttack, BrDecay, BrSpray, BrNote, BrSmooth, BrSmear, BrClone, BrErase, kBrushes };
inline const char* const kBrushNames[kBrushes] = { "Pen", "Air brush", "Filter brush", "Harmonics", "Attack", "Decay", "Spray", "Note", "Smoothing", "Smear", "Clone", "Eraser" };
enum Stroke { StDot, StLine, StRepeat, kStrokes };
inline const char* const kStrokeNames[kStrokes] = { "Dot", "Line", "Repeat" };
struct BrushSet { int kind = BrPen, stroke = StDot, grid = 16; float size = 8, power = .8f; Rgb colour { 1, .8f, .1f }; float cloneX = 0, cloneY = 0; bool light = false; };      // light: the filter brush brightens instead of darkening

namespace paint {
inline void mix(Picture& p, int x, int y, Rgb c, float w) { x = ((x % kPicW) + kPicW) % kPicW; if (y < 0 || y >= kPicH || w <= 0) return; const Rgb o = p.get(x, y); w = std::min(w, 1.f); p.set(x, y, { o.r + w * (c.r - o.r), o.g + w * (c.g - o.g), o.b + w * (c.b - o.b) }); }
inline void add(Picture& p, int x, int y, Rgb c, float w) { x = ((x % kPicW) + kPicW) % kPicW; if (y < 0 || y >= kPicH) return; const Rgb o = p.get(x, y); p.set(x, y, { o.r + w * c.r, o.g + w * c.g, o.b + w * c.b }); }
// one touch of the brush at (x, y), picture pixels; (dx, dy) is how far the hand moved since the last one
inline void touch(Picture& p, const BrushSet& b, float x, float y, float dx, float dy, make::Rng& r) {
    const int k = (int) b.size + 1, cx = (int) std::lround(x), cy = (int) std::lround(y); const float s = std::max(1.f, b.size * .5f); const auto round = [&](auto f) { for (int j = -k; j <= k; ++j) for (int i = -k; i <= k; ++i) { const float d = std::sqrt((float) (i * i + j * j)) / s; if (d < 2.2f) f(i, j, d); } };
    switch (b.kind) {
        case BrPen: round([&](int i, int j, float d) { mix(p, cx + i, cy + j, b.colour, b.power * std::clamp(1.4f - d, 0.f, 1.f)); }); break;
        case BrAir: round([&](int i, int j, float d) { add(p, cx + i, cy + j, b.colour, .16f * b.power * std::exp(-d * d * 1.2f)); }); break;
        case BrFilter: round([&](int i, int j, float d) { const Rgb c = p.get(cx + i, cy + j); if (cy + j < 0 || cy + j >= kPicH) return; const float g = std::exp(-d * d * 1.2f) * .3f * b.power, m = b.light ? 1 + g * 1.4f : 1 - g; p.set(((cx + i) % kPicW + kPicW) % kPicW, cy + j, { c.r * m, c.g * m, c.b * m }); }); break;
        case BrHarmonics: { const float base = (float) kPicH - y; for (int h = 1; h <= 12; ++h) { const float v = base * (float) h; if (v >= kPicH) break; const int yy = (int) ((float) kPicH - v); const float w = b.power / std::sqrt((float) h); for (int i = -(int) s; i <= (int) s; ++i) { mix(p, cx + i, yy, b.colour, w); mix(p, cx + i, yy - 1, b.colour, w * .4f); } } break; }
        case BrAttack: case BrDecay: { const int l = (int) (b.size * 5); for (int i = 0; i < l; ++i) { const float u = (float) i / (float) l, w = b.kind == BrDecay ? u * u : (1 - u) * (1 - u); for (int j = -(int) (s * .5f); j <= (int) (s * .5f); ++j) mix(p, cx + (b.kind == BrDecay ? i - l : i), cy + j, b.colour, w * b.power); } break; }
        case BrSpray: for (int n = 0; n < 3 + k / 2; ++n) { const float a = r() * kPi, q = std::sqrt(std::abs(r())) * b.size; mix(p, cx + (int) (std::cos(a) * q), cy + (int) (std::sin(a) * q), b.colour, b.power * (.5f + .5f * std::abs(r()))); } break;
        case BrNote: { const int w = kPicW / std::max(1, b.grid), x0 = (int) std::floor(x / (float) w) * w, h = std::max(1, (int) (b.size * .25f)); for (int i = 0; i < w - 1; ++i) for (int j = 0; j < h; ++j) mix(p, x0 + i, cy / h * h + j, b.colour, b.power * (1 - .5f * (float) i / (float) w)); break; }
        case BrSmooth: { const Picture o = p; round([&](int i, int j, float d) { Rgb a; for (int v = -2; v <= 2; ++v) for (int u = -2; u <= 2; ++u) { const Rgb c = o.get(cx + i + u, cy + j + v); a.r += c.r / 25; a.g += c.g / 25; a.b += c.b / 25; } mix(p, cx + i, cy + j, a, b.power * std::clamp(1.4f - d, 0.f, 1.f)); }); break; }
        case BrSmear: { const Picture o = p; round([&](int i, int j, float d) { Rgb c = o.get(cx + i - (int) std::lround(dx), cy + j - (int) std::lround(dy)); if (b.light) { const Rgb e = o.get(cx + i, cy + j); c = { std::max(c.r, e.r), std::max(c.g, e.g), std::max(c.b, e.b) }; } mix(p, cx + i, cy + j, c, b.power * std::clamp(1.4f - d, 0.f, 1.f)); }); break; }
        case BrClone: { const Picture o = p; round([&](int i, int j, float d) { mix(p, cx + i, cy + j, o.get((int) ((float) (cx + i) + b.cloneX), (int) ((float) (cy + j) + b.cloneY)), b.power * std::clamp(1.4f - d, 0.f, 1.f)); }); break; }
        default: round([&](int i, int j, float d) { mix(p, cx + i, cy + j, {}, b.power * std::clamp(1.4f - d, 0.f, 1.f)); }); break;
    }
}
inline void stroke(Picture& p, const BrushSet& b, float x0, float y0, float x1, float y1, make::Rng& r) {
    const float d = std::hypot(x1 - x0, y1 - y0), step = b.kind == BrPen || b.kind == BrErase ? std::max(1.f, b.size * .25f) : b.kind == BrHarmonics ? 1.f : std::max(1.f, b.size * .5f); const int n = std::max(1, (int) (d / step)); const auto once = [&](float x, float y) { touch(p, b, x, y, (x1 - x0) / (float) n, (y1 - y0) / (float) n, r); };
    for (int i = 0; i < n; ++i) { const float u = (float) (i + 1) / (float) n, x = x0 + u * (x1 - x0), y = y0 + u * (y1 - y0); if (b.stroke == StRepeat) { const float w = (float) kPicW / (float) std::max(1, b.grid); for (int k = 0; k < b.grid; ++k) once(x + (float) k * w, y); } else once(x, y); }
}
}

// ---- filters over the whole picture ----
inline const char* const kFilterNames[] = { "Motion Blur", "Quantize", "Echo", "Pre Echo", "Reverb", "Repeat", "Grid Filter", "Pulse", "Saw", "Shorten", "Attack", "Maximum", "Emboss Edges", "Invert", "Mirror", "Colour Swap" };
constexpr int kFilters = 16;
inline PicturePtr filtered(const Picture& in, int f, int grid, const Picture* other) {
    auto out = std::make_shared<Picture>(in); Picture& p = *out; const auto each = [&](auto fn) { for (int y = 0; y < kPicH; ++y) for (int x = 0; x < kPicW; ++x) p.set(x, y, fn(x, y)); }; const auto max = [](Rgb a, Rgb b) { return Rgb { std::max(a.r, b.r), std::max(a.g, b.g), std::max(a.b, b.b) }; }; const auto mul = [](Rgb a, float k) { return Rgb { a.r * k, a.g * k, a.b * k }; }; grid = std::max(1, grid); const int cell = std::max(2, kPicW / grid);
    switch (f) {
        case 0: for (int y = 0; y < kPicH; ++y) { Rgb s; for (int i = -12; i <= 12; ++i) { const Rgb c = in.get(i, y); s.r += c.r; s.g += c.g; s.b += c.b; } for (int x = 0; x < kPicW; ++x) { p.set(x, y, mul(s, 1 / 25.f)); const Rgb a = in.get(x + 13, y), b = in.get(x - 12, y); s = { s.r + a.r - b.r, s.g + a.g - b.g, s.b + a.b - b.b }; } } break;
        case 1: each([&](int x, int y) { return in.get(x / cell * cell + cell / 2, y); }); break;
        case 2: case 3: each([&](int x, int y) { Rgb c = in.get(x, y); for (int k = 1; k <= 4; ++k) c = max(c, mul(in.get(x + (f == 2 ? -k : k) * cell, y), std::pow(.6f, (float) k))); return c; }); break;
        case 4: for (int y = 0; y < kPicH; ++y) { Rgb e; for (int x = 0; x < 2 * kPicW; ++x) { const Rgb c = in.get(x, y); e = max(c, mul(e, .965f)); if (x >= kPicW) p.set(x - kPicW, y, e); } } break;
        case 5: each([&](int x, int y) { return in.get(x % (cell * 4), y); }); break;
        case 6: each([&](int x, int y) { return mul(in.get(x, y), y % 8 < 3 ? 1.f : .08f); }); break;
        case 7: each([&](int x, int y) { return mul(in.get(x, y), x % cell < cell / 2 ? 1.f : 0.f); }); break;
        case 8: each([&](int x, int y) { return mul(in.get(x, y), 1 - (float) (x % cell) / (float) cell); }); break;
        case 9: for (int y = 0; y < kPicH; ++y) for (int x = 0; x < kPicW; ++x) { const Rgb c = in.get(x, y); p.set(x, y, in.get(x + 6, y).lum() < c.lum() * .5f ? mul(c, .1f) : c); } break;
        case 10: each([&](int x, int y) { const Rgb c = in.get(x, y), d = in.get(x - 4, y); const float rise = std::max(0.f, c.lum() - d.lum()); return mul(c, std::min(2.f, .45f + rise * 3)); }); break;
        case 11: if (other) each([&](int x, int y) { return max(in.get(x, y), other->get(x, y)); }); else { float m = .01f; for (uint8_t v : in.d) m = std::max(m, (float) v / 255); each([&](int x, int y) { return mul(in.get(x, y), 1 / m); }); } break;
        case 12: each([&](int x, int y) { const Rgb a = in.get(x + 1, y), b = in.get(x - 1, y), c = in.get(x, y + 1), d = in.get(x, y - 1); const auto g = [](float q, float w, float e, float r) { return std::min(1.f, 1.8f * (std::abs(q - w) + std::abs(e - r))); }; return Rgb { g(a.r, b.r, c.r, d.r), g(a.g, b.g, c.g, d.g), g(a.b, b.b, c.b, d.b) }; }); break;
        case 13: each([&](int x, int y) { const Rgb c = in.get(x, y); return Rgb { 1 - c.r, 1 - c.g, 1 - c.b }; }); break;
        case 14: each([&](int x, int y) { return max(in.get(x, y), in.get(kPicW - 1 - x, y)); }); break;
        default: each([&](int x, int y) { const Rgb c = in.get(x, y); return Rgb { c.g, c.b, c.r }; }); break;
    }
    return out;
}

// Voices that come with a picture: which picture, the settings of the image room, and the sound under it.
struct Scene { const char* name; int a, b, voice; std::vector<std::pair<int, int>> set; };
inline const std::vector<Scene>& scenes() {
    static const std::vector<Scene> s = {
        { "Ribbon Reader", 0, 5, 0, { { ImSpeed, 34 }, { ImTone, 80 }, { ImSpace, 0 }, { ImRows, 48 } } },
        { "Fern Whisper", 1, 0, 1, { { ImSpeed, 28 }, { ImTone, 110 }, { ImSpace, 6 }, { ImStereo, 1 }, { ImRipple, 30 }, { ImOps, 60 } } },
        { "Orbiting Rings", 2, 7, 2, { { ImPath, 4 }, { ImSpeed, 52 }, { ImWave, 2 }, { ImTone, 50 }, { ImBlueAmt, 50 } } },
        { "Rain On Tines", 3, 6, 3, { { ImSpeed, 40 }, { ImTone, 100 }, { ImSpace, 4 }, { ImRows, 42 }, { ImLoop, 1 }, { ImOps, 40 } } },
        { "Harmonic Loom", 4, 2, 4, { { ImSpeed, 24 }, { ImWave, 1 }, { ImTone, 0 }, { ImLevel, 80 }, { ImOps, 20 } } },
        { "Nebula Breath", 5, 7, 5, { { ImPath, 5 }, { ImSpeed, 46 }, { ImWarp, 60 }, { ImSwirl, 40 }, { ImMorph, 20 }, { ImMorphWheel, 100 }, { ImTone, 40 } } },
        { "Step Machine", 6, 8, 6, { { ImSync, 4 }, { ImTogether, 1 }, { ImOps, 110 }, { ImRed, 1 }, { ImGreen, 2 }, { ImGreenAmt, 60 }, { ImLevel, 120 }, { ImTone, 90 }, { ImSpace, 1 }, { ImStereo, 1 } } },
        { "Two Suns", 7, 5, 0, { { ImPath, 3 }, { ImSpeed, 38 }, { ImWave, 3 }, { ImMelt, 50 }, { ImMotion, 40 } } },
        { "Lattice Engine", 8, 6, 1, { { ImSync, 3 }, { ImTogether, 1 }, { ImOps, 120 }, { ImWave, 2 }, { ImLevel, 110 }, { ImBlue, 4 }, { ImBlueAmt, 25 } } },
        { "Flame Choir", 9, 1, 2, { { ImPath, 2 }, { ImSpeed, 26 }, { ImTone, 120 }, { ImToneFm, 50 }, { ImSpace, 2 }, { ImWarp, 40 }, { ImBlur, 40 }, { ImRows, 64 } } } };
    return s;
}
// The sounds under the scenes: all six operators awake and held, so that a picture has something to play.
inline Program sceneVoice(int n) {
    using build::V; V v("Scene", "Pictures", n == 6 ? 3 : 4); static const float r[7][6] = { { 1, 1, 2, 3, 1, 5 }, { 1, 2, 1, 4, 3, 1 }, { 1, 3.5f, 2, 1.41f, 1, 7 }, { 1, 4, 2, 9, 1, 3 }, { 1, 1, 1, 2, 1, 3 }, { .5f, 1, 1, 2, 1.5f, 1 }, { 1, 2, 1, 3, .5f, 1 } }; static const int alg[7] = { 42, 34, 42, 42, 45, 30, 37 };
    const int els = n == 6 ? 1 : 2; for (int e = 0; e < els; ++e) { v.al(e, alg[n]); const auto w = wiringOf(routeOf(v.p, e)); for (int o = 1; o <= 6; ++o) { const bool c = w.carrier[o - 1]; v.op(e, o, c ? 116 : 92, r[n][o - 1], (e ? 1 : -1) * (o % 3 + 2), c ? 1 : 2).eg(e, o, n == 3 || n == 6 ? 60 : 44, 20, 58, 12, 56, n == 6 ? 44 : 28); v.opSet(e, o, Corr, std::min<int>(2, v.p.o(e, o - 1, Corr))); } v.fb(e, 6, 3).set(e, Detune, e ? 4 : -4).pan(e, e ? 16 : -16).flt(e, 2, 1, 104); }
    static const int fx[7] = { 33, 34, 60, 53, 34, 60, 54 }; return v.fx(1, fx[n]).wet(38);
}
inline const std::vector<Program>& programs() { static const std::vector<Program> all = [] { auto r = presets(); for (auto& s : scenes()) { Program p = sceneVoice(s.voice); p.name = s.name; p.v[Volume] = 108; r.push_back(std::move(p)); } return r; }(); return all; }
inline int sceneOf(int program) { const int n = (int) presets().size(); return program >= n && program < (int) programs().size() ? program - n : -1; }
}
