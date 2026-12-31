// render in.wav out.wav key=value ...   (16-bit PCM)   keys: quad pedal pedalrate spread in; rate1..4 square1..4; depthA.. fbA.. srcA.. syncA.. inA.. onA..
#include "dsp/Engine.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <string>
int main(int c, char** v) {
    if (c < 3) return 1;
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
    auto e = std::make_unique<qp::Engine>(); auto& s = e->s;
    for (int i = 3; i < c; ++i) {
        const std::string a = v[i]; const size_t q = a.find('='); if (q == std::string::npos) return 1;
        std::string k = a.substr(0, q); const double y = std::atof(a.c_str() + q + 1); const char z = k.back();
        if (k == "quad") s.quad = y > 0; else if (k == "pedal") s.pedal = y; else if (k == "pedalrate") s.pedalRate = y > 0; else if (k == "spread") s.spread = y; else if (k == "in") s.inputDb = y;
        else if (z >= '1' && z <= '4') { auto& g = s.gen[z - '1']; k.pop_back(); if (k == "rate") g.rate = y; else if (k == "square") g.square = y > 0; else return 1; }
        else if (z >= 'A' && z <= 'D') { auto& h = s.ph[z - 'A']; k.pop_back(); if (k == "depth") h.depth = y; else if (k == "fb") h.feedback = y; else if (k == "src") h.source = (int)y; else if (k == "sync") h.sync = (int)y; else if (k == "in") h.input = (int)y; else if (k == "on") h.on = y > 0; else return 1; }
        else return 1;
    }
    e->prepare(sr);
    const size_t n = x[0].size(); std::vector<float> l(n), r(n);
    for (size_t i = 0; i < n; i += 256) e->process(&x[0][i], &x[1][i], &l[i], &r[i], (int)std::min<size_t>(256, n - i));
    float pk = 0; double sum = 0; for (size_t i = 0; i < n; ++i) { pk = std::max({pk, std::fabs(l[i]), std::fabs(r[i])}); sum += l[i] * l[i] + r[i] * r[i]; }
    std::printf("%s peak %.2f rms %.3f\n", v[2], pk, std::sqrt(sum / (2.0 * n)));
    const float g = pk > 0 ? 0.8f / pk : 1;
    f = std::fopen(v[2], "wb"); if (!f) return 1;
    const uint32_t bytes = (uint32_t)n * 4, riff = 36 + bytes, sixteen = 16, rate = sr * 4; const uint16_t fmt[2] = {1, 2}, tail[2] = {4, 16};
    std::fwrite("RIFF", 1, 4, f); std::fwrite(&riff, 4, 1, f); std::fwrite("WAVEfmt ", 1, 8, f); std::fwrite(&sixteen, 4, 1, f); std::fwrite(fmt, 2, 2, f); std::fwrite(&sr, 4, 1, f); std::fwrite(&rate, 4, 1, f); std::fwrite(tail, 2, 2, f); std::fwrite("data", 1, 4, f); std::fwrite(&bytes, 4, 1, f);
    for (size_t i = 0; i < n; ++i) { const int16_t o[2] = {(int16_t)(l[i] * g * 32767), (int16_t)(r[i] * g * 32767)}; std::fwrite(o, 2, 2, f); }
    std::fclose(f); return 0;
}
