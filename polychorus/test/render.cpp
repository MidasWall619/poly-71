// render in.wav out.wav rate width tune feedback mode sweepFilter [inputDb] [outputs]   (16-bit PCM, knobs 0..1)
#include "dsp/Polychorus.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>
int main(int c, char** v) {
    if (c < 9) { std::puts("render in.wav out.wav rate width tune feedback mode sweepFilter [inputDb] [outputs]"); return 1; }
    FILE* f = std::fopen(v[1], "rb"); if (!f) return 1;
    std::vector<uint8_t> d; { uint8_t b[4096]; size_t n; while ((n = std::fread(b, 1, sizeof b, f)) > 0) d.insert(d.end(), b, b + n); } std::fclose(f);
    int ch = 0; uint32_t sr = 0; std::vector<float> x[2];
    for (size_t p = 12; p + 8 <= d.size();) {
        uint32_t len; std::memcpy(&len, &d[p + 4], 4); const size_t q = p + 8; if (q + len > d.size()) len = (uint32_t)(d.size() - q);
        if (!std::memcmp(&d[p], "fmt ", 4)) { ch = d[q + 2]; std::memcpy(&sr, &d[q + 4], 4); if (d[q + 14] != 16) return 2; }
        if (!std::memcmp(&d[p], "data", 4) && ch > 0) for (size_t i = q; i + 2 * (size_t)ch <= q + len; i += 2 * (size_t)ch) for (int k = 0; k < 2; ++k) { int16_t s; std::memcpy(&s, &d[i + 2 * (size_t)(ch > 1 ? k : 0)], 2); x[k].push_back(s / 32768.f); }
        p = q + len + (len & 1);
    }
    if (!sr) return 2;
    for (auto& a : x) a.resize(a.size() + sr);
    auto e = std::make_unique<pc::Engine>(); auto& k = e->s.k;
    k.rate = std::atof(v[3]); k.width = std::atof(v[4]); k.tune = std::atof(v[5]); k.feedback = std::atof(v[6]); k.mode = std::atoi(v[7]); k.sweepFilter = std::atoi(v[8]);
    if (c > 9) { e->s.inputDb = std::atof(v[9]); e->s.outputDb = -e->s.inputDb; }
    if (c > 10) e->s.output = std::atoi(v[10]);
    e->prepare(sr);
    const size_t n = x[0].size(); std::vector<float> l(n), r(n); e->process(x[0].data(), x[1].data(), l.data(), r.data(), (int)n);
    float pk = 0; for (size_t i = 0; i < n; ++i) pk = std::max({pk, std::fabs(l[i]), std::fabs(r[i])});
    const float g = pk > 0 ? 0.8f / pk : 1; std::printf("%s peak %.2f\n", v[2], pk);
    f = std::fopen(v[2], "wb"); if (!f) return 1;
    const uint32_t bytes = (uint32_t)n * 4, riff = 36 + bytes, sixteen = 16, rate = sr * 4; const uint16_t fmt[2] = {1, 2}, tail[2] = {4, 16};
    std::fwrite("RIFF", 1, 4, f); std::fwrite(&riff, 4, 1, f); std::fwrite("WAVEfmt ", 1, 8, f); std::fwrite(&sixteen, 4, 1, f); std::fwrite(fmt, 2, 2, f); std::fwrite(&sr, 4, 1, f); std::fwrite(&rate, 4, 1, f); std::fwrite(tail, 2, 2, f); std::fwrite("data", 1, 4, f); std::fwrite(&bytes, 4, 1, f);
    for (size_t i = 0; i < n; ++i) { const int16_t s[2] = {(int16_t)(l[i] * g * 32767), (int16_t)(r[i] * g * 32767)}; std::fwrite(s, 2, 2, f); }
    std::fclose(f); return 0;
}
