// Plays the sounds without a host. render <folder>: one file per sound; render <folder> demo: the demo pieces.
#include "../src/dsp/Engine.h"
#include "../src/dsp/Presets.h"
#include <chrono>
#include <cstdio>
#include <cstring>
using namespace ex20;
static void wav(const std::string& path, const std::vector<float>& l, const std::vector<float>& r, int rate) {
    FILE* f = fopen(path.c_str(), "wb"); if (!f) return; const u32 n = (u32) l.size() * 4; auto w32 = [&](u32 v) { fwrite(&v, 4, 1, f); }; auto w16 = [&](u16 v) { fwrite(&v, 2, 1, f); };
    fwrite("RIFF", 4, 1, f); w32(36 + n); fwrite("WAVEfmt ", 8, 1, f); w32(16); w16(1); w16(2); w32((u32) rate); w32((u32) rate * 4); w16(4); w16(16); fwrite("data", 4, 1, f); w32(n);
    for (size_t i = 0; i < l.size(); ++i) { w16((u16) (int16_t) std::clamp(l[i] * 32767.f, -32768.f, 32767.f)); w16((u16) (int16_t) std::clamp(r[i] * 32767.f, -32768.f, 32767.f)); } fclose(f);
}
struct Player {
    Engine e; std::vector<float> l, r; int rate = 48000;
    Player() { e.prepare(rate); }
    void sound(const char* n) { for (auto& p : presets()) if (p.name == n) e.setSound(std::make_shared<Sound>(compile(p))); }
    void run(double s) { const size_t a = l.size(), n = (size_t) (s * rate); l.resize(a + n); r.resize(a + n); e.process(l.data() + a, r.data() + a, (int) n); }
    void chord(std::initializer_list<int> k, int v, double s, double gap = 0) { for (int n : k) e.noteOn(n, v); run(s); for (int n : k) e.noteOff(n); if (gap > 0) run(gap); }
    void save(const std::string& p, double peakTo = 0) { float m = 0; double q = 0; for (size_t i = 0; i < l.size(); ++i) { m = std::max({ m, std::abs(l[i]), std::abs(r[i]) }); q += l[i] * l[i] + r[i] * r[i]; }
        printf("%-44s peak %.3f rms %.4f\n", p.c_str(), m, std::sqrt(q / (2.0 * l.size()))); if (peakTo > 0 && m > 0) for (auto* x : { &l, &r }) for (auto& s : *x) s *= (float) peakTo / m; wav(p, l, r, rate); }
};
// Short pieces written for these recordings: one line per event, in beats.
struct Ev { double at, len; std::initializer_list<int> keys; int vel; };
static void part(Player& x, double bpm, std::initializer_list<Ev> evs, double tail) {
    struct T { double t; int n, v; }; std::vector<T> q; for (auto& e : evs) for (int k : e.keys) { q.push_back({ e.at, k, e.vel }); q.push_back({ e.at + e.len, k, 0 }); }
    std::stable_sort(q.begin(), q.end(), [](const T& a, const T& b) { return a.t < b.t || (a.t == b.t && a.v < b.v); }); double now = 0;
    for (auto& e : q) { if (e.t > now) x.run((e.t - now) * 60 / bpm); now = std::max(now, e.t); if (e.v) x.e.noteOn(e.n, e.v); else x.e.noteOff(e.n); } x.run(tail);
}
static void mix(Player& a, const Player& b, float g) { const size_t n = std::max(a.l.size(), b.l.size()); a.l.resize(n); a.r.resize(n); for (size_t i = 0; i < b.l.size(); ++i) { a.l[i] += g * b.l[i]; a.r[i] += g * b.r[i]; } }
static void demos(const std::string& d) {
    { Player x; x.sound("Ensemble Strings"); part(x, 72, { { 0, 3.9, { 45, 60, 64, 69 }, 105 }, { 4, 3.9, { 41, 60, 65, 69 }, 105 }, { 8, 3.9, { 48, 55, 64, 72 }, 110 }, { 12, 3.9, { 43, 59, 62, 74 }, 112 }, { 16, 2, { 45, 60, 64, 76 }, 114 }, { 18, 1.9, { 43, 59, 64, 74 }, 112 }, { 20, 5, { 41, 57, 60, 65, 72 }, 114 } }, 2.5); x.save(d + "/1-strings.wav", .85); }
    { Player x; x.sound("Rotor Organ"); auto lick = { Ev { 0, 1.5, { 60, 64, 67, 70 }, 110 }, Ev { 1.5, .4, { 60, 65, 69 }, 110 }, Ev { 2, 1.8, { 60, 64, 67, 70 }, 110 }, Ev { 4, 1.5, { 60, 63, 65, 69 }, 110 }, Ev { 5.5, .4, { 60, 64, 67 }, 110 }, Ev { 6, 1.8, { 58, 62, 65, 70 }, 110 } }; part(x, 104, lick, .0); x.e.perf.ensembleMode = 1; part(x, 104, lick, 0); part(x, 104, { { 0, 6, { 48, 60, 64, 67, 70, 76 }, 115 } }, 0); x.e.perf.ensembleMode = 0; part(x, 104, { { 0, 5, { 48, 60, 65, 69, 72, 77 }, 115 } }, 1); x.save(d + "/2-rotor-organ-slow-to-fast.wav", .85); }
    { Player x; x.sound("Glass Tines"); part(x, 84, { { 0, 3.5, { 43, 58, 62, 65 }, 88 }, { 1.5, .5, { 70 }, 95 }, { 2, 1, { 74 }, 108 }, { 3, .9, { 72 }, 90 }, { 4, 3.5, { 48, 58, 63, 67 }, 90 }, { 5.5, .5, { 75 }, 100 }, { 6, 1.8, { 74 }, 114 }, { 8, 3.5, { 41, 57, 60, 63 }, 86 }, { 9, .5, { 72 }, 92 }, { 9.5, .5, { 70 }, 90 }, { 10, 1.8, { 67 }, 112 }, { 12, 4.5, { 46, 57, 62, 65, 69 }, 104 }, { 14, 2.5, { 77 }, 118 } }, 2); x.save(d + "/3-glass-tines.wav", .85); }
    { Player x, b; x.sound("Brass Swell"); b.sound("Analog Bass"); part(x, 112, { { 0, 1.4, { 57, 60, 64 }, 112 }, { 1.5, .4, { 57, 60, 65 }, 100 }, { 2, 1.8, { 59, 62, 67 }, 118 }, { 4, 1.4, { 57, 60, 65 }, 112 }, { 5.5, .4, { 57, 60, 64 }, 100 }, { 6, 1.8, { 55, 59, 62 }, 116 }, { 8, 1.4, { 57, 60, 64 }, 114 }, { 9.5, .4, { 57, 60, 65 }, 104 }, { 10, 1.8, { 59, 64, 68 }, 118 }, { 12, 4, { 57, 60, 64, 69 }, 120 } }, 1);
      std::vector<Ev> v; const int root[8] = { 33, 33, 31, 31, 29, 29, 31, 31 }; (void) v; for (int i = 0; i < 32; ++i) { const int r = root[i / 2 % 8]; const int k = i % 4 == 3 ? r + 12 : r; b.e.noteOn(k, i % 4 ? 100 : 118); b.run(.18); b.e.noteOff(k); b.run(60 / 112. / 2 - .18); } b.run(1); mix(x, b, 1.1f); x.save(d + "/4-brass-and-bass.wav", .85); }
    { Player x; x.sound("Choir Aah"); part(x, 66, { { 0, 3.8, { 50, 57, 65, 69 }, 108 }, { 4, 3.8, { 48, 57, 64, 67 }, 108 }, { 8, 3.8, { 46, 58, 62, 65 }, 110 }, { 12, 5, { 45, 57, 61, 64, 69 }, 112 } }, 1); x.sound("Resonant Sweep"); part(x, 66, { { 0, 7, { 38, 50, 57, 62, 65 }, 112 } }, 1.5); x.save(d + "/5-choir-then-resonant-filter.wav", .85); }
    { Player x; x.sound("Fuzz Lead"); x.e.perf.wheelVibrato = .4f; part(x, 96, { { 0, 1, { 57 }, 110 }, { 1, .5, { 60 }, 105 }, { 1.5, .5, { 62 }, 108 }, { 2, 1.9, { 64 }, 118 }, { 4, .5, { 67 }, 112 }, { 4.5, .5, { 64 }, 106 }, { 5, .5, { 62 }, 106 }, { 5.5, 2.4, { 60 }, 118 }, { 8, .5, { 57 }, 108 }, { 8.5, .5, { 60 }, 108 }, { 9, 1, { 62 }, 112 }, { 10, 3.5, { 69 }, 122 } }, 1.5); x.save(d + "/6-fuzz-lead.wav", .85); }
}
int main(int argc, char** argv) {
    const std::string dir = argc > 1 ? argv[1] : ".";
    if (argc > 2 && !strcmp(argv[2], "demo")) { demos(dir); return 0; }
    for (auto& p : presets()) {
        Player x; x.sound(p.name.c_str()); const auto t = std::chrono::steady_clock::now();
        for (int n : { 36, 48, 60, 72, 84 }) x.chord({ n }, 100, .5, .1);
        x.chord({ 48, 55, 60, 64 }, 60, 1.2); x.chord({ 45, 52, 60, 64, 69 }, 115, 1.6, 1.2);
        const double took = std::chrono::duration<double>(std::chrono::steady_clock::now() - t).count(); printf("%4.1f%% ", 100 * took / (x.l.size() / 48000.0));
        std::string f = p.name; for (auto& c : f) if (c == ' ') c = '-'; x.save(dir + "/" + f + ".wav");
    }
}
