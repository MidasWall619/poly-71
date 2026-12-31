// Renders the four demo recordings.   demos <folder>
#include "dsp/Presets.h"
#include <cstdio>
#include <functional>
#include <string>
#include <thread>
using namespace vcs;
using Buf = std::vector<float>; struct Stereo { Buf l, r; explicit Stereo(double s) : l((size_t) (s * 48000)), r(l.size()) {} };
static const Preset& find(const char* n) { for (auto& p : presets()) if (p.name == n) return p; std::abort(); }
struct Note { double at, length; int key; double touch; };
// Plays one patch into the mix; "move" may turn knobs, called every 10 ms with the time since the start.
static void play(Stereo& m, double from, double length, const char* name, std::vector<Note> notes, double gain, std::function<void(Engine&, double)> move = {}, const Buf* input = nullptr) {
    Engine e; e.patch = find(name).patch; if (move) move(e, 0); e.prepare(48000); const int step = 480; const size_t start = (size_t) (from * 48000); Buf l(480), r(480), z(480); const int total = (int) (length * 100); std::vector<char> on(notes.size(), 0);
    for (int i = 0; i < total; ++i) { const double t = i * .01; for (size_t n = 0; n < notes.size(); ++n) { if (on[n] == 1 && t >= notes[n].at + notes[n].length) { e.noteOff(notes[n].key); on[n] = 2; } } for (size_t n = 0; n < notes.size(); ++n) if (!on[n] && t >= notes[n].at) { e.noteOn(notes[n].key, notes[n].touch); on[n] = 1; } if (move) move(e, t);
        const float* in = z.data(); if (input && (size_t) (i + 1) * 480 <= input->size()) in = input->data() + i * 480; e.process(in, in, l.data(), r.data(), step); const double fade = std::min({ 1.0, (i + 1) / 4.0, (total - i) / 60.0 }); for (int k = 0; k < step; ++k) { const size_t p = start + (size_t) (i * step + k); if (p < m.l.size()) { m.l[p] += (float) (l[(size_t) k] * gain * fade); m.r[p] += (float) (r[(size_t) k] * gain * fade); } } }
}
static void save(const std::string& f, Stereo& m) { float pk = 0; for (size_t i = 0; i < m.l.size(); ++i) pk = std::max({ pk, std::abs(m.l[i]), std::abs(m.r[i]) }); const float g = .89f / pk; std::printf("%s peak %.2f\n", f.c_str(), pk); FILE* o = std::fopen((f + ".f32").c_str(), "wb"); for (size_t i = 0; i < m.l.size(); ++i) { const float s[2] { m.l[i] * g, m.r[i] * g }; std::fwrite(s, 4, 2, o); } std::fclose(o); }
int main(int, char** a) {
    const std::string dir = a[1]; std::vector<std::thread> jobs;
    jobs.emplace_back([&] { Stereo m(41); const double b = .5; std::vector<Note> bass, lead, bells; const int roots[4] { 45, 41, 48, 43 }; static const int pat[8] { 0, 0, 12, 0, 7, 0, 10, 12 }; for (int bar = 0; bar < 16; ++bar) for (int i = 0; i < 8; ++i) bass.push_back({ (bar * 8 + i) * b / 2, i % 4 ? .16 : .22, roots[bar / 2 % 4] + pat[i] - 12 * (i == 7 && bar % 4 == 3), i % 4 ? .6 : .95 });
        const int tune[] { 69, 72, 76, 74, 72, 69, 67, 64, 69, 72, 77, 76, 74, 71, 67, 69 }; for (int i = 0; i < 16; ++i) lead.push_back({ i * b * 2, i % 4 == 3 ? .9 : .7, tune[i], .8 }); for (int i = 0; i < 16; ++i) bells.push_back({ i * b * 4 + b * (i % 2 ? 1.5 : 0), .4, roots[i / 2 % 4] + 24 + (i % 2 ? 7 : 12), .7 });
        play(m, 0, 33, "Two-Saw Bass", bass, .6, [](Engine& e, double t) { static const double f = find("Two-Saw Bass").patch.k[FFreq]; e.patch.k[FFreq] = f + .9 * std::sin(t * .39); }); play(m, 8, 33, "Ring Bells", bells, .35); play(m, 16, 22, "Acid Rain Lead", lead, .42, [](Engine& e, double t) { e.wheel = t > 8 ? std::min(.8, (t - 8) * .12) : 0; }); play(m, 32, 8, "Glass Whistle", { { 0, 4, 69, .8 } }, .5); save(dir + "/1-keys", m); });
    jobs.emplace_back([&] { Stereo m(54); int i = 0; for (auto n : { "Rushing Hour", "Heart Under Water", "Signal from Elsewhere", "Pigeon Loft", "North Sea", "Broken Geiger" }) play(m, 9 * i++, 9, n, {}, 1); save(dir + "/2-by-itself", m); });
    jobs.emplace_back([&] { Stereo m(50); play(m, 0, 11, "Three Snakes", {}, 1, [](Engine& e, double t) { e.patch.k[O2Freq] = 4.6 + (t > 4 ? std::min(1.6, (t - 4) * .3) : 0); }); play(m, 11, 13, "Feedback Garden", {}, 1, [](Engine& e, double t) { e.patch.k[FFreq] = 5.6 + .8 * std::sin(t * .8); }); play(m, 24, 12, "Telephone in a Storm", {}, 1); play(m, 36, 14, "Stick Theremin", {}, 1, [](Engine& e, double t) { static const double to[] { .1, .45, .3, .62, .1, -.3, 0 }; const double s = std::min(5.99, t / 2); const int k = (int) s; const double f = std::min(1.0, (s - k) * 3); e.patch.k[StickX] = to[k] + (to[k + 1] - to[k]) * f * f * (3 - 2 * f); e.patch.k[StickY] = .15 + .35 * std::sin((s - k) * 3.14); }); save(dir + "/3-wild", m); });
    jobs.emplace_back([&] { Stereo m(25); Noise n { 3 }; Buf in(12 * 48000); for (size_t i = 0; i < in.size(); ++i) { const double t = (double) i / 48000, s = std::fmod(t, .5), h = std::fmod(t, .25), sn = std::fmod(t + .5, 1); in[i] = (float) (.6 * std::sin(6.2832 * (48 * s + 9 * (1 - std::exp(-s * 30)))) * std::exp(-s * 9) + .12 * n() * std::exp(-h * 60) + .3 * n() * std::exp(-sn * 16)); }   // a plain drum loop
        for (size_t i = 0; i < 4 * 48000; ++i) { m.l[i] = m.r[i] = .7f * in[i]; } play(m, 4, 10, "Guitar into Filter and Springs", {}, 1, [](Engine& e, double t) { e.patch.k[FFreq] = 6 + 1.4 * std::sin(t * .9); }, &in); play(m, 14, 11, "Robot Voice", {}, 1, [](Engine& e, double t) { e.patch.k[O1Freq] = 4.2 + t * .28; }, &in); save(dir + "/4-treating-a-drum-loop", m); });
    for (auto& j : jobs) j.join();
}
