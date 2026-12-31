// Samples. The library holds our own stand-ins for the instrument's 267 preset waves, built by calculation when first used;
// a Bank holds what the player loads: single samples, wave cards, disks.
#pragma once
#include "Tables.h"
#include <atomic>
#include <mutex>
#include <thread>

namespace kg {
struct Sample {
    std::vector<int16_t> d; float rate = 48000, key = 60, gain = 1; int start = 0, end = 0, loopA = 0; uint8_t mode = 0;     // mode 0 one shot, 1 loop, 2 backward once, 3 backward loop
    bool loops() const { return mode & 1; } bool backward() const { return mode & 2; }
};
struct Wave {
    std::string name; std::vector<std::shared_ptr<const Sample>> s; std::array<int16_t, 128> map {};        // key -> sample, -1 silent
    const Sample* at(int key) const { const int i = map[(size_t) std::clamp(key, 0, 127)]; return i >= 0 && i < (int) s.size() ? s[(size_t) i].get() : nullptr; }
};
using WavePtr = std::shared_ptr<const Wave>;

namespace make {
struct Rng { uint32_t s; float operator()() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (float) (int32_t) s * 4.6566e-10f; } };
inline std::shared_ptr<Sample> pack(std::vector<float>& x, float key, float rate, int loopA, float peak = .8f) {
    float m = 1e-6f; for (float v : x) m = std::max(m, std::abs(v)); auto s = std::make_shared<Sample>(); s->d.reserve(x.size() + 4);
    for (float v : x) s->d.push_back((int16_t) std::lround(v / m * peak * 32767)); s->key = key; s->rate = rate; s->end = (int) x.size(); s->loopA = std::max(0, loopA); s->mode = loopA >= 0 ? 1 : 0; return s;
}
// Partials of a tone: level and decay per harmonic, with a few shapes that recur in the real world.
struct Tone { float tilt = 1; bool odd = false; float comb = 0; float form[3] { 0, 0, 0 }, formLevel = 0; float stretch = 0; float decay = 0; float attack = .02f, noise = 0, blow = 0, chorus = 0, drive = 0, pick = 0; int max = 60; };
inline WavePtr tone(const std::string& name, const Tone& t, uint32_t seed) {
    auto w = std::make_shared<Wave>(); w->name = name; const float rate = 32000; Rng r { seed * 7919 + 17 };
    for (int zone = 0; zone < 5; ++zone) {
        const float key = 36.f + 14.f * (float) zone; float f0 = 440 * std::exp2((key - 69) / 12);
        const int period = 0; (void) period; const bool struck = t.decay > 0;
        const int body = struck ? (int) (rate * .55f) : (int) (rate * .14f);
        // the loop holds a whole number of cycles, so f0 is nudged to fit
        const int loopLen = t.chorus > 0 ? 16000 : struck ? (int) (rate / f0 * std::max(1.f, std::round(f0 * .03f)) + .5f) : 8000; const float cycles = std::max(1.f, std::round((float) loopLen * f0 / rate)); f0 = cycles * rate / (float) loopLen;
        const int n = body + loopLen; std::vector<float> x((size_t) n), loopTone((size_t) n);
        const int parts = std::min(t.max, (int) (rate * .46f / f0)); const int layers = t.chorus > 0 ? 3 : 1;
        for (int h = 1; h <= parts; ++h) {
            if (t.odd && !(h & 1) && h > 1) { if (h > 12) continue; }
            float a = std::pow((float) h, -t.tilt); if (t.odd && !(h & 1)) a *= .12f;
            if (t.comb > 0) a *= std::abs(std::sin(kPi * (float) h * t.comb)) + .02f;
            if (t.formLevel > 0) { const float hz = (float) h * f0; float g = .12f; for (float c : t.form) if (c > 0) { const float o = std::log2(hz / c) * 2.6f; g += std::exp(-o * o); } a *= 1 - t.formLevel + t.formLevel * g * 1.6f; }
            if (a < 1e-4f) continue;
            for (int l = 0; l < layers; ++l) {
                const float off = layers > 1 ? (float) (l - 1) * std::max(1.f, std::round(t.chorus * (float) h * .5f)) / cycles : 0;
                float c = ((float) h + off); if (t.stretch > 0) c = std::round(cycles * (float) h * std::sqrt(1 + t.stretch * (float) (h * h))) / cycles;
                const float step = 2 * kPi * c * f0 / rate; if (step > 3) continue;
                const float ph = r() * kPi; double re = std::cos(ph), im = std::sin(ph); const double cr = std::cos((double) step), ci = std::sin((double) step);
                const float sus = struck ? std::exp(-t.decay * (float) h * .32f * .55f) : 1; const float k = struck ? std::exp(-t.decay * (float) h * .32f / rate) : 1; float e = 1;
                const float rise = 1 / (rate * t.attack * (1 + .06f * (float) h));  float up = t.attack > 0 ? 0.f : 1.f;
                for (int i = 0; i < n; ++i) { up = std::min(1.f, up + rise); const float g = i < body ? std::max(e, sus) : sus; e *= k; x[(size_t) i] += a * g * up * (float) im; const double q = re * cr - im * ci; im = re * ci + im * cr; re = q; }
            }
        }
        float m = 1e-6f; for (float v : x) m = std::max(m, std::abs(v)); for (auto& v : x) v /= m;
        if (t.drive > 0) for (auto& v : x) v = std::tanh(v * (1 + t.drive * 6)) * .8f;
        float lp = 0, bp = 0;
        if (t.noise > 0) for (int i = 0; i < std::min(body, (int) (rate * .09f)); ++i) { const float v = r(); lp += .35f * (v - lp); bp += .08f * (lp - bp); x[(size_t) i] += (lp - bp) * t.noise * std::exp(-(float) i / (rate * .016f)); }
        if (t.pick > 0) for (int i = 0; i < 60; ++i) x[(size_t) i] += t.pick * r() * (1 - (float) i / 60);
        if (t.blow > 0) { std::vector<float> nz((size_t) n); lp = bp = 0; for (int i = 0; i < n + 2000; ++i) { const float v = r(); lp += .3f * (v - lp); bp += .05f * (lp - bp); if (i >= 2000) nz[(size_t) (i - 2000)] = lp - bp; }
            for (int i = 0; i < 1500 && i < body; ++i) { const float g = (float) i / 1500; const size_t e = (size_t) (n - 1500 + i), p = (size_t) (body - 1500 + i); nz[e] = nz[e] * std::sqrt(1 - g) + nz[p] * std::sqrt(g); }          // the breath meets itself at the loop
            for (int i = 0; i < n; ++i) x[(size_t) i] += nz[(size_t) i] * t.blow * std::min(1.f, (float) i / 600); }
        auto s = pack(x, 0, rate, body); s->key = 69 + 12 * std::log2(f0 / 440); w->s.push_back(s);
    }
    for (int k = 0; k < 128; ++k) w->map[(size_t) k] = (int16_t) std::clamp((k - 29) / 14, 0, 4); return w;
}
// Struck metal, wood and skin: free partials with their own decay, a pitch drop, and filtered noise.
struct Hit { float hz = 200, drop = 0, dropTime = .03f, body = .2f, noise = 0, noiseHz = 3000, noiseQ = .8f, noiseTime = .1f, click = 0, len = .5f; std::vector<float> parts { 1 }; float spread = .7f; int bursts = 1; float key = 60; float drive = 0; bool tuned = false; };
inline WavePtr hit(const std::string& name, const Hit& h, uint32_t seed) {
    auto w = std::make_shared<Wave>(); w->name = name; const float rate = 40000; Rng r { seed * 104729 + 11 }; const int n = (int) (rate * h.len); std::vector<float> x((size_t) n);
    for (size_t p = 0; p < h.parts.size(); ++p) {
        float ph = 0; const float amp = std::pow(h.spread, (float) p), tau = h.body * std::pow(h.parts[p] / h.parts[0], -.5f);
        for (int i = 0; i < n; ++i) { const float t = (float) i / rate, f = h.hz * h.parts[p] * (1 + h.drop * std::exp(-t / h.dropTime)); if (f < rate * .45f) { ph += f / rate; ph -= std::floor(ph); x[(size_t) i] += amp * std::sin(2 * kPi * ph) * std::exp(-t / tau) * std::min(1.f, (float) i / 12); } }
    }
    if (h.noise > 0) { float lo = 0, bd = 0; const float g = 2 * std::sin(kPi * std::min(h.noiseHz, rate * .16f) / rate), q = 1 / h.noiseQ;
        for (int i = 0; i < n; ++i) { const float t = (float) i / rate; float e = 0; for (int b = 0; b < h.bursts; ++b) { const float u = t - (float) b * .011f; if (u >= 0) e = std::exp(-u / (b + 1 < h.bursts ? .006f : h.noiseTime)); } const float in = r() * e; const float hi = in - lo - q * bd; bd += g * hi; lo += g * bd; x[(size_t) i] += h.noise * (h.noiseHz > 5000 ? hi : bd + .4f * hi); } }
    for (int i = 0; i < 40 && i < n; ++i) x[(size_t) i] += h.click * (1 - (float) i / 40) * r(); if (h.drive > 0) for (auto& v : x) v = std::tanh(v * (1 + 3 * h.drive));
    for (int i = 0; i < 400 && i < n; ++i) x[(size_t) (n - 1 - i)] *= (float) i / 400;
    w->s.push_back(pack(x, h.tuned ? 69 + 12 * std::log2(h.hz * h.parts[0] / 440) : h.key, rate, -1, .9f)); w->map.fill(0); return w;
}
inline bool has(const std::string& s, const char* t) { return s.find(t) != std::string::npos; }

// Our own recipe for each preset wave name.
inline WavePtr preset(int no) {                                   // 1..267
    const std::string n = kWaveNames[no - 1]; const uint32_t sd = (uint32_t) no; const float v = (float) (n.back() >= '1' && n.back() <= '9' ? n.back() - '1' : 0);
    Tone t; Hit h; const auto T = [&] { return tone(n, t, sd); }; const auto H = [&] { return hit(n, h, sd); };
    // drums and percussion first
    if (has(n, "BD Wv")) { t = {}; t.tilt = 2.2f; t.attack = 0; t.max = 8; return T(); }
    if (n.rfind("BD", 0) == 0) { h.hz = 46 + 4 * v; h.drop = 2.5f + .5f * v; h.dropTime = .018f + .004f * v; h.body = .13f + .03f * v; h.noise = .15f; h.noiseHz = 2500; h.noiseTime = .012f; h.click = .3f + .1f * (float) ((int) v % 3); h.drive = .2f * (float) ((int) v % 4); return H(); }
    if (n == "SD roll" || n == "SD Roll") { auto w = std::make_shared<Wave>(); Rng r { 99 }; std::vector<float> x(40000); float lo = 0, bd = 0; for (int i = 0; i < 40000; ++i) { const float e = .35f + .65f * std::exp(-(float) (i % 1600) / 500); const float hi = r() * e - lo - 1.2f * bd; bd += .3f * hi; lo += .3f * bd; x[(size_t) i] = bd + .3f * hi; } w->name = n; w->s.push_back(pack(x, 60, 40000, 8000)); w->map.fill(0); return w; }
    if (has(n, "SD Side") || n == "Rim") { h.hz = 480; h.parts = { 1, 2.6f, 4.1f }; h.body = .025f; h.noise = .3f; h.noiseHz = 3500; h.noiseTime = .015f; h.click = .7f; h.len = .15f; return H(); }
    if (has(n, "SD Wv") || has(n, "Drum Wv")) { t.tilt = .6f; t.stretch = .01f; t.attack = 0; t.max = 20; return T(); }
    if (n.rfind("SD", 0) == 0) { h.hz = 170 + 14 * v; h.parts = { 1, 1.73f }; h.drop = .5f; h.body = .06f + .01f * v; h.noise = .9f; h.noiseHz = 2200 + 500 * (float) ((int) v % 4); h.noiseTime = .07f + .02f * v; h.click = .4f; h.len = .4f; return H(); }
    if (has(n, "Toms Wv")) { t.tilt = 1.8f; t.stretch = .006f; t.attack = 0; t.max = 10; return T(); }
    if (n.rfind("Tom", 0) == 0) { h.hz = 80 + 22 * v; h.parts = { 1, 1.59f, 2.14f }; h.spread = .35f; h.drop = .6f; h.dropTime = .05f; h.body = .25f; h.noise = .15f; h.noiseHz = 1800; h.noiseTime = .03f; h.click = .3f; h.len = .8f; return H(); }
    if (n.rfind("HH", 0) == 0) { const bool open = has(n, "op") || has(n, "Op"), an = has(n, "Anlg"); h.hz = an ? 3100 : 3420; h.parts = { 1, 1.342f, 1.2312f, 1.6532f, 1.9523f, 2.1523f }; h.spread = .9f; h.body = open ? .3f : .03f; h.noise = 1.2f; h.noiseHz = 8000; h.noiseTime = open ? .32f : has(n, "Foot") ? .02f : .045f; h.len = open ? 1 : .2f; return H(); }
    if (has(n, "Cymbal Wv")) { t.tilt = .1f; t.stretch = .09f; t.attack = 0; t.max = 30; return T(); }
    if (n == "Crash" || n == "Ride" || n == "Choke") { h.hz = n == "Ride" ? 2600 : 2100; h.parts = { 1, 1.21f, 1.47f, 1.83f, 2.19f, 2.71f, 3.13f }; h.spread = .93f; h.body = n == "Ride" ? .6f : .4f; h.noise = n == "Ride" ? .5f : 1.6f; h.noiseHz = 6500; h.noiseTime = n == "Choke" ? .08f : .5f; h.click = n == "Ride" ? .6f : .1f; h.len = n == "Choke" ? .4f : 1.6f; return H(); }
    if (has(n, "Claps")) { h.parts = { 1 }; h.hz = 10; h.body = .001f; h.noise = 1; h.noiseHz = 1200 + 300 * v; h.noiseQ = 2; h.noiseTime = .11f; h.bursts = 4; return H(); }
    if (has(n, "Cowbell")) { h.hz = 545 + 60 * v; h.parts = { 1, 1.505f, 2.9f }; h.spread = .8f; h.body = .12f; h.drive = .5f; return H(); }
    if (has(n, "Tambrn")) { h.hz = 4700; h.parts = { 1, 1.17f, 1.36f, 1.71f }; h.spread = .9f; h.body = .13f; h.noise = 1; h.noiseHz = 7500; h.noiseTime = .12f; h.bursts = 3; return H(); }
    if (has(n, "Shaker") || has(n, "Cabassa") || has(n, "Maracas")) { h.parts = { 1 }; h.hz = 10; h.body = .001f; h.noise = 1; h.noiseHz = has(n, "Cab") ? 6200 : 7500; h.noiseQ = 1.4f; h.noiseTime = has(n, "Shaker") ? .05f : .03f; h.bursts = has(n, "Cab") ? 3 : 2; h.len = .25f; return H(); }
    if (has(n, "FngrSnap")) { h.hz = 1450; h.body = .02f; h.noise = .8f; h.noiseHz = 2100; h.noiseQ = 3; h.noiseTime = .04f; h.bursts = 2; h.len = .3f; return H(); }
    if (has(n, "Anlg Perc") || has(n, "AnlgPerc")) { h.hz = 420; h.drop = 3; h.dropTime = .06f; h.body = .2f; return H(); }
    if (has(n, "NoisePrc")) { h.hz = 300; h.body = .02f; h.noise = 1.2f; h.noiseHz = 1700; h.noiseQ = 4; h.noiseTime = .12f; return H(); }
    if (has(n, "Scratch")) { h.hz = 700; h.drop = -.7f; h.dropTime = .09f; h.parts = { 1, 1.9f, 3.3f }; h.body = .1f; h.noise = .8f; h.noiseHz = 1500; h.noiseTime = .1f; h.len = .3f; return H(); }
    if (has(n, "Agogo")) { h.hz = 820; h.parts = { 1, 2.75f, 4.2f }; h.body = .25f; h.spread = .5f; return H(); }
    if (has(n, "Bongo") || has(n, "Cga") || has(n, "Tabla") || has(n, "Timbale") || has(n, "Temple") || has(n, "Clave") || has(n, "Styroll") || has(n, "Bamboo")) {
        h.hz = has(n, "Bongo") ? 390.f : has(n, "Cga Lo") || has(n, "CgaLo") ? 190.f : has(n, "Cga") ? 260.f : has(n, "Tabla Hi") ? 350.f : has(n, "Tabla") ? 130.f : has(n, "Timbale") ? 420 - 90 * v : has(n, "Temple") ? 600.f : has(n, "Clave") ? 2450.f : 900.f;
        h.parts = has(n, "Tabla") ? std::vector<float> { 1, 2, 3.01f, 4 } : has(n, "Timbale") ? std::vector<float> { 1, 1.6f, 2.3f, 3.1f } : std::vector<float> { 1, 1.65f, 2.4f }; h.spread = has(n, "Clave") ? .15f : .45f; h.body = has(n, "Slp") ? .05f : has(n, "Clave") ? .05f : has(n, "Tabla") ? .3f : .14f; h.drop = has(n, "Tabla Lo") ? -.25f : .15f; h.click = has(n, "Slp") ? 1.f : .4f; h.noise = has(n, "Slp") ? .6f : .12f; h.noiseTime = .02f; return H(); }
    if (has(n, "Guiro") || has(n, "Giri")) { h.hz = 10; h.body = .001f; h.noise = 1; h.noiseHz = 2400; h.noiseQ = 3; h.noiseTime = .02f; h.bursts = 18 + 8 * (int) v; h.len = .45f; return H(); }
    if (n == "Whistle") { t.tilt = 3; t.blow = .3f; t.max = 4; return T(); }
    if (has(n, "BellTree")) { h.hz = 2600; h.parts = { 1, 1.12f, 1.27f, 1.41f, 1.6f, 1.83f, 2.05f, 2.4f }; h.spread = .95f; h.body = .5f; h.len = 1.5f; return H(); }
    if (n == "Timpani") { h.hz = 98; h.parts = { 1, 1.5f, 1.98f, 2.44f }; h.spread = .6f; h.body = .6f; h.noise = .15f; h.noiseHz = 900; h.noiseTime = .04f; h.len = 1.5f; h.tuned = true; return H(); }
    if (n == "Water" || n == "Tear" || n == "Bulb") { h.hz = 620; h.drop = n == "Water" ? -.55f : 1.2f; h.dropTime = .07f; h.body = .09f; h.len = .4f; h.click = .1f; return H(); }
    if (has(n, "Cup Echo") || has(n, "Temp Ra")) { h.hz = has(n, "Cup") ? 1300.f : 240.f; h.parts = { 1, 2.32f, 3.9f, 5.7f }; h.spread = .7f; h.body = .35f; h.len = 1.2f; return H(); }
    if (n == "Noise" || n == "Steam" || n == "Airy") { auto w = std::make_shared<Wave>(); w->name = n; Rng r { sd }; std::vector<float> x(32000); float lo = 0, hi = 0; for (auto& q : x) { const float z = r(); lo += .3f * (z - lo); hi += .05f * (z - hi); q = n == "Noise" ? z : n == "Steam" ? z - lo : lo - hi; } w->s.push_back(pack(x, 60, 40000, 0, .6f)); w->map.fill(0); return w; }
    // pitched sounds
    const bool still = has(n, "Wv") || has(n, "NP") || has(n, "Np");
    if (has(n, "Piano")) { t.tilt = 1.25f; t.stretch = .0002f; t.decay = has(n, "Dmp") ? 6.f : 1.6f; t.attack = .002f; t.noise = .5f; t.comb = .125f; }
    else if (has(n, "E.P")) { t.tilt = 1.9f + .3f * v; t.decay = 1.5f; t.attack = .002f; t.pick = .1f; t.max = 14; }
    else if (has(n, "Mute") && !has(n, "Eg")) { t.tilt = .7f; t.form[0] = 1700; t.form[1] = 3200; t.formLevel = .9f; t.attack = .025f; }
    else if (has(n, "Trumpet") || has(n, "Brass") || has(n, "BrsFall") || has(n, "Trombone")) { t.tilt = .85f; t.form[0] = has(n, "Tromb") ? 600.f : 1200.f; t.form[1] = 2200; t.formLevel = .5f; t.attack = .04f; t.noise = .1f; if (has(n, "Bra")) t.chorus = 1; }
    else if (has(n, "Horn") || has(n, "Flugel") || has(n, "Tuba")) { t.tilt = 1.7f; t.form[0] = 450; t.formLevel = .5f; t.attack = .05f; }
    else if (has(n, "Sax") || has(n, "sax") || has(n, "Tenor") || has(n, "Baritone") || has(n, "Soprano")) { t.tilt = .9f; t.form[0] = has(n, "Bar") ? 500.f : has(n, "Sop") ? 1300.f : 800.f; t.form[1] = 2400; t.formLevel = .75f; t.attack = .03f; t.blow = .05f; t.noise = .2f; if (n == "Tenors") t.chorus = 1.4f; }
    else if (has(n, "Flute") || has(n, "Picco") || has(n, "Reco") || has(n, "PanFlute") || has(n, "Bottle")) { t.tilt = 2.2f; t.blow = has(n, "Pan") || has(n, "Bottle") ? .22f : .07f; t.noise = .25f; t.attack = .04f; t.max = 14; t.odd = has(n, "Reco"); }
    else if (has(n, "Clarinet")) { t.tilt = 1; t.odd = true; t.attack = .03f; t.form[0] = 1500; t.formLevel = .4f; }
    else if (has(n, "Reed") || has(n, "Bass")  == false ? has(n, "Reed") : has(n, "Basson") || has(n, "Bassoon")) { t.tilt = .8f; t.form[0] = has(n, "Bas") ? 500.f : 1100.f; t.form[1] = 2900; t.formLevel = .85f; t.attack = .03f; }
    else if (has(n, "Strings") || has(n, "Violin") || has(n, "Cello") || has(n, "ContraBs") || has(n, "ContraWv")) { t.tilt = 1; t.form[0] = has(n, "Vio") ? 1000.f : 450.f; t.form[1] = 2600; t.formLevel = .4f; t.attack = .08f; t.noise = .05f; if (has(n, "Strings")) t.chorus = 1.6f; }
    else if (has(n, "Pizz") || has(n, "Pizz")) { t.tilt = 1.5f; t.decay = 14; t.attack = .001f; t.noise = .4f; t.pick = .3f; }
    else if (has(n, "Pipe")) { t.tilt = .9f; t.attack = .05f; t.blow = .02f; t.comb = .25f; }
    else if (has(n, "Organ")) { t.tilt = .35f; t.max = 8; t.comb = v > 0 ? .33f : .28f; t.attack = .003f; t.pick = .1f; }
    else if (has(n, "Clavi") || has(n, "Harpsi")) { t.tilt = has(n, "Harpsi") ? .45f : .75f; t.comb = .11f + .06f * v; t.decay = 1.4f; t.attack = 0; t.pick = .3f; }
    else if (has(n, "Cele") || has(n, "Vib") || has(n, "Glock")) { t.tilt = 2.4f; t.decay = has(n, "Vib") ? .8f : 1.6f; t.attack = .001f; t.max = 6; t.noise = .2f; t.comb = .42f; }
    else if (has(n, "Marimba") || has(n, "Xylo")) { t.tilt = 2; t.decay = has(n, "Xy") ? 12.f : 8.f; t.attack = .001f; t.max = 10; t.odd = has(n, "Xy"); t.noise = .4f; }
    else if (has(n, "Tubular") || has(n, "Bell") || has(n, "StlDrm") || has(n, "SteelDrm") || has(n, "Digi Atk")) { t.tilt = 1; t.stretch = has(n, "Steel") || has(n, "Stl") ? .008f : .05f; t.decay = has(n, "Digi") ? 6.f : .9f; t.attack = 0; t.max = 12; t.pick = .15f; }
    else if (has(n, "Shamisen") || has(n, "Koto") || has(n, "Harp") || has(n, "Sitar") || has(n, "Berimbau")) { t.tilt = has(n, "Sit") ? .55f : 1.05f; t.decay = has(n, "Sham") ? 5.f : 1.7f; t.attack = 0; t.comb = .17f; t.pick = .35f; if (has(n, "Harp")) t.tilt = 1.8f; }
    else if (has(n, "Eg Dist")) { t.tilt = .7f; t.drive = 1; t.attack = .003f; t.comb = .2f; }
    else if (has(n, "Eg ") || has(n, "Gtr") || has(n, "12Str") || has(n, "QtrSteel") || has(n, "Gut")) { t.tilt = has(n, "Nylon") || has(n, "Gut") ? 1.6f : has(n, "Harm") ? 2.2f : 1.1f; t.decay = has(n, "Mute") ? 9.f : 1.5f; t.attack = 0; t.comb = has(n, "Humbk") ? .22f : .13f; t.pick = .3f; if (has(n, "12")) t.chorus = 1; if (has(n, "Comp")) t.drive = .3f; }
    else if (has(n, "AnlgBass")) { t.tilt = 1.1f; t.decay = 3; t.attack = 0; }
    else if (has(n, "Bass") || has(n, "Thump") || has(n, "Popping") || has(n, "Fretless")) { t.tilt = has(n, "Wood") ? 1.9f : has(n, "Fret") ? 1.6f : has(n, "Slap") || has(n, "Thu") || has(n, "Thm") ? .85f : has(n, "Pop") ? .6f : 1.35f; t.decay = has(n, "Wood") ? 3.f : 1.1f; t.attack = has(n, "Fret") ? .012f : .001f; t.comb = .14f + .03f * v; t.pick = has(n, "Slap") || has(n, "Pop") ? .6f : .15f; t.noise = has(n, "Wood") ? .4f : .1f; }
    else if (has(n, "Anlg Saw")) { t.tilt = 1; t.attack = 0; if (v > 0) t.chorus = .6f; }
    else if (has(n, "Anlg Brs") || has(n, "FrtsSyn")) { t.tilt = 1; t.attack = .03f; t.chorus = .8f + .3f * v; }
    else if (has(n, "Pulse 10")) { t.tilt = 1; t.comb = .1f; t.attack = 0; } else if (has(n, "Pulse 25")) { t.tilt = 1; t.comb = .25f; t.attack = 0; } else if (has(n, "Pulse 50")) { t.tilt = 1; t.comb = .5f; t.attack = 0; }
    else if (n == "Tri") { t.tilt = 2; t.comb = .5f; t.attack = 0; } else if (n == "Narrow") { t.tilt = .2f; t.comb = .04f; t.attack = 0; }
    else if (has(n, "Digital")) { t.tilt = .5f; t.comb = .19f + .13f * v; t.max = 24; t.attack = 0; t.form[0] = 900 + 1400 * v; t.formLevel = .6f; }
    else if (has(n, "Pad")) { t.tilt = 1.6f; t.attack = .1f; t.chorus = 1.5f; t.form[0] = 700; t.formLevel = .3f; t.max = 24; }
    else if (has(n, "Chorus") || has(n, "Itopia") || has(n, "Choir") || has(n, "Haaa") || has(n, "Oh Attack") || has(n, "Vocal")) { const bool oo = has(n, "Ooh") || has(n, "Oh"); t.tilt = .9f; t.form[0] = oo ? 420.f : 760.f; t.form[1] = oo ? 820.f : 1180.f; t.form[2] = 2800; t.formLevel = 1; t.attack = has(n, "Vocal") || has(n, "Att") ? .015f : .09f; t.chorus = 1.4f; t.blow = has(n, "Itopia") || has(n, "Haaa") ? .15f : .04f; }
    else if (has(n, "Tube")) { t.tilt = 1.6f; t.odd = true; t.decay = 4; t.attack = .002f; t.noise = .5f; }
    else if (has(n, "Trans")) { t.tilt = .8f; t.decay = 9; t.noise = 1; t.blow = .1f; t.attack = .004f; }
    if (still) { t.decay = 0; t.attack = 0; t.noise = t.pick = 0; }
    return T();
}
} // namespace make

// Shared by every copy of the plugin in the host. Waves are made in the background; ensure() waits for one.
class Library {
public:
    static std::shared_ptr<Library> get() { static std::mutex m; static std::weak_ptr<Library> w; const std::lock_guard<std::mutex> l(m); auto p = w.lock(); if (!p) { p = std::make_shared<Library>(); w = p; } return p; }
    ~Library() { stop = true; if (t.joinable()) t.join(); }
    const Wave* at(int no) const { return no >= 1 && no <= kPresetWaves ? ready[(size_t) no - 1].load(std::memory_order_acquire) : nullptr; }
    const Wave* ensure(int no) {
        if (no < 1 || no > kPresetWaves) return nullptr; const size_t i = (size_t) no - 1; if (auto* w = ready[i].load(std::memory_order_acquire)) return w;
        const std::lock_guard<std::mutex> l(lock[i % 8]); if (auto* w = ready[i].load()) return w; own[i] = make::preset(no); ready[i].store(own[i].get(), std::memory_order_release); return own[i].get();
    }
    void buildAll() { if (!begun.exchange(true)) t = std::thread([this] { for (int i = 1; i <= kPresetWaves && !stop; ++i) ensure(i); }); }
private:
    std::array<WavePtr, kPresetWaves> own; std::array<std::atomic<const Wave*>, kPresetWaves> ready {}; std::mutex lock[8]; std::atomic<bool> begun { false }, stop { false }; std::thread t;
};

constexpr int kUserWaves = 64, kCardWaves = 64;
struct Bank { std::array<WavePtr, kUserWaves> yours; std::array<WavePtr, kCardWaves> card; std::string cardName; };
} // namespace kg
