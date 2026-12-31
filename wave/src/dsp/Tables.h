// The wavetables. A stored wave is half a cycle: 64 unsigned bytes. The other half is the same bytes backwards and
// upside down, so every wave is a sum of sines. A table names a few "key" waves and the machine fills the places between
// them by blending. Places 60 to 63 are always triangle, pulse, square and saw.
// The waves here are our own recipes. No wave from the original memory chips is included.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace wave {
constexpr double kPi = 3.14159265358979323846;
using Half = std::array<uint8_t, 64>;
using Cycle = std::array<int8_t, 128>;
using Table = std::array<Cycle, 64>;
constexpr int kTables = 32, kUpper = 30, kUser = 31;
struct TableSet { std::array<Table, kTables> table; std::array<std::string, kTables> name; };

inline Cycle unfold(const Half& h) { Cycle c; for (size_t i = 0; i < 64; ++i) { c[i] = (int8_t) (h[i] - 128); c[127 - i] = (int8_t) (127 - h[i]); } return c; }

struct Key { int place; Half wave; };
inline Half blend(const Half& a, const Half& b, int num, int den) { Half h; for (size_t i = 0; i < 64; ++i) h[i] = (uint8_t) ((a[i] * (den - num) + b[i] * num) / den); return h; }

inline Half shape(const std::function<double(double)>& f) { Half h; for (int i = 0; i < 64; ++i) h[(size_t) i] = (uint8_t) std::clamp((int) std::lround(127.5 + 126 * f((i + .5) / 128)), 0, 255); return h; }
inline Half analogWave(int place) {
    switch (place) {
        case 60: return shape([](double p) { return p < .25 ? 4 * p : 2 - 4 * p; });
        case 61: return shape([](double p) { return p < 1 / 16. ? .9 : 0.; });
        case 62: return shape([](double) { return .72; });
        default: return shape([](double p) { return .95 * (1 - 2 * p); });
    }
}
inline Table build(const std::vector<Key>& keys) {
    Table t; size_t k = 0;
    for (int p = 0; p < 64; ++p) {
        if (p >= 60) { t[(size_t) p] = unfold(analogWave(p)); continue; }
        while (k + 1 < keys.size() && keys[k + 1].place <= p) ++k;
        t[(size_t) p] = unfold(k + 1 < keys.size() && p > keys[k].place ? blend(keys[k].wave, keys[k + 1].wave, p - keys[k].place, keys[k + 1].place - keys[k].place) : keys[k].wave);
    }
    return t;
}

// ---- recipes: strength of harmonic k at place x (0..1) in the table ----
using Recipe = std::function<double(int k, double x)>;
inline Half additive(const Recipe& r, double x, bool spread) {
    std::array<double, 64> y {}; double peak = 1e-9, e = 0;
    for (int k = 1; k <= 48; ++k) { const double a = r(k, x); if (std::abs(a) < 1e-4) continue; e += a * a; const double sign = spread && (k * (k - 1) / 2) % 2 ? -1 : 1; for (int i = 0; i < 64; ++i) y[(size_t) i] += a * sign * std::sin(2 * kPi * k * (i + .5) / 128); }
    for (double v : y) peak = std::max(peak, std::abs(v));
    const double g = std::min(1 / peak, .62 / std::sqrt(std::max(e / 2, 1e-9)));          // full use of the 8 bits, without one place shouting over its neighbours
    Half h; for (size_t i = 0; i < 64; ++i) h[i] = (uint8_t) std::clamp((int) std::lround(127.5 + 127 * g * y[i]), 0, 255); return h;
}
inline Table fromRecipe(const Recipe& r, int step = 4, bool spread = false) { std::vector<Key> k; for (int p = 0; p < 60 + step; p += step) k.push_back({ p, additive(r, std::min(p / 60.0, 1.0), spread) }); return build(k); }
inline double bump(double k, double centre, double width) { const double d = (k - centre) / width; return std::exp(-.5 * d * d); }
inline double lowpass(double k, double edge, double slope = 4) { return 1 / std::sqrt(1 + std::pow(k / edge, 2 * slope)); }
inline double rise(double x, double from, double to) { return from * std::pow(to / from, x); }
inline double hashed(int a, int b) { uint32_t h = (uint32_t) a * 374761393u + (uint32_t) b * 668265263u; h = (h ^ (h >> 13)) * 1274126177u; return ((h ^ (h >> 16)) & 0xffff) / 65535.0; }

inline std::shared_ptr<const TableSet> ownTables() {
    static const std::shared_ptr<const TableSet> set = [] {
        auto s = std::make_shared<TableSet>(); int n = 0;
        auto put = [&](const char* name, Table t) { s->table[(size_t) n] = t; s->name[(size_t) n++] = name; };
        auto saw = [](int k) { return 1.0 / k; }; auto odd = [](int k) { return k % 2 ? 1.0 / k : 0.0; };
        auto reso = [](double k, double edge, double q) { return lowpass(k, edge) / std::sqrt(k) + q * bump(k, edge, .7 + edge * .05); };
        put("RESONANCE",   fromRecipe([=](int k, double x) { return x == 0 ? k == 1 : reso(k, rise(x, 1, 22), .9); }));
        put("TWIN PEAKS",  fromRecipe([=](int k, double x) { return reso(k, rise(x, 1, 12), .7) + x * .7 * bump(k, rise(x, 4, 34), 1.2); }));
        put("MALLETS",     fromRecipe([=](int k, double x) { return (k == 1) + x * (.6 * (k == 4) + .7 * x * (k == 10) + .5 * x * (k == 17) + .5 * x * x * (k == 27) + .3 * (k == 3)); }));
        put("REED SWEEP",  fromRecipe([=](int k, double x) { return odd(k) * lowpass(k, rise(x, 1, 40), 2); }));
        put("RISING BELLS",fromRecipe([=](int k, double x) { const double c = 1 + 30 * x; return .5 * (k == 1) + bump(k, c, .6) + .5 * bump(k, c * 1.5, .6); }));
        put("MIXTURE",     fromRecipe([=](int k, double x) { return saw(k) * .5 + (k % 4 == 0 ? .35 * lowpass(k, rise(x, 6, 44)) : 0) + .4 * x * bump(k, 36, 5); }, 4, true));
        put("SAW SWEEP",   fromRecipe([=](int k, double x) { return saw(k) * lowpass(k, rise(x, 1, 48), 2); }));
        put("SOFT WOOD",   fromRecipe([=](int k, double x) { return saw(k) * std::pow(lowpass(k, rise(x, 1.2, 14), 1), 2); }));
        put("HOLLOW",      fromRecipe([=](int k, double x) { const double e = 14 * std::abs(1 - x * 2.4); return saw(k) * (1 - lowpass(k, e + .5, 3)) + .25 * bump(k, e + 1, 1); }));
        put("MID FORMANT", fromRecipe([=](int k, double x) { return .5 * saw(k) + bump(k, 5 + 9 * x, 1.6); }));
        put("TWO FORMANTS",fromRecipe([=](int k, double x) { return .3 * saw(k) + bump(k, 4 + 5 * x, 1.2) + .6 * bump(k, 16 - 6 * x, 1.6); }));
        put("DUSK",        fromRecipe([=](int k, double x) { const double u = std::sin(kPi * x); return (k == 1) + .8 * u * bump(k, 2 + 5 * u, 1.4) + .25 * u * saw(k); }));
        put("HIGH SWEEP",  fromRecipe([=](int k, double x) { return .45 * (k == 1) + bump(k, 14 + 28 * x, 2.4); }, 4, true));
        put("HAMMERED",    fromRecipe([=](int k, double x) { return .12 * (k == 1) + (.3 + .7 * hashed(k, (int) (x * 5))) * bump(k, 11 + 20 * x, 8); }, 6, true));
        put("REGISTERS",   fromRecipe([=](int k, double x) { static const int bar[7][9] = { { 8,0,0,0,0,0,0,0,0 }, { 8,8,0,0,0,0,0,0,0 }, { 8,8,8,0,0,0,0,0,0 }, { 8,6,0,8,0,0,0,0,0 }, { 8,0,8,0,0,6,0,0,0 }, { 8,8,4,6,0,4,0,8,0 }, { 8,8,8,8,6,8,5,8,8 } };
            static const int h[9] = { 1, 2, 3, 4, 5, 6, 8, 12, 16 }; const auto& b = bar[std::min(6, (int) (x * 6.99))]; double a = 0; for (int i = 0; i < 9; ++i) if (h[i] == k) a = b[i] / 8.0; return a; }, 8));
        put("BELLOWS",     fromRecipe([=](int k, double x) { return (1 - x) * (.3 * (k == 1) + (k == 2) + .8 * (k == 3)) + x * saw(k); }));
        put("WILD COMB",   fromRecipe([=](int k, double x) { return saw(k) * 2 * std::abs(std::sin(kPi * k * (.07 + .45 * x))) * (.35 + .65 * std::abs(std::cos(9 * x))); }, 3));
        put("OCTAVES",     fromRecipe([=](int k, double x) { const int q = (int) (x * 15); return (k == 1) + (q % 5 ? .8 * (k == 2) : 0) + (q % 3 ? .55 * hashed(q, k / 4) * (k > 6 && k % 2 == 0) * lowpass(k, 30) : 0); }));
        put("VALLEY",      fromRecipe([=](int k, double x) { return saw(k) * lowpass(k, 2 + 40 * std::pow(std::abs(2 * x - 1), 1.7), 2.5); }));
        put("ELECTRIC",    fromRecipe([=](int k, double x) { return .8 * (k == 1) * (1 - .9 * x) + .3 * (k == 2) + .5 * bump(k, 11, 2) * (.5 + .5 * std::cos(12 * x)) + .4 * bump(k, 19, 2.5) * (.5 + .5 * std::sin(15 * x)); }));
        put("DICE",        fromRecipe([=](int k, double x) { const int q = (int) (x * 30 + .5); return .35 * (k == 1) + (k == 1 + (int) (hashed(q, 7) * 26)) + .6 * (k == 1 + (int) (hashed(q, 9) * 12)); }, 2));
        put("SKYWARD",     fromRecipe([=](int k, double x) { return (k == 1) * (1 - .6 * x) + x * bump(k, 6 + 34 * x, 3); }, 4, true));
        put("ECHOES",      fromRecipe([=](int k, double x) { const double u = std::fmod(x * 4.999, 1), a = 1 - .18 * std::floor(x * 4.999); return (k == 1) + a * (1 - u) * saw(k) * 1.6 * lowpass(k, 3 + 26 * a * (1 - u)); }, 3));
        put("FOLDED",      build([&] { std::vector<Key> k; for (int p = 0; p <= 60; p += 4) k.push_back({ p, shape([p](double t) { return .8 * std::sin((1 + p * .16) * std::sin(2 * kPi * t)); }) }); return k; }()));
        put("ORGAN CLIMB", fromRecipe([=](int k, double x) { return (k == 1) + .7 * (k == 2) + .5 * (k == 4) + .7 * bump(k, 3 + 29 * x, .7); }));
        put("TWO WAVES",   fromRecipe([=](int k, double x) { const double u = std::pow(std::abs(std::cos(1.5 * kPi * x)), 1.3); return saw(k) * lowpass(k, 1 + 32 * u * (1 - .4 * x)) + .5 * u * bump(k, 9 + 6 * x, 1.5); }));
        put("BRASS",       fromRecipe([=](int k, double x) { return saw(k) * lowpass(k, rise(x, 1.6, 26), 1.6) * (1 + 1.6 * bump(k, 5, 2)) + .16 * x * bump(k, 13, 3); }));
        put("VOWELS",      fromRecipe([=](int k, double x) { static const double f[6][3] = { { 1.3, 3.4, 11 }, { 1.7, 3.2, 10.5 }, { 3, 4.6, 11 }, { 3.6, 5.4, 11.5 }, { 2.3, 8.6, 11.8 }, { 1.2, 10.6, 13.6 } };   // u o a ae e i, sung near C4
            const double p = std::min(x * 5, 4.999); const int i = (int) p; double a = 0; static const double g[3] = { 1, .55, .3 }; for (int m = 0; m < 3; ++m) { const double c = f[i][m] + (f[i + 1][m] - f[i][m]) * (p - i); a += g[m] * bump(k, c, .55 + .05 * c); } return a + .25 * (k == 1) + .06 * saw(k); }, 4, true));
        put("SYNC",        build([&] { std::vector<Key> k; for (int p = 0; p < 60; ++p) k.push_back({ p, shape([p](double t) { const double u = t * (1 + p / 8.0); return .9 * (1 - 2 * (u - std::floor(u))); }) }); return k; }()));
        put("PULSE WIDTH", build([&] { std::vector<Key> k; for (int p = 0; p < 60; ++p) k.push_back({ p, shape([p](double t) { return t < .5 - p / 128.0 ? .72 : 0.; }) }); return k; }()));
        put("UPPER WAVES", fromRecipe([=](int k, double x) { const int part = std::min(3, (int) (x * 4)); const double u = x * 4 - part; return part == 0 ? saw(k) * lowpass(k, 40 - 34 * u) : part == 1 ? bump(k, 3 + 20 * u, 1) + .5 * (k == 1) : part == 2 ? odd(k) * (.3 + bump(k, 21 - 14 * u, 3) * 6) : (k == 1) + .5 * (1 - u) * bump(k, 24, 4); }));
        put("USER TABLE",  fromRecipe([=](int k, double) { return k == 1; }));
        return std::shared_ptr<const TableSet>(s);
    }();
    return set;
}

// ---- reading an owner's own chip image: tables first, then 256 half waves from byte 768 on ----
// A table is one number byte, then pairs of (wave, place) up to the pair whose place is 60 or more.
inline std::shared_ptr<const TableSet> readChips(const uint8_t* d, size_t size) {
    if (size < 768 + 256 * 64) return {};
    auto s = std::make_shared<TableSet>(*ownTables()); size_t at = 0; int found = 0;
    while (found < 29 && at + 3 < 768) {
        std::vector<Key> keys; size_t p = at + 1; bool good = true;
        while (true) {
            if (p + 1 >= 768) { good = false; break; }
            const int place = d[p + 1]; if (place > 63 || (keys.empty() ? place != 0 : place <= keys.back().place)) { good = false; break; }
            Half h; std::copy_n(d + 768 + 64 * (size_t) d[p], 64, h.begin()); keys.push_back({ place, h }); p += 2; if (place >= 60) break;
        }
        if (!good) break;
        const int to = found < 28 ? found : kUpper; s->table[(size_t) to] = build(keys); s->name[(size_t) to] = found < 28 ? "CHIP TABLE " + std::to_string(found) : "CHIP UPPER"; ++found; at = p;
    }
    return found >= 28 ? s : nullptr;
}
// Any recording as a user table: cut into single cycles of "cycle" samples (or 64 equal parts), read at 128 points each.
inline Table fromRecording(const std::vector<float>& x, int cycle) {
    const int n = (int) x.size(), cycles = cycle > 0 ? std::max(1, n / cycle) : 64; const double len = cycle > 0 ? cycle : n / 64.0; double peak = 1e-6; for (float v : x) peak = std::max(peak, (double) std::abs(v));
    Table t; for (int p = 0; p < 64; ++p) { const double c = cycles > 1 ? p * (cycles - 1) / 63.0 : 0; const int whole = (int) (c + .5);
        for (int i = 0; i < 128; ++i) { double a = 0; int m = 0; for (double q = (whole + i / 128.0) * len; m == 0 || q < (whole + (i + 1) / 128.0) * len - 1e-6; q += 1, ++m) a += x[(size_t) std::clamp((int) q, 0, n - 1)]; t[(size_t) p][(size_t) i] = (int8_t) std::clamp((int) std::lround(a / m / peak * 127), -128, 127); } }
    return t;
}
}
