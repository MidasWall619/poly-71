#pragma once
#include "Sound.h"
#include <map>
// Our own way of making sounds: harmonics on sixteen sliders plus a few
// envelope settings, translated into the instrument's data. Also the reader
// for voice data sent by a real MK1 or EX20.
namespace ex20 {

struct LayerSettings {
    bool  on = false;
    float bar[16] { 1 };             // harmonics 1 to 16, or fixed bands every 440 Hz for formant waves
    float upper = 0;                 // harmonics 17 to 31, following on from slider 16
    int   wave = 0;                  // 0 harmonics, 1 fixed formant
    bool  bright = true;
    int   route = 2;                 // 0 L, 1 R, 2 L+R, 3 filter, 4 ensemble, 5 R+filter, 6 L+ensemble, 7 ensemble+filter
    float level = 0.8f;
    float attack = 0.005f, decay = 1, sustain = 1, release = 0.1f, keyFollow = 0; // seconds
    int   touch = 0;                 // 0 full touch, 1 half, 2 off, 3 soft notes only, 4 hard notes only
    int   transpose = 0, detune = 0; // semitones; steps of about 0.8 cent
    float vibrato = 0, vibRate = 5.5f, vibDelay = 0.3f, tremolo = 0; // cents, Hz, s, 0..1
    float scoop = 0;                 // starts so many semitones flat and slides in
    int   zone = 0;                  // 0 everywhere, 1..5 one stretch of the keyboard
};
struct FilterSettings {
    bool left = true, right = true, ensemble = false, fourPole = true, fullQ = true, noise = false, distortion = false, tracking = false, retrigger = true;
    int cutoff = 0, q = 0, type = 0, velocity = 0, noiseType = 0, t1 = 0, t2 = 0, depth1 = 0, from1 = 0, depth2 = 0, from2 = 0;
};
struct EnsembleSettings { int mode = 3; bool left = true, right = true, flat = false, deep = false; };
struct Patch { std::string name = "INIT"; LayerSettings layer[4]; FilterSettings filter; EnsembleSettings ensemble; float volume = 1; };

namespace build {
inline void put(std::vector<u8>& b, std::initializer_list<int> v) { for (int x : v) b.push_back((u8) x); }
inline int ticks(double s) { return std::max(1, (int) std::lround(s / kTickSeconds)); }

// Factor per step for a time constant, with idle steps in between when it is long.
inline void decayStep(double tau, int& m, int& idle) {
    idle = 0; for (;;) { m = (int) std::lround(256 * std::exp(-(1 + idle) * kTickSeconds / std::max(0.002, tau))); if (m <= 249 || idle >= 100) break; ++idle; }
    m = std::clamp(m, 0, 254);
}
inline std::array<u8, 44> loudness(const LayerSettings& s) {
    std::vector<u8> b { 2, 0 };
    const int n = ticks(s.attack);
    if (n <= 1) put(b, { 0xf1, 0xff });
    else {
        const int step = std::max(16, 0xff00 / n) & 0xfff0, top = std::min(0xff, (0xffff - step) >> 8), at = (int) b.size();
        put(b, { 0x05 | (step & 0xf0), step >> 8, 0x0d, top, 0x40 | at });
    }
    if (s.sustain < 0.995f) {
        int m, idle; decayStep(s.decay / 2.3, m, idle);                 // "decay" is the time for 20 dB
        const int base = std::max(1, 256 - m), slope = (int) std::clamp(s.keyFollow * base * 3.f, 0.f, 250.f);
        if (slope) put(b, { 0xb8, slope }); else put(b, { 0x02, 0x00 });
        put(b, { 0x02 | 0x04, base });
        const int at = (int) b.size(), floor = (int) (s.sustain * 65535.f);
        if (idle) put(b, { 0x00, idle });
        put(b, { 0xf0 });
        if (floor > 0x200) put(b, { 0x09 | (floor & 0xf0), floor >> 8, 0x40 | at }); else put(b, { 0x70, at });
    }
    if (s.tremolo > 0.005f && s.sustain > 0.05f) put(b, { 0x90, 30, (int) std::clamp(s.vibRate * kTickSeconds * 65536 / 30, 1.0, 255.0), (int) std::clamp(s.tremolo * s.sustain * 120.f / 30.f * 8.f, 1.f, 255.f) });
    else put(b, { 0x00, 0x80 });
    b[1] = (u8) b.size(); int m, idle; decayStep(s.release / 2.3, m, idle); const int at = (int) b.size();
    if (idle) put(b, { 0x00, idle });
    put(b, { 0xb4, m, 0x70, at });
    std::array<u8, 44> r {}; std::copy_n(b.begin(), std::min<size_t>(44, b.size()), r.begin()); return r;
}
inline std::array<u8, 32> pitch(const LayerSettings& s) {
    std::vector<u8> b { 2, 0x80 };
    if (std::abs(s.scoop) > 0.05f) {                                    // period: higher value is lower pitch
        const int from = std::clamp((int) (0x4000 * std::pow(2.0, s.scoop / 12.0)), 0x2000, 0x7f00) & 0xfff0, n = 14;
        const int step = ((0x4000 - from) / n) & 0xfff0, at = 4;
        put(b, { 0x01 | (from & 0xf0), from >> 8, 0x05 | (step & 0xf0), (step >> 8) & 255 });
        const int lim = (0x4000 - (int16_t) step) & 0xffff; put(b, { (step & 0x8000 ? 0x09 : 0x0d) | (lim & 0xf0), lim >> 8, 0x40 | at });
    }
    put(b, { 0x01, 0x40 });                                             // 0x4000 is the note itself
    if (s.vibrato > 0.5f) {
        const int d = std::min(100, ticks(s.vibDelay)); put(b, { 0x00, d });
        const int ramp = 40; const double dev = s.vibrato / 1200 * 0.6931 * 16384;
        put(b, { 0x90, ramp, (int) std::clamp(s.vibRate * kTickSeconds * 65536 / ramp, 1.0, 255.0), (int) std::clamp(dev * 8 * 256 / 127 / ramp, 1.0, 255.0) });
    } else put(b, { 0x00, 0x80 });
    std::array<u8, 32> r {}; std::copy_n(b.begin(), std::min<size_t>(32, b.size()), r.begin()); return r;
}
inline Wave wave(const LayerSettings& s) {
    Wave w {}; w.fill(128); const int lev = std::clamp((int) std::lround(s.level * 127), 0, 127); w[0] = (u8) (lev | (s.wave ? 0x80 : 0));
    static const int at[4] = { 0x01, 0x41, 0x81, 0xa1 }, len[4] = { 64, 64, 32, 16 };
    static const double part[4] = { 0.62, 0.78, 0.9, 1.0 };           // low stretches are drawn smaller, as the tone stage lifts them
    double amp[32] {}; for (int h = 1; h <= 16; ++h) { const double b = std::clamp(s.bar[h - 1], 0.f, 1.f); amp[h] = b * b; }
    for (int h = 17; h <= 31; ++h) amp[h] = amp[16] * s.upper * std::pow(16.0 / h, 1.2) + s.upper * 0.06 * (amp[1] + amp[2]) * 16 / h;
    for (int r = 0; r < 4; ++r) {
        const int n = len[r]; std::vector<double> x((size_t) n, 0.0); double peak = 1e-9;
        for (int h = 1; h < n / 2 && h < 32; ++h) {
            // without "bright" the voice card falls by 6 dB an octave, so the wave carries the opposite tilt
            const double a = amp[h] * (s.bright ? 1.0 : h), ph = s.wave ? 0.0 : 0.9 * h * h;
            for (int i = 0; i < n; ++i) x[(size_t) i] += a * std::sin(6.283185307179586 * h * i / n + ph);
        }
        if (s.wave) for (int i = 0; i < n; ++i) x[(size_t) i] *= std::exp(-3.5 * i / n) * std::min(1.0, (n - 1 - i) / (n * 0.15));
        for (double v : x) peak = std::max(peak, std::abs(v));
        const double g = 126 / peak * (s.wave ? 1.0 : s.bright ? 1.0 : part[r]);
        for (int i = 0; i < n; ++i) w[(size_t) (at[r] + i)] = (u8) std::clamp((int) std::lround(128 + x[(size_t) i] * g), 1, 255);
    }
    if (s.wave) for (int last = 4; last < 63; ++last) {               // corrections for waves cut short by the next period
        const int i = formantRestIndex(last), start = last >= 32 ? 0x41 : last >= 16 ? 0x81 : 0xa1; double m = 0;
        for (int k = 0; k <= last; ++k) m += w[(size_t) std::min(start + k, 211)];
        w[(size_t) i] = (u8) (int) std::lround(m / (last + 1) - 128);
    }
    return w;
}
}
inline Sound compile(const Patch& p) {
    Sound out; out.name = p.name; out.volume = p.volume;
    std::array<u8, 10> v {}; const auto& f = p.filter;
    v[0] = (u8) (f.left | f.right << 1 | f.fullQ << 2 | f.fourPole << 3 | f.ensemble << 4 | f.noise << 5 | f.distortion << 6);
    v[1] = (u8) f.cutoff; v[2] = (u8) f.q; v[3] = (u8) (f.velocity | f.noiseType << 2 | f.retrigger << 4 | f.type << 5 | f.tracking << 7);
    v[4] = (u8) f.t1; v[5] = (u8) f.t2; v[6] = (u8) f.depth1; v[7] = (u8) f.from1; v[8] = (u8) f.depth2; v[9] = (u8) f.from2;
    const auto& e = p.ensemble; const u8 wv = (u8) (e.mode | e.left << 3 | e.right << 4 | e.flat << 6 | e.deep << 7);
    static const u8 routes[8] = { 1, 2, 3, 8, 16, 10, 17, 24 }, touches[5] = { 0, 1, 12, 7, 11 };
    for (auto& s : p.layer) if (s.on) {
        Layer l; l.vcf = v; l.ampl = build::loudness(s); l.freq = build::pitch(s); l.wave = build::wave(s);
        l.icb[5] = (u8) (touches[std::clamp(s.touch, 0, 4)] | (s.zone ? s.zone + 2 : 0) << 4); l.icb[6] = (u8) (routes[s.route & 7] | (s.bright ? 4 : 0));
        l.icb[7] = (u8) (int8_t) s.transpose; l.icb[8] = (u8) (int8_t) s.detune; l.icb[9] = wv; out.layers.push_back(l);
    }
    return out;
}

// Voice data from a real instrument: F0 25 id, then type, address, length and
// data in tagged half bytes.
inline std::vector<Sound> readSysex(const u8* d, size_t n) {
    std::map<int, std::vector<u8>> icb, vcf, ampl, freq, wave;
    for (size_t i = 0; i + 10 < n; ++i) {
        if (d[i] != 0xf0 || d[i + 1] != 0x25) continue;
        size_t e = i + 3; while (e < n && !(d[e] & 0x80)) ++e;
        if (e >= n || d[e] != 0xf7) continue;
        auto get = [&](size_t p, int id, int& v) { if (p + 1 >= e || (d[p] & 0xf0) != ((id << 5) | 0x10) || (d[p + 1] & 0xf0) != (id << 5)) return false; v = (d[p] & 15) | (d[p + 1] & 15) << 4; return true; };
        int type, addr, len; if (!get(i + 3, 3, type) || !get(i + 5, 2, addr) || !get(i + 7, 1, len) || (e - i - 9) != (size_t) len * 2) continue;
        std::vector<u8> b; bool ok = true; for (int k = 0; k < len && ok; ++k) { int v; ok = get(i + 9 + (size_t) k * 2, 0, v); b.push_back((u8) v); }
        if (!ok) continue;
        if (type == 'i' && len == 16) icb[addr] = b; else if (type == 'v' && len == 10) vcf[addr] = b; else if (type == 'a' && len == 44) ampl[addr] = b;
        else if (type == 'f' && len == 32) freq[addr] = b; else if (type == 'q' && len == 212) wave[addr] = b;
        i = e;
    }
    std::vector<Sound> out;
    for (auto& [addr, first] : icb) {
        bool isNext = false; for (auto& [a2, o] : icb) if (a2 != addr && o[0] == addr) isNext = true;
        if (isNext) continue;
        Sound s; s.name.clear(); for (int k = 10; k < 16; ++k) if (first[(size_t) k] >= 32 && first[(size_t) k] < 127) s.name += (char) first[(size_t) k];
        int a = addr; for (int guard = 0; guard < 8 && icb.count(a); ++guard) {
            const auto& c = icb[a]; if (ampl.count(c[2]) && freq.count(c[3]) && wave.count(c[4])) {
                Layer l; std::copy(c.begin(), c.end(), l.icb.begin()); if (vcf.count(c[1])) std::copy(vcf[c[1]].begin(), vcf[c[1]].end(), l.vcf.begin());
                std::copy(ampl[c[2]].begin(), ampl[c[2]].end(), l.ampl.begin()); std::copy(freq[c[3]].begin(), freq[c[3]].end(), l.freq.begin()); std::copy(wave[c[4]].begin(), wave[c[4]].end(), l.wave.begin()); s.layers.push_back(l);
            }
            if (!c[0] || c[0] == a) break;
            a = c[0];
        }
        if (!s.layers.empty()) { if (s.name.empty()) s.name = "VOICE " + std::to_string(addr); out.push_back(s); }
    }
    return out;
}
inline void appendSysex(std::vector<u8>& o, char type, int addr, const u8* d, int n) {
    auto put = [&](int id, int v) { o.push_back((u8) (id << 5 | 0x10 | (v & 15))); o.push_back((u8) (id << 5 | (v >> 4 & 15))); };
    o.push_back(0xf0); o.push_back(0x25); o.push_back(1); put(3, type); put(2, addr); put(1, n); for (int i = 0; i < n; ++i) put(0, d[i]); o.push_back(0xf7);
}
inline std::vector<u8> writeSysex(const Sound& s) { // for a real instrument, first control voice
    std::vector<u8> o; int k = 0;
    for (const auto& l : s.layers) {
        const int a = k == 0 ? 66 : 86 + k, r = k == 0 ? 65 : 85 + k; auto c = l.icb;
        c[0] = (u8) (k + 1 < (int) s.layers.size() ? 87 + k : 0); c[1] = c[2] = c[3] = c[4] = (u8) r; for (size_t i = 0; i < 6; ++i) c[10 + i] = i < s.name.size() ? (u8) s.name[i] : ' ';
        appendSysex(o, 'v', r, l.vcf.data(), 10); appendSysex(o, 'a', r, l.ampl.data(), 44); appendSysex(o, 'f', r, l.freq.data(), 32); appendSysex(o, 'q', r, l.wave.data(), 212); appendSysex(o, 'i', a, c.data(), 16); ++k;
    }
    return o;
}
}
