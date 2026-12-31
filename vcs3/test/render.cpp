// Renders presets to WAV without the plugin.   render [folder]   without a folder it only prints levels
#include "dsp/Presets.h"
#include <chrono>
#include <cstdio>
using namespace vcs;
static void wav(const std::string& f, const std::vector<float>& l, const std::vector<float>& r) { FILE* o = std::fopen(f.c_str(), "wb"); if (!o) return; const uint32_t n = (uint32_t) l.size() * 4, a = 36 + n, fmt = 16, rate = 48000, bytes = rate * 4; const uint16_t one = 1, two = 2, four = 4, bits = 16; std::fwrite("RIFF", 1, 4, o); std::fwrite(&a, 4, 1, o); std::fwrite("WAVEfmt ", 1, 8, o); std::fwrite(&fmt, 4, 1, o); std::fwrite(&one, 2, 1, o); std::fwrite(&two, 2, 1, o); std::fwrite(&rate, 4, 1, o); std::fwrite(&bytes, 4, 1, o); std::fwrite(&four, 2, 1, o); std::fwrite(&bits, 2, 1, o); std::fwrite("data", 1, 4, o); std::fwrite(&n, 4, 1, o); for (size_t i = 0; i < l.size(); ++i) for (float x : { l[i], r[i] }) { const int16_t s = (int16_t) (32767 * std::clamp(x, -1.f, 1.f)); std::fwrite(&s, 2, 1, o); } std::fclose(o); }
int main(int argc, char** argv) {
    static const int riff[] = { 48, 48, 60, 55, 51, 48, 58, 60 }; int k = 0;
    for (auto& p : presets()) {
        Engine e; e.patch = p.patch; e.prepare(48000); const int step = 14400, count = (argc > 1 ? 24 : 12); std::vector<float> l((size_t) (step * count)), r(l.size()); const auto t0 = std::chrono::steady_clock::now();
        for (int i = 0; i < count; ++i) { const int n = riff[i % 8] + (p.group == "Keys" ? 0 : 0); const bool keys = p.group == "Keys"; if (keys && i < count - 6) e.noteOn(n, i % 4 ? 0.6 : 0.95); e.process(nullptr, nullptr, &l[(size_t) (i * step)], &r[(size_t) (i * step)], step * 2 / 3); if (keys) e.noteOff(n); e.process(nullptr, nullptr, &l[(size_t) (i * step + step * 2 / 3)], &r[(size_t) (i * step + step * 2 / 3)], step - step * 2 / 3); }
        const double cpu = 100 * std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count() / ((double) l.size() / 48000); double pk = 0, s = 0; for (size_t i = 0; i < l.size(); ++i) { pk = std::max({ pk, (double) std::abs(l[i]), (double) std::abs(r[i]) }); s += l[i] * l[i] + r[i] * r[i]; }
        std::printf("%2d %-14s %-32s peak %.2f  rms %5.1f dB  cpu %4.1f%%  in2 %.2f o1 %.2f o2 %.2f\n", k, p.group.c_str(), p.name.c_str(), pk, 10 * std::log10(s / (double) l.size() / 2 + 1e-12), cpu, p.patch.k[In2], p.patch.k[O1Freq], p.patch.k[O2Freq]);
        if (argc > 1) { char f[300]; std::snprintf(f, sizeof f, "%s/%02d.wav", argv[1], k); wav(f, l, r); } ++k;
    }
}
