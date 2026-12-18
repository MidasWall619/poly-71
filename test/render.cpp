// Offline render harness: plays a test phrase through each Mode and output section, writes WAVs.
#include "../src/dsp/PolyEngine.h"
#include <cstdio>
#include <vector>
#include <string>
#include <cmath>

static void writeWav(const std::string& path, const std::vector<float>& x, int sr) {
    FILE* f = std::fopen(path.c_str(), "wb");
    const int n = (int)x.size(); const int bytes = n * 2;
    auto w32 = [&](uint32_t v) { std::fwrite(&v, 4, 1, f); };
    auto w16 = [&](uint16_t v) { std::fwrite(&v, 2, 1, f); };
    std::fwrite("RIFF", 1, 4, f); w32(36 + bytes); std::fwrite("WAVEfmt ", 1, 8, f);
    w32(16); w16(1); w16(1); w32(sr); w32(sr * 2); w16(2); w16(16);
    std::fwrite("data", 1, 4, f); w32(bytes);
    for (float v : x) { int s = (int)std::lround(std::fmax(-1.f, std::fmin(1.f, v)) * 32767); w16((uint16_t)(int16_t)s); }
    std::fclose(f);
}

struct Ev { double t; int note; float vel; bool on; };

int main(int argc, char** argv) {
    const int sr = 48000;
    std::string outDir = argc > 1 ? argv[1] : ".";
    // phrase: chord C3-E3-G3-C4 + bass C2, then a melody run, then staccato
    std::vector<Ev> ev;
    for (int n : {36, 48, 52, 55, 60}) { ev.push_back({0.0, n, 0.8f, true}); ev.push_back({1.6, n, 0, false}); }
    int mel[] = {67, 69, 71, 72, 74, 76, 79, 84};
    for (int i = 0; i < 8; ++i) { ev.push_back({2.0 + i * 0.18, mel[i], 0.4f + 0.07f * i, true}); ev.push_back({2.0 + i * 0.18 + 0.15, mel[i], 0, false}); }
    for (int n : {45, 57, 60, 64}) { ev.push_back({3.8, n, 1.0f, true}); ev.push_back({5.4, n, 0, false}); }
    const double len = 7.0;

    struct Cfg { std::string name; int voice; float gD, gM, gR, gV; };
    std::vector<Cfg> cfgs;
    const char* names[8] = {"strings", "piano", "organ", "harpsi", "funk", "clav", "vibes", "brass"};
    for (int v = 1; v <= 8; ++v) {
        cfgs.push_back({std::string("mode") + std::to_string(v) + "_" + names[v - 1], v, 0, 7, 0, 0});
        cfgs.push_back({std::string("direct") + std::to_string(v) + "_" + names[v - 1], v, 7, 0, 0, 0});
        cfgs.push_back({std::string("vcf") + std::to_string(v) + "_" + names[v - 1], v, 0, 0, 0, 7});
    }
    cfgs.push_back({"res_strings", 1, 0, 0, 7, 0});

    for (auto& c : cfgs) {
        poly::PolyEngine e; e.prepare(sr);
        e.params.voice = c.voice; e.params.gDirect = c.gD; e.params.gMode = c.gM; e.params.gRes = c.gR; e.params.gVcf = c.gV;
        std::vector<float> out((size_t)(len * sr));
        const int blk = 64; size_t ei = 0;
        std::sort(ev.begin(), ev.end(), [](const Ev& a, const Ev& b) { return a.t < b.t; });
        double peak = 0, sum2 = 0;
        for (size_t s = 0; s < out.size(); s += blk) {
            const double t = s / (double)sr;
            while (ei < ev.size() && ev[ei].t <= t) { if (ev[ei].on) e.noteOn(ev[ei].note, ev[ei].vel); else e.noteOff(ev[ei].note); ++ei; }
            const int n = (int)std::min<size_t>(blk, out.size() - s);
            e.process(out.data() + s, nullptr, n);
        }
        for (float v : out) { peak = std::max(peak, (double)std::fabs(v)); sum2 += v * v; }
        std::printf("%-22s peak %.3f  rms %.4f\n", c.name.c_str(), peak, std::sqrt(sum2 / out.size()));
        writeWav(outDir + "/" + c.name + ".wav", out, sr);
    }
}
