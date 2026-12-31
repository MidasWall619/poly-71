// Offline WAV renders, without JUCE.   render <folder>
#include "dsp/Rokton.h"
#include "dsp/Rhythms.h"
#include <cstdio>
#include <string>
#include <vector>
constexpr int kRate = 44100;
struct Take { std::vector<float> s;
    void save(const std::string& path) const {
        FILE* f = std::fopen(path.c_str(), "wb"); if (!f) return;
        auto u32 = [&](unsigned v) { std::fwrite(&v, 4, 1, f); }; auto u16 = [&](unsigned v) { std::fwrite(&v, 2, 1, f); };
        const unsigned bytes = (unsigned)s.size() * 2; double pk = 0; for (float x : s) pk = std::max(pk, (double)std::abs(x));
        std::fwrite("RIFF", 1, 4, f); u32(36 + bytes); std::fwrite("WAVEfmt ", 1, 8, f); u32(16); u16(1); u16(2); u32(kRate); u32(kRate * 4); u16(4); u16(16); std::fwrite("data", 1, 4, f); u32(bytes);
        for (float x : s) { short v = (short)(std::clamp((double)x, -1.0, 1.0) * 32767); std::fwrite(&v, 2, 1, f); }
        std::fclose(f); std::printf("%-44s peak %.2f\n", path.c_str(), pk);
    } };
static void run(rk::Engine& e, Take& t, double secs) { for (int i = 0; i < int(secs * kRate); ++i) { float l, r, p; e.process(l, r, p, nullptr); t.s.push_back(l); t.s.push_back(r); } }
static void rhythm(rk::Engine& e, Take& t, int idx, double bpm, int loops, const char* on, double level = .75) {
    auto& r = rk::rhythms()[(size_t)idx];
    for (int n = 0; n < loops * r.length(); ++n) {
        for (int v = 0; v < 7; ++v) { const char c = r.at(v, n % r.length()); if (c != '.' && on[v] == '1') e.hit(v, rk::Engine::rhythmVolts(level), c == 'o'); }
        run(e, t, 60 / bpm / r.stepsPerBeat);
    }
}
int main(int argc, char** argv) {
    const std::string out = argc > 1 ? argv[1] : ".";
    { rk::Engine e; e.c.synthOn = false; e.prepare(kRate); Take t; for (int v = 0; v < 7; ++v) for (int k = 0; k < 2; ++k) { e.hit(v, 6, k); run(e, t, .8); } t.save(out + "/preset_voices.wav"); }
    { rk::Engine e; e.c.synthOn = false; e.prepare(kRate); Take t; rhythm(e, t, 0, 112, 2, "1000111"); run(e, t, 1); t.save(out + "/rock1_presets.wav"); }
    { rk::Engine e; e.c.synthOn = false; e.prepare(kRate); Take t; rhythm(e, t, 13, 118, 2, "1111111"); run(e, t, 1); t.save(out + "/disco_all_presets.wav"); }
    { rk::Engine e; e.c.synthOn = false; e.prepare(kRate); Take t; rhythm(e, t, 11, 126, 2, "1111111"); run(e, t, 1); t.save(out + "/lezginka_presets.wav"); }
    { rk::Engine e; e.c.drum = {{{.5, .11, .20, .60, .62, .55, .5}, {.5, .10, .42, .82, .10, .6, .3}, {.5, .06, .46, .80, .10, .65, .3}, {.5, .035, .5, .78, .10, .7, .3}, {.5, .018, .20, .70, .03, .7, .5}}};
      e.prepare(kRate); Take t; rhythm(e, t, 2, 104, 2, "1111111"); run(e, t, 2); t.save(out + "/rock3_synth_sweeps.wav"); }
    { rk::Engine e; e.c.drum[1] = {.5, .5, .7, .02, .05, .5, .2}; e.prepare(kRate); Take t; e.hit(1, 6); run(e, t, 2); e.c.drum[1].range = .98; e.c.drum[1].tone = .2; e.update(); e.hit(1, 6); run(e, t, 2); t.save(out + "/range_down_then_up.wav"); }
}
