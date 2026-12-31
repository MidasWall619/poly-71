// Plays the programs without a host.   render <folder>: one phrase for each program;   render <folder> demo: the demo pieces.
#include "../src/dsp/Engine.h"
#include "../src/dsp/Presets.h"
#include <cstdio>
using namespace wave;
struct Event { double at; int note; double length; float velocity = .85f; };
static const Program& named(const std::string& n) { for (auto& p : presets()) if (p.name == n) return p; std::printf("no program %s\n", n.c_str()); return presets()[0]; }
static void play(std::vector<float>& l, std::vector<float>& r, const Program& p, const std::vector<Event>& e, double seconds, float gain = 1, float pan = 0, double bend0 = -1, double wheel0 = -1) {
    Engine en; en.prepare(48000); en.prog = p; const size_t n = (size_t) (seconds * 48000); l.resize(std::max(l.size(), n)); r.resize(l.size()); float a[64], b[64];
    for (size_t i = 0; i + 64 <= n; i += 64) { const double t0 = (double) i / 48000, t1 = t0 + 64 / 48000.0; for (auto& x : e) if (x.at + x.length >= t0 && x.at + x.length < t1) en.noteOff(x.note); for (auto& x : e) if (x.at >= t0 && x.at < t1) en.noteOn(x.note, x.velocity);
        if (bend0 >= 0) en.setBend((float) (t0 > bend0 ? std::min(0.0, -1 + (t0 - bend0) * 6) : 0)); if (wheel0 >= 0) en.setWheel((float) std::clamp((t0 - wheel0) * .4, 0.0, .35));
        en.process(a, b, 64); for (size_t k = 0; k < 64; ++k) { l[i + k] += a[k] * gain * (1 - pan); r[i + k] += b[k] * gain * (1 + pan); } }
}
static void save(const std::string& path, const std::vector<float>& l, const std::vector<float>& r, bool normal = false) {
    float pk = 1e-6f; for (size_t i = 0; i < l.size(); ++i) pk = std::max({ pk, std::abs(l[i]), std::abs(r[i]) }); double e = 0; for (float x : l) e += x * x; std::printf("%-44s peak %.2f  rms %.1f dB\n", path.substr(path.rfind('/') + 1).c_str(), pk, 10 * std::log10(e / (double) l.size() + 1e-12)); const float g = normal ? .89f / pk : 1;
    FILE* f = fopen(path.c_str(), "wb"); const uint32_t n = (uint32_t) l.size() * 4; auto u = [&](uint32_t v, int b) { for (int i = 0; i < b; ++i) fputc((int) (v >> 8 * i & 255), f); }; fputs("RIFF", f); u(36 + n, 4); fputs("WAVEfmt ", f); u(16, 4); u(1, 2); u(2, 2); u(48000, 4); u(192000, 4); u(4, 2); u(16, 2); fputs("data", f); u(n, 4);
    for (size_t i = 0; i < l.size(); ++i) for (float x : { l[i], r[i] }) u((uint32_t) (int16_t) std::lround(std::clamp(x * g, -1.f, 1.f) * 32767), 2); fclose(f);
}
int main(int argc, char** argv) {
    if (argc < 2) return 1; const std::string dir = std::string(argv[1]) + "/"; std::vector<float> l, r;
    if (argc < 3) {
        int i = 0; for (auto& p : presets()) { l.clear(); r.clear(); play(l, r, p, { { 0, 48, 1.8 }, { 0, 60, 1.8 }, { 0, 64, 1.8 }, { 0, 67, 1.8 }, { 2.4, 72, .3 }, { 2.8, 67, .3 }, { 3.2, 36, 1.2 } }, 6); char n[8]; snprintf(n, 8, "%02d ", i++); std::string s = p.name; std::replace(s.begin(), s.end(), '/', '-'); save(dir + n + s + ".wav", l, r); }
        return 0;
    }
    auto start = [&] { l.clear(); r.clear(); };
    {   start(); std::vector<Event> pad; const int ch[4][4] = { { 45, 57, 64, 71 }, { 41, 57, 60, 67 }, { 48, 55, 62, 64 }, { 43, 55, 59, 69 } }; for (int b = 0; b < 4; ++b) for (int n : ch[b]) pad.push_back({ b * 4.0, n, 3.8 }); play(l, r, named("Blue Glass Sweep"), pad, 21); save(dir + "1-blue-glass-sweep.wav", l, r, true); }
    {   start(); std::vector<Event> seq, bells, bass; const double s = 60 / 118.0 / 4; const int root[4] = { 45, 41, 48, 43 }, pat[16] = { 0, 12, 0, 7, 12, 0, 15, 12, 0, 12, 0, 19, 12, 7, 15, 10 };
        for (int b = 0; b < 8; ++b) { const int c = root[b % 4]; for (int i = 0; i < 16; ++i) { int n = pat[i]; if (c != 45 && n == 15) n = 16; seq.push_back({ (b * 16 + i) * s, c + n, s * .7, i % 4 ? .6f : .95f }); } if (b >= 2) for (int i : { 0, 3, 6, 10, 14 }) bass.push_back({ (b * 16 + i) * s, c, s * 1.6 }); if (b >= 4) { bells.push_back({ (b * 16 + 2) * s, c + 31, .4, .8f }); bells.push_back({ (b * 16 + 7) * s, c + 36, .4, .6f }); bells.push_back({ (b * 16 + 12) * s, c + 24, .4, .7f }); } }
        const double len = 128 * s + 3; play(l, r, named("Night Drive Seq"), seq, len, .8f); play(l, r, named("Steel Bass"), bass, len, .7f); play(l, r, named("Glass Bells"), bells, len, .5f, .2f); save(dir + "2-night-drive-sequence.wav", l, r, true); }
    {   start(); std::vector<Event> c; const int ch[4][5] = { { 38, 57, 62, 65, 69 }, { 34, 58, 62, 65, 70 }, { 41, 57, 60, 65, 72 }, { 36, 55, 60, 64, 67 } }; for (int b = 0; b < 4; ++b) for (int n : ch[b]) c.push_back({ b * 3.0, n, 2.8 }); play(l, r, named("Harbour Choir"), c, 15); save(dir + "3-harbour-choir.wav", l, r, true); }
    {   start(); play(l, r, named("Rising Stairs"), { { 0, 40, 7 }, { 0, 52, 7 }, { .02, 59, 7 } }, 10); save(dir + "4-stepping-through-the-table.wav", l, r, true); }
    {   start(); std::vector<Event> c; double t = 0; for (int n : { 52, 55, 59, 64, 62, 59, 57, 55, 52, 50, 52, 55, 59, 62, 66, 67 }) { c.push_back({ t, n, .5, .7f }); c.push_back({ t, n + 12 * (n < 58), .5, .5f }); t += .27; } for (int n : { 40, 52, 59, 64, 67 }) c.push_back({ t, n, 2.5 }); play(l, r, named("Tine Piano"), c, t + 5); save(dir + "5-tine-piano.wav", l, r, true); }
    {   start(); play(l, r, named("Sync Tear"), { { 0, 52, .5 }, { .55, 55, .5 }, { 1.1, 57, 1.0 }, { 2.2, 64, 2.2 }, { 4.5, 62, .5 }, { 5.05, 59, .5 }, { 5.6, 52, 2.4 } }, 9.5, 1, 0, 2.2, 6.2); save(dir + "6-sync-tear-lead.wav", l, r, true); }
    {   start(); std::vector<Event> c; for (int b = 0; b < 2; ++b) { double t = b * 4.0; for (int n : { 52, 57, 60, 64 }) c.push_back({ t, n, .35 }); for (int n : { 52, 57, 60, 65 }) c.push_back({ t + .5, n, .35 }); for (int n : { 55, 60, 64, 67 }) c.push_back({ t + 1, n, 2.4 }); } play(l, r, named("Brass Section"), c, 9); save(dir + "7-brass-section.wav", l, r, true); }
}
