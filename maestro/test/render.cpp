// render <out folder>: one wav per demo.   render raw <group> <reg> <note> <seconds> <key=value>... : one wav on stdout, for measurements
#include "dsp/Maestro.h"
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <functional>
#include <string>
using namespace ms;
static constexpr int kFs = 48000;
static void wav(FILE* f, const std::vector<float>& x) {
    auto u32 = [&](uint32_t v) { fwrite(&v, 4, 1, f); }; auto u16 = [&](uint16_t v) { fwrite(&v, 2, 1, f); };
    fwrite("RIFF", 1, 4, f); u32(36 + (uint32_t)x.size() * 2); fwrite("WAVEfmt ", 1, 8, f); u32(16); u16(1); u16(1); u32(kFs); u32(kFs * 2); u16(2); u16(16); fwrite("data", 1, 4, f); u32((uint32_t)x.size() * 2);
    for (float v : x) { const int16_t s = (int16_t)std::lround(std::clamp(v, -1.f, 1.f) * 32767); fwrite(&s, 2, 1, f); }
}
struct Ev { double t; int note; bool on; };
static std::vector<float> play(Engine& e, std::vector<Ev> ev, double seconds, std::function<void(Engine&, double)> move = {}) {
    std::sort(ev.begin(), ev.end(), [](const Ev& a, const Ev& b) { return a.t < b.t; });
    std::vector<float> x; size_t k = 0;
    for (int i = 0; i < seconds * kFs; ++i) {
        const double t = i / (double)kFs;
        while (k < ev.size() && ev[k].t <= t) { ev[k].on ? e.noteOn(ev[k].note) : e.noteOff(ev[k].note); ++k; }
        if (move && i % 64 == 0) { move(e, t); e.update(); }
        x.push_back((float)e.process());
    }
    return x;
}
static std::vector<Ev> chord(double t, double len, std::vector<int> n, double strum = .012) { std::vector<Ev> v; for (size_t i = 0; i < n.size(); ++i) { v.push_back({t + strum * (double)i, n[i], true}); v.push_back({t + len, n[i], false}); } return v; }
static std::vector<Ev> operator+(std::vector<Ev> a, const std::vector<Ev>& b) { a.insert(a.end(), b.begin(), b.end()); return a; }
int main(int argc, char** argv) {
    if (argc > 5 && std::string(argv[1]) == "raw") {
        Engine e; e.c.group = atoi(argv[2]); e.c.reg = atoi(argv[3]); double off = 1e9; std::vector<int> notes;
        for (char* p = strtok(argv[4], ","); p; p = strtok(nullptr, ",")) notes.push_back(atoi(p));
        for (int i = 6; i < argc; ++i) { const std::string a = argv[i]; const auto q = a.find('='); const std::string k = a.substr(0, q); const double v = atof(a.c_str() + q + 1); auto& c = e.c;
            if (k == "cut") c.cutoff = v; if (k == "res") c.resonance = v; if (k == "dec") c.decay = v; if (k == "cho") { c.chorus = v; c.chorusOn = true; } if (k == "vol") c.volume = v; if (k == "vr") c.vibRate = v; if (k == "vd") c.vibDepth = v; if (k == "stick") c.stick = v; if (k == "bend") c.bend = v; if (k == "off") off = v; }
        e.prepare(kFs); std::vector<Ev> ev; for (int n : notes) ev = ev + chord(.05, off, {n}); wav(stdout, play(e, ev, atof(argv[5]))); return 0;
    }
    const std::string dir = argc > 1 ? argv[1] : ".";
    auto save = [&](const char* name, const std::vector<float>& x) { float pk = 0; for (float v : x) pk = std::max(pk, std::abs(v)); FILE* f = fopen((dir + "/" + name + ".wav").c_str(), "wb"); wav(f, x); fclose(f); printf("%-28s peak %.2f\n", name, pk); };
    const std::vector<std::vector<int>> prog = {{45, 57, 60, 64}, {41, 57, 60, 65}, {48, 55, 60, 64}, {43, 55, 59, 62}};
    auto changes = [&](double len) { std::vector<Ev> v; for (size_t i = 0; i < 4; ++i) v = v + chord(.05 + len * (double)i, len * .96, prog[i]); return v; };
    auto start = [](int g, int r) { auto e = std::make_unique<Engine>(); e->c.group = g; e->c.reg = r; return e; };
    { auto e = start(Strings, 2); e->c.chorus = .35; e->c.chorusOn = true; e->c.decay = .5; e->prepare(kFs); save("strings_with_chorus", play(*e, changes(2.2), 10.5)); }
    { auto e = start(Brass, 1); e->c.resonance = .55; e->c.chorus = .2; e->c.chorusOn = true; e->prepare(kFs); save("brass_filter_sweep", play(*e, changes(2.2), 10, [](Engine& q, double t) { q.c.cutoff = .62 + .30 * std::sin(2 * pi * t / 8.8 - 1.2); })); }
    { auto e = start(Keys, 0); e->c.cutoff = 1; e->c.decay = .15; e->prepare(kFs); std::vector<Ev> v; const int riff[] = {45, 0, 57, 45, 0, 48, 50, 0, 45, 0, 57, 55, 0, 52, 50, 48}; for (int b = 0; b < 4; ++b) for (int i = 0; i < 16; ++i) if (riff[i]) v = v + chord(.05 + (b * 16 + i) * .13, .10, {riff[i] + 12}); save("clavinet_riff", play(*e, v, 9)); }
    { auto e = start(Wood, 1); e->c.chorus = .25; e->c.chorusOn = true; e->c.vibRate = .13; e->prepare(kFs); std::vector<Ev> v; const int mel[] = {64, 69, 71, 72, 71, 67, 64, 62, 64}; const double len[] = {.6, .6, .3, .9, .3, .6, .9, .6, 2}; double t = .05; for (int i = 0; i < 9; ++i) { v = v + chord(t, len[i] * .97, {mel[i]}); t += len[i]; } save("clarinet_joystick", play(*e, v, 7.6, [](Engine& q, double x) { q.c.stick = x > 5.3 ? std::min(1.0, x - 5.3) * .35 : 0; q.c.bend = x < 1.2 && x > .65 ? -(1.2 - x) : 0; })); }
    { auto e = start(Keys, 2); e->c.start = true; e->c.backAndForth = true; e->c.speed = .93; e->c.decay = .45; e->c.chorus = .3; e->c.chorusOn = true; e->prepare(kFs); e->update(); std::vector<Ev> v; for (size_t i = 0; i < 4; ++i) v = v + chord(.05 + 2.2 * (double)i, .3, prog[i], .03); save("piano_arpeggio_memory", play(*e, v, 10)); }
    { auto e = start(Strings, 0); e->c.cutoff = .55; e->c.resonance = .8; e->prepare(kFs); std::vector<Ev> v; const int b[] = {45, 45, 57, 45, 48, 45, 43, 55}; for (int i = 0; i < 32; ++i) v = v + chord(.05 + i * .24, .2, {b[i % 8]}); save("string_bass_line", play(*e, v, 8.2, [](Engine& q, double t) { q.c.cutoff = .45 + .035 * t; })); }
    // The mods.
    auto with = [](std::unique_ptr<Engine>& e, Mod m, double a) { e->c.mod[(size_t)m] = true; e->c.amount[(size_t)m] = a; };
    { auto e = start(Strings, 0); e->c.resonance = .3; with(e, Scream, .75); with(e, Drive, .35); e->prepare(kFs); std::vector<Ev> v; const int b[] = {45, 45, 57, 45, 48, 45, 43, 55}; for (int i = 0; i < 32; ++i) v = v + chord(.05 + i * .24, .2, {b[i % 8]}); save("mod_screaming_bass_overdrive", play(*e, v, 8.2, [](Engine& q, double t) { q.c.cutoff = .35 + .035 * t; })); }
    { auto e = start(Strings, 1); e->c.decay = .5; with(e, LooseClocks, .5); with(e, SubOctave, .5); with(e, ChorusBend, .35); e->c.chorus = .4; e->prepare(kFs); save("mod_loose_strings_sub_seasick_chorus", play(*e, changes(2.2), 10.5)); }
    { auto e = start(Keys, 0); e->c.decay = .15; e->c.resonance = .7; with(e, FilterAll, .6); with(e, Crush, .7); e->prepare(kFs); std::vector<Ev> v; const int riff[] = {45, 0, 57, 45, 0, 48, 50, 0, 45, 0, 57, 55, 0, 52, 50, 48}; for (int b = 0; b < 4; ++b) for (int i = 0; i < 16; ++i) if (riff[i]) v = v + chord(.05 + (b * 16 + i) * .13, .10, {riff[i] + 12}); save("mod_filtered_crushed_clavinet", play(*e, v, 9, [](Engine& q, double t) { q.c.cutoff = .45 + .3 * std::sin(2 * pi * t / 8); })); }
    { auto e = start(Brass, 1); e->c.cutoff = .7; with(e, Supply, .8); with(e, LooseClocks, .3); e->prepare(kFs); std::vector<Ev> v; for (size_t i = 0; i < 4; ++i) for (size_t k = 0; k < 4; ++k) { v.push_back({.05 + 2.2 * (double)i + .28 * (double)k, prog[i][k], true}); v.push_back({.05 + 2.2 * (double)i + 2, prog[i][k], false}); } save("mod_dying_supply_brass", play(*e, v, 9.5)); }
}
