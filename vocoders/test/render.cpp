// Offline renders without a host: render <out-dir> [voice.wav, 16-bit mono 48 kHz]
#include <chrono>
#include <cstdio>
#include <cstring>
#include <functional>
#include <string>
#if defined(__SSE2__)
#include <immintrin.h>
#endif
#include "dsp/Engines.h"
using namespace voc;
static const int SR = 48000;
static void wav(const std::string& f, const std::vector<float>& l, const std::vector<float>& r) {
    double p = 0, e = 0; for (size_t i = 0; i < l.size(); ++i) { p = std::max({p, (double)std::fabs(l[i]), (double)std::fabs(r[i])}); e += l[i] * l[i]; }
    std::FILE* o = std::fopen(f.c_str(), "wb"); if (!o) return; const uint32_t n = (uint32_t)l.size() * 4, a = 36 + n, s = 16, sr = SR, br = SR * 4; const uint16_t h[4] = {1, 2, 4, 16};
    std::fwrite("RIFF", 1, 4, o); std::fwrite(&a, 4, 1, o); std::fwrite("WAVEfmt ", 1, 8, o); std::fwrite(&s, 4, 1, o); std::fwrite(h, 2, 2, o); std::fwrite(&sr, 4, 1, o); std::fwrite(&br, 4, 1, o); std::fwrite(h + 2, 2, 2, o); std::fwrite("data", 1, 4, o); std::fwrite(&n, 4, 1, o);
    for (size_t i = 0; i < l.size(); ++i) for (float v : {l[i], r[i]}) { const int16_t q = (int16_t)clampd(v * 32767.0, -32768, 32767); std::fwrite(&q, 2, 1, o); }
    std::fclose(o); std::printf("%-44s peak %.3f rms %.3f\n", f.c_str(), p, std::sqrt(e / (double)l.size()));
}
int main(int c, char** v) {
#if defined(__SSE2__)
    _mm_setcsr(_mm_getcsr() | 0x8040);
#endif
    const std::string dir = c > 1 ? v[1] : "."; std::vector<float> voice;
    if (c > 2) if (std::FILE* f = std::fopen(v[2], "rb")) { std::fseek(f, 44, SEEK_SET); int16_t s; while (std::fread(&s, 2, 1, f) == 1) voice.push_back(s / 32768.f); std::fclose(f); }
    const std::vector<std::vector<int>> ch = {{45, 52, 60, 64, 69}, {41, 48, 60, 65, 69}, {36, 48, 60, 64, 67}, {43, 50, 59, 62, 67}};
    auto synth = [&](const char* name, std::function<void(SynthParams&)> set) {
        SynthEngine e; e.prepare(SR); set(e.p); const int bar = SR * 2, N = bar * 5; std::vector<float> l((size_t)N), r((size_t)N), in((size_t)N, 0.f);
        for (size_t i = 0; i < in.size() && !voice.empty(); ++i) in[i] = voice[i % voice.size()];
        auto t0 = std::chrono::steady_clock::now();
        for (int i = 0; i < N; i += 64) { const int b = i / bar, o = i % bar; if (b < 4) { if (o < 64) for (int n : ch[(size_t)b]) e.noteOn(n); if (o >= bar - 6000 && o < bar - 6000 + 64) for (int n : ch[(size_t)b]) e.noteOff(n); } const float* x[4] = {in.data() + i, in.data() + i, nullptr, nullptr}; e.process(x, l.data() + i, r.data() + i, 64); }
        std::printf("[%4.1f%% cpu] ", 100 * std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count() / (N / (double)SR)); wav(dir + "/" + name + ".wav", l, r);
    };
    auto off = [](SynthParams& p) { p.vocLower = p.vocUpper = false; p.balDirect = 0; p.release = .6; };
    synth("strings", [&](SynthParams& p) { off(p); p.strLower = p.strUpper = true; p.strAttack = .15; });
    synth("human_voice", [&](SynthParams& p) { off(p); p.hvMale8L = p.hvMale8U = p.hvFemale4U = true; p.hvAttack = .5; });
    synth("organ", [&](SynthParams& p) { off(p); p.organLower = p.organUpper = true; double d[6] = {.8, 1, .5, .6, 0, .3}; std::copy(d, d + 6, p.organ.draw); p.organ.perc = 2; p.organ.bright = .15; p.release = 0; });
    if (!voice.empty()) {
        synth("vocoder", [&](SynthParams& p) { p.release = .4; });
        synth("vocoder_on_organ", [&](SynthParams& p) { p.car[kOsc] = 0; p.car[kOrgan] = 1; double d[6] = {1, 1, .6, 1, .6, 1}; std::copy(d, d + 6, p.organ.draw); p.organ.bright = 1; });
        RackEngine k; k.prepare(SR); k.p.mod[0] = k.p.mod[1] = .5; k.p.car[kRTone] = .6; k.p.car[2] = k.p.car[3] = 0; k.p.toneChord = 4; k.p.toneRoot = 45; 
        const size_t N = SR * 8; std::vector<float> l(N), r(N), in(N); for (size_t i = 0; i < N; ++i) in[i] = voice[i % voice.size()];
        for (size_t i = 0; i + 64 <= N; i += 64) { const float* x[4] = {in.data() + i, in.data() + i, nullptr, nullptr}; k.process(x, l.data() + i, r.data() + i, 64); } wav(dir + "/rack_robot.wav", l, r);
    }
}
