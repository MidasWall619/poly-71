// Plays a sound file through a preset.   render in.wav out.wav "preset name" [extra settings] [seconds] [side.wav]
#include "dsp/Engine.h"
#include "dsp/Presets.h"
#include <cstdio>
#include <cstring>
#include <memory>
struct Wav { int rate = 48000; std::vector<float> l, r; };
static Wav load(const char* f) {
    Wav w; std::FILE* h = std::fopen(f, "rb"); if (!h) return w; std::vector<unsigned char> d; unsigned char b[65536]; for (size_t n; (n = std::fread(b, 1, sizeof b, h)) > 0;) d.insert(d.end(), b, b + n); std::fclose(h);
    auto u32 = [&](size_t i) { return (uint32_t) (d[i] | d[i + 1] << 8 | d[i + 2] << 16) | (uint32_t) d[i + 3] << 24; }; int bits = 16, ch = 2, kind = 1;
    for (size_t i = 12; i + 8 <= d.size();) { const size_t n = u32(i + 4); if (!std::memcmp(&d[i], "fmt ", 4)) { kind = d[i + 8]; ch = d[i + 10]; w.rate = (int) u32(i + 12); bits = d[i + 22]; } if (!std::memcmp(&d[i], "data", 4)) { const size_t step = (size_t) (bits / 8 * ch), end = std::min(i + 8 + n, d.size()); for (size_t p = i + 8; p + step <= end; p += step) for (int c = 0; c < 2; ++c) { const size_t q = p + (size_t) (c && ch > 1 ? bits / 8 : 0); float v = 0; if (bits == 16) v = (int16_t) (d[q] | d[q + 1] << 8) / 32768.f; else if (bits == 24) v = (float) ((int32_t) ((uint32_t) d[q] << 8 | (uint32_t) d[q + 1] << 16 | (uint32_t) d[q + 2] << 24) / 2147483648.0); else if (kind == 3 || bits == 32) std::memcpy(&v, &d[q], 4); (c ? w.r : w.l).push_back(v); } } i += 8 + n + (n & 1); } return w;
}
static void save(const char* f, const Wav& w) { std::FILE* h = std::fopen(f, "wb"); if (!h) return; const uint32_t n = (uint32_t) w.l.size() * 4; auto p32 = [&](uint32_t v) { std::fwrite(&v, 4, 1, h); }; auto p16 = [&](uint16_t v) { std::fwrite(&v, 2, 1, h); }; std::fwrite("RIFF", 1, 4, h); p32(36 + n); std::fwrite("WAVEfmt ", 1, 8, h); p32(16); p16(1); p16(2); p32((uint32_t) w.rate); p32((uint32_t) w.rate * 4); p16(4); p16(16); std::fwrite("data", 1, 4, h); p32(n); for (size_t i = 0; i < w.l.size(); ++i) { p16((uint16_t) (int16_t) std::lround(std::clamp(w.l[i], -1.f, 1.f) * 32767)); p16((uint16_t) (int16_t) std::lround(std::clamp(w.r[i], -1.f, 1.f) * 32767)); } std::fclose(h); }
int main(int argc, char** argv) {
    if (argc < 4) { std::printf("render in.wav out.wav \"preset name\" [settings] [seconds] [side.wav]\n"); return 1; } auto in = load(argv[1]); if (in.l.empty()) { std::printf("cannot read %s\n", argv[1]); return 1; }
    nib::Settings s; bool found = false; for (auto& p : nib::presets()) if (!std::strcmp(p.name, argv[3])) found = nib::dial(s, p.text); if (!found || (argc > 4 && !nib::dial(s, argv[4]))) { std::printf("unknown preset or setting\n"); return 1; }
    Wav side; if (argc > 6) side = load(argv[6]); const size_t n = argc > 5 && std::atof(argv[5]) > 0 ? (size_t) (std::atof(argv[5]) * in.rate) : in.l.size() + (size_t) in.rate; in.l.resize(n); in.r.resize(n); side.l.resize(n); side.r.resize(n); Wav out; out.rate = in.rate; out.l.resize(n); out.r.resize(n);
    auto e = std::make_unique<nib::Engine>(); e->s = s; e->prepare(in.rate); const bool sc = argc > 6; for (size_t i = 0; i < n; i += 64) { const int m = (int) std::min<size_t>(64, n - i); e->process(&in.l[i], &in.r[i], sc ? &side.l[i] : nullptr, sc ? &side.r[i] : nullptr, &out.l[i], &out.r[i], m); }
    float pk = 0; for (size_t i = 0; i < n; ++i) pk = std::max(pk, std::max(std::abs(out.l[i]), std::abs(out.r[i]))); const float g = pk > 0 ? .8f / pk : 1; for (size_t i = 0; i < n; ++i) { const float f = std::min(1.f, (float) (n - i) / (.4f * (float) in.rate)) * g; out.l[i] *= f; out.r[i] *= f; } save(argv[2], out); std::printf("%-28s peak %.2f\n", argv[3], pk);
}
