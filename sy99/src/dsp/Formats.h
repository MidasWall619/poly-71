// Reading what owners have: SY77/TG77/SY99 voices as MIDI dumps, SY77 disk files, wave ROM cards, TX16W waves and MIDI sample dumps.
// The layouts come from published format notes (see README); everything is clamped, because real dumps contain damaged voices.
#pragma once
#include "Effects.h"
#include <cstring>
#include <map>

namespace kg {
using Bytes = std::vector<uint8_t>;

// ---- one voice as the bytes of a bulk dump, counted from F0 ----
namespace bulk {
enum Enc { Plain, One, Sign8, Sign16, Mid64, Mid32, HoldTime, Offset, Flag1, Flag2, Flag4 };
constexpr int kCommonAt = 32, kHeadersAt = 98, kAfm = 357, kAwm = 112, kDrumBytes = 588;
struct Io { uint8_t* b; bool write; };
inline int dec(const uint8_t* b, Enc e) { const int v = b[0] & 127; switch (e) { case One: return v + 1; case Sign8: return v & 8 ? -(v & 7) : v & 7; case Sign16: return v & 16 ? -(v & 15) : v & 15; case Mid64: return v - 64; case Mid32: return v - 32; case HoldTime: return 63 - (v & 63); case Offset: return (v * 128 + (b[1] & 127)) - 128; case Flag1: return v & 1; case Flag2: return v >> 1 & 1; case Flag4: return v >> 2 & 1; default: return v; } }
inline void enc(uint8_t* b, Enc e, int v) { switch (e) { case One: b[0] = (uint8_t) (v - 1); break; case Sign8: b[0] = (uint8_t) (v < 0 ? 8 | -v : v); break; case Sign16: b[0] = (uint8_t) (v < 0 ? 16 | -v : v); break; case Mid64: b[0] = (uint8_t) (v + 64); break; case Mid32: b[0] = (uint8_t) (v + 32); break; case HoldTime: b[0] = (uint8_t) (63 - v); break; case Offset: v += 128; b[0] = (uint8_t) (v >> 7); b[1] = (uint8_t) (v & 127); break; case Flag1: b[0] |= (uint8_t) v; break; case Flag2: b[0] |= (uint8_t) (v << 1); break; case Flag4: b[0] |= (uint8_t) (v << 2); break; default: b[0] = (uint8_t) v; } }
// one value, either way; reading keeps it inside the range of its fader
inline void one(Io io, Program& p, int param, int at, Enc e) { auto& x = p.v[(size_t) param]; if (io.write) enc(io.b + at, e, x); else { const auto& d = defs()[(size_t) param]; x = (int16_t) std::clamp(dec(io.b + at, e), d.low, d.high); } }
inline void run(Io io, Program& p, int param, int at, int n, Enc e, int step = 1) { for (int i = 0; i < n; ++i) one(io, p, param + i, at + i * step, e); }

inline void controllers(Io io, Program& p) {
    constexpr int a = 72; one(io, p, BendRange, a, Plain); one(io, p, TouchBend, a + 1, Sign16);
    static const int pairs[] = { PmDev, PmDepth, AmDev, AmDepth, FmDev, FmDepth, PanLfoDev, PanLfoDepth, CutDev, CutDepth, PanBiasDev, PanBiasDepth, EgDev, EgDepth, VolDev, VolLow }; for (int i = 0; i < 16; ++i) one(io, p, pairs[i], a + 2 + i, Plain);
    one(io, p, Tuning, a + 18, Plain); one(io, p, RandomPitch, a + 19, Plain); one(io, p, PortaMode, a + 20, Plain); one(io, p, PortaTime, a + 21, Plain); one(io, p, Volume, 95, Plain);
}
inline void header(Io io, Program& p, int e, int a) { const int b = elementAt(e); one(io, p, b + Level, a, Plain); one(io, p, b + Detune, a + 1, Sign8); one(io, p, b + Shift, a + 2, Mid64); one(io, p, b + NoteLow, a + 3, Plain); one(io, p, b + NoteHigh, a + 4, Plain); one(io, p, b + VelLow, a + 5, Plain); one(io, p, b + VelHigh, a + 6, Plain); if (io.write) io.b[a + 8] = 0; one(io, p, b + Micro, a + 8, Flag1); one(io, p, b + Out1, a + 8, Flag2); one(io, p, b + Out2, a + 8, Flag4); }
inline void pitchLfo(Io io, Program& p, int b, int a) { run(io, p, b + PitR1, a, 4, Plain); run(io, p, b + PitL0, a + 4, 5, Mid64); one(io, p, b + PitRange, a + 9, Plain); one(io, p, b + PitScale, a + 10, Sign8); one(io, p, b + PitVel, a + 11, Plain); run(io, p, b + LfoSpeed, a + 12, 7, Plain); }
inline void filter(Io io, Program& p, int b, int a) { one(io, p, b + F1Type, a, Plain); one(io, p, b + F1Cut, a + 1, Plain); one(io, p, b + F1Ctrl, a + 2, Plain); run(io, p, b + F1R1, a + 3, 6, Plain); run(io, p, b + F1L0, a + 9, 7, Mid64); one(io, p, b + F1Scale, a + 16, Sign8); run(io, p, b + F1B1, a + 17, 4, Plain); run(io, p, b + F1O1, a + 21, 4, Offset, 2); }
inline void filters(Io io, Program& p, int b, int a) { filter(io, p, b, a); filter(io, p, b + kFilterSize, a + 29); one(io, p, b + Reso, a + 58, Plain); one(io, p, b + FiltVel, a + 59, Sign8); one(io, p, b + FiltLfo, a + 60, Sign8); }
inline void afm(Io io, Program& p, int e, int a) {
    const int b = elementAt(e); auto* d = io.b;
    for (int k = 0; k < 6; ++k) {
        const int o = 5 - k, q = opAt(e, o), r = a + 45 * k; run(io, p, q + R1, r, 6, Plain); run(io, p, q + L1, r + 6, 4, Plain); run(io, p, q + RL1, r + 10, 2, Plain); one(io, p, q + Loop, r + 12, Plain); one(io, p, q + Hold, r + 13, HoldTime); one(io, p, q + L0, r + 14, Plain); one(io, p, q + RateScale, r + 15, Sign8); one(io, p, q + Ams, r + 16, Plain); one(io, p, q + Vel, r + 17, Sign8);
        auto& x = p.v; const auto at = [&](int i) -> int16_t& { return x[(size_t) (q + i)]; };
        if (io.write) { const Route t = routeOf(p, e); const int src = t.in1[o] << 4 | t.in0[o]; d[r + 19] = (uint8_t) (src >> 7); d[r + 20] = (uint8_t) (src & 127); d[r + 21] = (uint8_t) (t.dest[o] | (t.acc[o] >> 1) << 2 | (t.acc[o] & 1) << 4); d[r + 22] = (uint8_t) (at(Gain1) | at(Gain2) << 3); d[r + 25] = (uint8_t) (at(Fixed) | at(PegSw) << 1 | at(Pms) << 2); }
        else { const int src = (d[r + 19] & 1) << 7 | (d[r + 20] & 127), dst = d[r + 21]; at(In1) = (int16_t) std::min(src & 15, 10); at(In2) = (int16_t) std::min(src >> 4, 10); at(Dest) = (int16_t) (dst & 3); at(Acc) = (int16_t) ((dst >> 2 & 1) << 1 | (dst >> 4 & 1)); at(Gain1) = d[r + 22] & 7; at(Gain2) = d[r + 22] >> 3 & 7; at(Fixed) = d[r + 25] & 1; at(PegSw) = d[r + 25] >> 1 & 1; at(Pms) = d[r + 25] >> 2 & 7; at(OpOn) = 1; }
        one(io, p, q + Corr, r + 23, Plain); one(io, p, q + OpWave, r + 24, One); one(io, p, q + Sync, r + 26, Plain); one(io, p, q + Phase, r + 27, Plain); one(io, p, q + OpDetune, r + 28, Sign16); one(io, p, q + OpLevel, r + 29, Plain); run(io, p, q + B1, r + 30, 4, Plain); run(io, p, q + O1, r + 34, 4, Offset, 2); one(io, p, q + VelRate, r + 42, Plain); one(io, p, q + Coarse, r + 43, Plain); one(io, p, q + Fine, r + 44, Plain);
    }
    auto& al = p.v[(size_t) (b + Algo)];
    if (io.write) d[a + 270] = (uint8_t) (al ? al - 1 : 63);
    else {                                                        // keep the algorithm's number only if the routing really is that algorithm
        al = 0; const Route own = routeOf(p, e); const int n = d[a + 270]; if (n < 45) { al = (int16_t) (n + 1); const Route t = routeOf(p, e); if (std::memcmp(&own, &t, sizeof own) != 0) al = 0; }
    }
    pitchLfo(io, p, b, a + 271); run(io, p, b + SubWave, a + 291, 5, Plain); filters(io, p, b, a + 296);
}
inline void awm(Io io, Program& p, int e, int a, int waveShift) {
    const int b = elementAt(e); auto* d = io.b; one(io, p, b + WaveBank, a, Plain); auto& no = p.v[(size_t) (b + WaveNo)]; const bool preset = p.v[(size_t) (b + WaveBank)] == 0;
    if (io.write) { const int n = no - 1 - (preset ? waveShift : 0); d[a + 1] = (uint8_t) (std::max(0, n) >> 7); d[a + 2] = (uint8_t) (std::max(0, n) & 127); } else no = (int16_t) std::clamp((d[a + 1] & 127) * 128 + (d[a + 2] & 127) + 1 + (preset ? waveShift : 0), 1, kPresetWaves);
    one(io, p, b + WaveFixed, a + 3, Plain); one(io, p, b + WaveNote, a + 4, Plain); one(io, p, b + WaveFine, a + 5, Mid64); one(io, p, b + WavePms, a + 6, Plain); pitchLfo(io, p, b, a + 7); filters(io, p, b, a + 27);
    one(io, p, b + AmpMode, a + 88, Plain); if (io.write ? p.v[(size_t) (b + AmpMode)] : d[a + 88] & 1) one(io, p, b + AmpR1, a + 89, HoldTime); else one(io, p, b + AmpR1, a + 89, Plain); run(io, p, b + AmpR2, a + 90, 6, Plain); one(io, p, b + AmpScale, a + 96, Sign8); run(io, p, b + AmpB1, a + 97, 4, Plain); run(io, p, b + AmpO1, a + 101, 4, Offset, 2); one(io, p, b + AmpVel, a + 109, Sign8); one(io, p, b + AmpVelRate, a + 110, Plain); one(io, p, b + AmpAms, a + 111, Sign8);
}
inline int size(int mode) { const auto& m = modeInfo(mode); if (mode == 10) return kDrumBytes; int n = 107 + 9 * (m.elements - 1) + 2; for (int e = 0; e < m.elements; ++e) n += m.afm[e] ? kAfm : kAwm; return n; }
}

struct PanTable { std::array<int16_t, PanLoop - PanSource + 1> v {}; std::string name; };
// Pan tables of our own for the 64 preset numbers; only the first, "Center", is certain.
inline PanTable presetPan(int n) {
    PanTable t; for (int i = 0; i < 6; ++i) t.v[(size_t) (PanR1 - PanSource + i)] = 63; t.v[PanLoop - PanSource] = 3; if (n <= 0) return t; const auto put = [&](int a, int x) { t.v[(size_t) (a - PanSource)] = (int16_t) x; };
    if (n <= 14) { const int x = (n + 1) / 2 * 4 * (n & 1 ? 1 : -1); for (int a = PanL0; a <= PanRL2; ++a) put(a, x); } else if (n <= 26) { put(PanSource, (n - 15) % 3); put(PanDepth, 40 + (n - 15) / 3 * 24); }
    else if (n <= 44) { const int s = n & 1 ? 1 : -1, r = 18 + (n - 27) / 2 * 4; put(PanL0, -28 * s); put(PanL1, 28 * s); put(PanR1, r); put(PanL2, 0); put(PanR2, r); } else { const int s = n & 1 ? 1 : -1, r = 24 + (n - 45) / 2 * 3; for (int i = 0; i < 4; ++i) { put(PanR1 + i, r); put(PanL1 + i, (i & 1 ? -30 : 30) * s); } put(PanLoop, 0); }
    return t;
}
inline void usePan(Program& p, int e, const PanTable& t) { for (int i = PanSource; i <= PanLoop; ++i) { const auto& d = defs()[(size_t) (elementAt(e) + i)]; p.e(e, i) = (int16_t) std::clamp((int) t.v[(size_t) (i - PanSource)], d.low, d.high); } }

// The SY77's effects (two modulation units into two reverbs) set on the nearest of the SY99's types.
namespace fx77 {
inline float step(int n, int count, float lo, float hi) { return lo * std::pow(hi / lo, (float) std::clamp(n, 0, count) / (float) count); }
inline float lpf(int n) { return n >= 14 ? 18000.f : step(n, 13, 1250, 12000); }
inline float hpf(int n) { return n <= 0 ? 28.f : step(n - 1, 7, 160, 1000); }
struct Unit { int type = 0; float v[10] {}; bool set[10] {}; float wet = 0, level = 1; void put(int i, float x) { v[i] = x; set[i] = true; } };
inline Unit unit(const uint8_t* m, const uint8_t* r) {                                    // m: type balance level p1-4; r: type balance level p1-3
    Unit u; const int mt = m && m[1] ? std::min<int>(m[0], 4) : 0, rt = r && r[1] ? std::min<int>(r[0], 40) : 0; const int a = r ? r[3] : 0, b = r ? r[4] : 0, c = r ? r[5] : 0; const float rb = r ? std::min(1.f, (float) r[1] / 100) : 0, hz = m ? .2f * (float) (m[3] + 1) : 1, dep = m ? (float) m[4] * std::min(1.f, (float) m[1] / 100) : 0;
    u.level = rt ? std::min(1.f, (float) r[2] / 100) : mt ? std::min(1.f, (float) m[2] / 100) : 1; const auto rev = [&](int i) { return step(i, 41, .3f, 10); }; const float ms4 = 4; const bool echo = (rt >= 9 && rt <= 15) || rt == 26 || rt == 27 || rt == 29 || rt == 30 || rt == 35, revLike = rt == 1 || (rt >= 2 && rt <= 8) || (rt >= 22 && rt <= 24) || (rt >= 38);
    if (mt && rt && (echo || revLike || (rt >= 16 && rt <= 21))) {                                       // chained
        const int kind = mt == 2 ? 0 : mt == 3 ? 2 : 1; u.type = (echo ? 48 : 32) + kind; u.wet = 1; u.put(0, hz); u.put(1, mt == 4 ? 0 : dep); if (kind == 0) { u.put(2, .2f * (float) (m[5] + 1)); u.put(3, m[6]); } if (kind == 1) u.put(2, mt == 4 ? dep : (float) m[5]);
        if (echo) { const float l = std::max(.1f, (float) a * ms4), q = std::max(.1f, (float) b * ms4); const bool two = rt == 10 || rt == 11 || rt == 35; u.put(4, l); u.put(5, two ? q : l); u.put(6, rt == 9 ? q : l); u.put(7, two ? q : l); u.put(8, rt == 12 || rt == 13 ? 0.f : (float) std::min(c, 95)); u.put(9, rb * 100); }
        else { u.put(4, rt >= 16 && rt <= 21 ? .4f : rev(a)); u.put(5, .55f); u.put(6, rt >= 22 ? 20.f : std::max(.1f, (float) c)); u.put(7, rb * 100); u.put(9, rt <= 8 ? lpf(b) : 9000); } return u;
    }
    if (mt && !rt) { u.type = mt == 2 ? 44 : mt == 3 ? 46 : 45; u.wet = 1; u.put(1, 0); u.put(3, 0); u.put(5, 0); u.put(6, hz); u.put(7, mt == 4 ? 0 : dep); if (mt == 2) u.put(8, m[6]); else u.put(8, mt == 4 ? dep : (float) m[5]); u.put(9, 100); return u; }
    if (!rt) return u; u.wet = rb;
    if (rt <= 8) { static const int to[9] = { 0, 1, 2, 7, 1, 3, 5, 4, 7 }; u.type = to[rt]; u.put(0, rev(a)); u.put(9, lpf(b)); u.put(3, std::max(.1f, (float) c)); u.put(1, .6f); if (rt == 4) u.put(5, 0); }
    else if (rt <= 14) { u.type = 16; const float k = rt == 12 || rt == 13 ? .5f : ms4, l = std::max(.1f, (float) a * k), q = std::max(.1f, (float) b * k); const bool two = rt == 10 || rt == 11 || rt == 13; u.put(0, l); u.put(1, two ? q : rt == 14 ? 2 * l : l); u.put(3, rt == 9 ? q : rt == 14 ? 2 * l : l); u.put(4, two ? q : rt == 9 ? q : rt == 14 ? 2 * l : l); u.put(5, rt == 12 || rt == 13 ? 0.f : (float) std::min(c, 95)); if (rt == 12) u.put(8, hpf(b)); if (rt == 12 || rt == 13) u.put(9, lpf(c)); }
    else if (rt <= 21) { u.type = rt == 17 || rt == 20 ? 14 : rt == 18 || rt == 21 ? 15 : 12; u.put(1, (.5f + .1f * (float) a) * 4); if (rt == 15) u.put(7, (float) std::min(b, 95)); else { u.put(9, lpf(b)); if (rt >= 19) u.put(7, (float) std::min(c, 95)); else u.put(4, std::max(.1f, (float) c)); } }
    else if (rt <= 24) { u.type = rt == 24 ? 9 : 31; u.put(rt == 24 ? 0 : 4, rev(a)); if (rt != 24) { u.put(0, std::max(.1f, (float) b * ms4)); u.put(1, std::max(.1f, (float) (rt == 23 ? c : b) * ms4)); u.put(2, rt == 22 ? (float) std::min(c, 95) : 20); u.put(7, 50); } }
    else if (rt == 25 || rt == 28 || rt == 36) { u.type = 42; u.put(9, 0); u.put(0, 800); u.put(2, 1260); u.put(4, 3000); const auto g = [](int n) { return (float) (std::clamp(n, 0, 12) - 6) * 2; }; u.put(1, rt == 25 ? g(a) : 0); u.put(3, rt == 36 ? g(c) : g(b)); u.put(5, rt == 25 ? g(c) : rt == 36 ? g(a) : 0); }
    else if (rt <= 30) { u.type = 42; u.put(0, 800); u.put(1, 0); u.put(2, 1260); u.put(3, 0); u.put(4, 3000); u.put(5, (float) (std::clamp(a, 0, 12) - 6) * 2); u.put(6, std::max(.1f, (float) b * ms4)); u.put(7, std::max(.1f, (float) b * ms4)); u.put(8, (float) std::min(c, 95)); u.put(9, 50); }
    else if (rt <= 34 || rt == 37) { u.type = rt == 31 || rt == 34 || rt == 37 ? 37 : 38; u.put(2, 0); u.put(3, 0); if (rt == 31) { u.put(4, rev(a)); u.put(0, (float) b); u.put(7, (float) c); } else if (rt == 34 || rt == 37) { u.put(0, (float) a); u.put(7, 0); if (rt == 34) u.put(8, hpf(b)); u.put(9, lpf(c)); } else { u.put(0, (float) c); u.put(4, std::max(.1f, (float) a * ms4)); u.put(5, std::max(.1f, (float) a * ms4)); u.put(6, (float) std::min(b, 95)); u.put(7, 50); } }
    else if (rt == 35) { u.type = 18; u.put(0, std::max(.1f, (float) a * ms4)); u.put(1, std::max(.1f, (float) a * ms4)); u.put(3, std::max(.1f, (float) b * ms4)); u.put(4, std::max(.1f, (float) b * ms4)); u.put(2, (float) std::min(c, 95)); u.put(5, (float) std::min(c, 95)); }
    else if (rt == 38) { u.type = 1; u.put(0, .5f * (rev(a) + rev(b))); u.put(1, .1f + .1f * (float) c); } else { u.type = 54; const bool df = rt == 39; u.put(3, rev(df ? c : a)); u.put(0, std::max(.1f, (float) (df ? a : b) * ms4)); u.put(1, std::max(.1f, (float) (df ? a : b) * ms4)); u.put(2, (float) std::min(df ? b : c, 95)); }
    return u;
}
inline void place(Program& p, int second, const Unit& u) { const int t = second ? Fx2Type : Fx1Type, a = second ? Fx2P1 : Fx1P1; const int type = u.type ? u.type : 1; const auto d = fxDefaults(type); p.c(t) = (int16_t) type; for (int i = 0; i < 10; ++i) p.c(a + i) = (int16_t) (u.set[i] ? fxNorm(type, i, u.v[i]) : d[(size_t) i]); const int l = u.type ? (int) std::lround(u.level * 100) : 0; p.c(second ? Fx2L1 : Fx1L1) = (int16_t) l; p.c(second ? Fx2L2 : Fx1L2) = (int16_t) l; }
inline void convert(const uint8_t* x, Program& p) {
    const int mode = x[0]; if (mode < 1 || mode > 3) { p.c(FxMode) = 0; return; } const uint8_t *m1 = x + 1, *m2 = x + 8, *r1 = x + 15, *r2 = x + 21; Unit a, b;
    if (mode == 1) { a = unit(m1, r1); b = unit(m2, r2); p.c(FxMode) = 2; p.c(Fx2Mix) = 100; } else { a = unit(m1, r1); b = unit(nullptr, r2); p.c(FxMode) = 1; p.c(Fx2Mix) = (int16_t) std::lround(b.wet * 100); if (!b.type) p.c(Fx2Mix) = 0; }
    place(p, 0, a); place(p, 1, b); float w = 0, n = 0; if (a.type) { w += a.wet; ++n; } if (b.type && mode == 1) { w += b.wet; ++n; } if (n > 0) w /= n; else { p.c(FxMode) = 0; return; }
    p.c(Wet1) = (int16_t) std::lround(100 * (x[27] ? std::min(w, .5f) : w)); p.c(Wet2) = (int16_t) std::lround(100 * (x[28] ? std::min(w, .5f) : w));
}
}

// ---- voices ----
// b: a dump with its header; sy99: wave numbers count the SY99's own list.
inline bool readVoice(const uint8_t* b, size_t n, Program& p, bool sy99, const std::map<int, PanTable>* pans = nullptr) {
    if (n < 110) return false; const int mode = b[32]; if (mode > 10 || (int) n < bulk::size(mode)) return false; Bytes copy(b, b + n); bulk::Io io { copy.data(), false }; p = Program(); p.c(Mode) = (int16_t) mode;
    p.name.clear(); for (int i = 0; i < 10; ++i) { const char c = (char) (b[33 + i] & 127); p.name += c >= 32 && c < 127 ? c : ' '; } while (!p.name.empty() && p.name.back() == ' ') p.name.pop_back(); if (p.name.empty()) p.name = "No name";
    fx77::convert(b + 43, p); bulk::controllers(io, p);
    if (mode == 10) {
        for (int k = 0; k < kDrumKeys; ++k) { const uint8_t* d = b + 98 + 8 * k; auto& x = p.drum[(size_t) k]; const int bank = std::min<int>(d[1], 1); x[DrOut1] = d[0] & 1; x[DrOut2] = d[0] >> 1 & 1; x[DrGroup] = d[0] >> 2 & 1; x[DrBank] = (int16_t) bank; x[DrWave] = (int16_t) std::clamp((d[2] & 127) * 128 + (d[3] & 127) + 1 + (bank == 0 && !sy99 ? kSy77First : 0), 1, kPresetWaves); x[DrLevel] = d[4] & 127; x[DrTune] = (int16_t) ((d[5] & 127) - 64); x[DrShift] = (int16_t) ((d[6] & 127) - 64); x[DrPan] = (int16_t) std::clamp((d[7] & 127) - 32, -32, 32); }
        return true;
    }
    const auto& m = modeInfo(mode); int at = 107 + 9 * (m.elements - 1);
    for (int e = 0; e < m.elements; ++e) {
        const int h = 98 + 9 * e; bulk::header(io, p, e, h); const int t = b[h + 7]; if (t >= 32) usePan(p, e, presetPan(t - 32)); else if (pans && pans->count(t)) usePan(p, e, pans->at(t));
        p.e(e, Send1) = p.e(e, Send2) = p.e(e, Out1); p.e(e, Send3) = p.e(e, Send4) = p.e(e, Out2); if (m.afm[e]) { bulk::afm(io, p, e, at); at += bulk::kAfm; } else { bulk::awm(io, p, e, at, sy99 ? 0 : kSy77First); at += bulk::kAwm; }
    }
    return true;
}
// A dump an SY77, TG77 or SY99 accepts. Effects are left off (the two machines number theirs differently) and pan is set to the centre table.
inline Bytes writeVoice(Program p, int slot) {
    const int mode = p.c(Mode); Bytes b((size_t) bulk::size(mode), 0); const auto len = b.size() - 8; const uint8_t head[] = { 0xF0, 0x43, 0, 0x7A, (uint8_t) (len >> 7), (uint8_t) (len & 127), 'L', 'M', ' ', ' ', '8', '1', '0', '1', 'V', 'C' }; std::copy(head, head + 16, b.begin()); b[31] = (uint8_t) slot; b[32] = (uint8_t) mode; for (int i = 0; i < 10; ++i) b[(size_t) (33 + i)] = (uint8_t) (i < (int) p.name.size() ? p.name[(size_t) i] & 127 : ' ');
    bulk::Io io { b.data(), true }; bulk::controllers(io, p);
    if (mode == 10) for (int k = 0; k < kDrumKeys; ++k) { uint8_t* d = b.data() + 98 + 8 * k; const auto& x = p.drum[(size_t) k]; const int no = std::max(0, x[DrWave] - 1 - (x[DrBank] == 0 ? kSy77First : 0)); d[0] = (uint8_t) (x[DrOut1] | x[DrOut2] << 1 | x[DrGroup] << 2); d[1] = (uint8_t) std::min<int>(x[DrBank], 1); d[2] = (uint8_t) (no >> 7); d[3] = (uint8_t) (no & 127); d[4] = (uint8_t) x[DrLevel]; d[5] = (uint8_t) (x[DrTune] + 64); d[6] = (uint8_t) (x[DrShift] + 64); d[7] = (uint8_t) (x[DrPan] + 32); }
    else { const auto& m = modeInfo(mode); int at = 107 + 9 * (m.elements - 1); for (int e = 0; e < m.elements; ++e) { bulk::header(io, p, e, 98 + 9 * e); b[(size_t) (98 + 9 * e + 7)] = 32; if (m.afm[e]) { bulk::afm(io, p, e, at); at += bulk::kAfm; } else { bulk::awm(io, p, e, at, kSy77First); at += bulk::kAwm; } } }
    int sum = 0; for (size_t i = 6; i < b.size() - 2; ++i) sum += b[i]; b[b.size() - 2] = (uint8_t) (-sum & 127); b.back() = 0xF7; return b;
}

struct Loaded { std::vector<Program> voices; std::vector<WavePtr> waves; std::string kind, waveSet; bool card = false; std::vector<std::array<float, 128>> tunings; bool empty() const { return voices.empty() && waves.empty() && tunings.empty(); } };

inline std::array<float, 128> readTuning(const uint8_t* d) { std::array<float, 128> t {}; bool any = false; for (int i = 0; i < 256; ++i) any |= d[i] != 0; if (any) for (int k = 0; k < 128; ++k) t[(size_t) k] = ((float) (d[2 * k] & 127) + (float) (d[2 * k + 1] & 127) / 128 - (float) k) * 100; return t; }
inline PanTable readPan(const uint8_t* d) { PanTable t; t.v[0] = d[0]; t.v[1] = d[1]; t.v[2] = (int16_t) (63 - std::min<int>(d[2], 63)); for (int i = 3; i < 9; ++i) t.v[(size_t) i] = d[i]; for (int i = 9; i < 16; ++i) t.v[(size_t) i] = (int16_t) (d[i] - 32); t.v[16] = d[16]; for (int i = 0; i < 10; ++i) t.name += (char) (d[17 + i] & 127); return t; }

inline void readSysex(const uint8_t* d, size_t n, Loaded& out) {
    struct Msg { const uint8_t* p; size_t n; }; std::vector<Msg> all; for (size_t i = 0; i < n; ++i) if (d[i] == 0xF0) { size_t j = i + 1; while (j < n && d[j] < 0x80) ++j; if (j < n && d[j] == 0xF7) { all.push_back({ d + i, j - i + 1 }); i = j; } else i = j > i ? j - 1 : i; }
    std::map<int, PanTable> pans; std::map<int, bool> is99; const auto is = [](const Msg& m, const char* t) { return m.n > 34 && m.p[1] == 0x43 && std::memcmp(m.p + 6, t, 10) == 0; };
    for (auto& m : all) { if (is(m, "LM  8101PN") && m.n >= 61) pans[m.p[31] & 31] = readPan(m.p + 32); if (is(m, "LM  0040VC")) is99[m.p[30] << 7 | m.p[31]] = true; if (is(m, "LM  8101MT") && m.n >= 32 + 256 + 2 && out.tunings.size() < 2) out.tunings.push_back(readTuning(m.p + 32)); }
    for (auto& m : all) if (is(m, "LM  8101VC")) { Program p; if (readVoice(m.p, m.n, p, is99.count(m.p[30] << 7 | m.p[31]) > 0, &pans)) out.voices.push_back(std::move(p)); }
    // MIDI sample dumps
    std::shared_ptr<Sample> s; int bits = 16; size_t want = 0; const auto done = [&] { if (s && s->d.size() >= 64) { s->end = std::min(s->end, (int) s->d.size()); auto w = std::make_shared<Wave>(); w->name = "MIDI " + std::to_string(out.waves.size() + 1); w->s.push_back(s); w->map.fill(0); out.waves.push_back(w); } s.reset(); };
    for (auto& m : all) {
        const uint8_t* b = m.p; if (m.n >= 21 && b[1] == 0x7E && b[3] == 1) { done(); bits = std::clamp<int>(b[6], 8, 28); const auto t = [&](int i) { return b[i] | b[i + 1] << 7 | b[i + 2] << 14; }; s = std::make_shared<Sample>(); const int ns = std::max(1, t(7)); s->rate = std::clamp(1e9f / (float) ns, 2000.f, 192000.f); s->key = 60; want = (size_t) t(10); s->loopA = t(13); const int le = t(16), type = b[19]; s->end = (int) want; s->mode = type == 0x7F || le <= s->loopA ? 0 : 1; if (s->mode) s->end = std::min((int) want, le + 1); s->d.reserve(std::min<size_t>(want, 1u << 23)); }
        else if (m.n == 127 && b[1] == 0x7E && b[3] == 2 && s) { const int per = (bits + 6) / 7; for (int i = 0; i + per <= 120 && s->d.size() < want; i += per) { uint32_t v = 0; for (int k = 0; k < per; ++k) v = v << 7 | b[5 + i + k]; const int total = per * 7; const int64_t c = (int64_t) (v >> (total - bits)) - ((int64_t) 1 << (bits - 1)); s->d.push_back((int16_t) (bits > 16 ? c >> (bits - 16) : c * (1 << (16 - bits)))); } }
    }
    done(); if (!out.voices.empty()) out.kind = "MIDI dump"; else if (!out.waves.empty()) out.kind = "MIDI sample dump"; else if (!out.tunings.empty()) out.kind = "tunings";
}

// ---- SY77 disk file: all voices of the memory. Values are 8-bit there; they are spread out to the MIDI layout first. ----
inline void readDisk(const uint8_t* d, size_t n, Loaded& out) {
    constexpr size_t tuneAt = 16 + 16 + 64 + 416, panAt = tuneAt + 5 * 272 + 176, multiAt = panAt + 64 * 27 + 320, smallAt = multiAt + 16 * 170 + 1376, largeAt = smallAt + 48 * 720 + 256, end = largeAt + 16 * 1376; if (n < end) return;
    std::map<int, PanTable> pans; for (int i = 0; i < 32; ++i) pans[i] = readPan(d + panAt + 27 * (size_t) i); int good = 0; std::vector<Program> got;
    for (int i = 0; i < 64; ++i) {
        const bool large = i >= 48; const uint8_t* s = d + (large ? largeAt + (size_t) (i - 48) * 1376 : smallAt + (size_t) i * 720); const int mode = s[0]; if (mode > 10 || (modeInfo(mode).elements == 4) != (large && mode != 10 && modeInfo(mode).elements == 4)) continue; bool text = true; for (int k = 1; k <= 10; ++k) text &= s[k] >= 32 && s[k] < 127; if (!text) continue;
        Bytes b(32, 0); b.insert(b.end(), s, s + 66); const uint8_t* q = s + 66; const auto copy = [&](int k) { b.insert(b.end(), q, q + k); q += k; }; const auto wide = [&](int k) { for (int j = 0; j < k; ++j) { b.push_back((uint8_t) (*q >> 7)); b.push_back((uint8_t) (*q & 127)); ++q; } };
        if (mode == 10) for (int k = 0; k < kDrumKeys; ++k) { copy(2); wide(1); copy(4); }
        else {
            const auto& m = modeInfo(mode); copy(9 * m.elements); q = s + 66 + (m.elements == 4 ? 36 : 18); const auto filters = [&] { for (int f = 0; f < 2; ++f) { copy(21); wide(4); } copy(3); };
            for (int e = 0; e < m.elements; ++e) if (m.afm[e]) { for (int o = 0; o < 6; ++o) { copy(19); wide(1); copy(5); wide(1); copy(6); wide(4); copy(3); } copy(1 + 12 + 8 + 5); filters(); } else { copy(1); wide(1); copy(4 + 12 + 8); filters(); copy(13); wide(4); copy(3); }
        }
        b.push_back(0); b.push_back(0xF7); Program p; if (readVoice(b.data(), b.size(), p, false, &pans)) { got.push_back(std::move(p)); ++good; }
    }
    if (good < 8) return; for (auto& p : got) out.voices.push_back(std::move(p)); for (int i = 0; i < 2; ++i) out.tunings.push_back(readTuning(d + tuneAt + 272 * (size_t) i)); out.kind = "SY77 disk";
}

// ---- wave cards ----
inline float cardPitch(uint8_t key, uint8_t n) { const float v = (float) (n & 127) * (n & 128 ? -1.f : 1.f); return key & 128 ? v - 599 : v; }    // 1024 steps an octave; -599 is 32 kHz against 48
inline void readCard(const uint8_t* raw, size_t n, Loaded& out) {
    if (n < 4096) return;
    for (int swap = 1; swap >= 0; --swap) {
        Bytes b(raw, raw + (n & ~size_t(1))); if (swap) for (size_t i = 0; i + 1 < b.size(); i += 2) std::swap(b[i], b[i + 1]); const auto u16 = [&](size_t i) { return b[i] << 8 | b[i + 1]; }; const auto u24 = [&](size_t i) { return (size_t) (b[i] << 16 | b[i + 1] << 8 | b[i + 2]); };
        const int count = u16(12); if (count < 1 || count > 255) continue; std::vector<size_t> at; bool good = true; for (int w = 0; w < count && good; ++w) { const size_t a = 32 + 4 * (size_t) w; const size_t x = 2 * ((size_t) b[a] << 24 | u24(a + 1)); good = x >= 32 && x + 1484 < b.size() && b[x + 1] >= 1 && b[x + 1] <= 128; at.push_back(x); } if (!good) continue;
        std::vector<WavePtr> got; std::map<size_t, std::shared_ptr<const Sample>> seen;
        for (size_t x : at) {
            auto w = std::make_shared<Wave>(); for (int i = 0; i < 8; ++i) { const char c = (char) (b[x + 2 + (size_t) i] & 127); w->name += c >= 32 && c < 127 ? c : ' '; } const int ns = b[x + 1]; for (int k = 0; k < 128; ++k) { const int m = b[x + 56 + (size_t) k]; w->map[(size_t) k] = (int16_t) (m < ns ? m : -1); }
            const float tune = ((float) b[x + 11] - 32) / 85.333f;
            for (int i = 0; i < ns; ++i) {
                const size_t h = x + 1482 + 114 * (size_t) i; if (h + 114 > b.size()) { w->s.push_back(nullptr); continue; } const size_t s0 = u24(h + 14), lp = u24(h + 17), le = u24(h + 21), s1 = u24(h + 25); if (s1 <= s0 || 2 * s1 + 2 > b.size() || s1 - s0 > (1u << 23)) { w->s.push_back(nullptr); continue; }
                auto s = std::make_shared<Sample>(); s->d.resize(s1 - s0 + 1); for (size_t k = 0; k < s->d.size(); ++k) s->d[k] = (int16_t) u16(2 * (s0 + k)); s->mode = b[h + 1] & 3; s->gain = dbGain(-.4f * (float) std::min<int>(b[h], 127)); s->key = (float) (b[h + 2] & 127) - tune; s->rate = 48000 * std::exp2(cardPitch(b[h + 2], b[h + 3]) / 1024); s->loopA = lp >= s0 && lp < s1 ? (int) (lp - s0) : 0; s->end = s->loops() && le > lp && le <= s1 ? (int) (le - s0 + 1) : (int) s->d.size(); w->s.push_back(s);
            }
            bool any = false; for (auto& s : w->s) any |= s != nullptr; if (any) got.push_back(w);
        }
        if (got.empty()) continue; for (int i = 0; i < 10; ++i) { const char c = (char) (b[14 + (size_t) i] & 127); if (c >= 32 && c < 127) out.waveSet += c; } out.waves = got; out.card = true; out.kind = "wave card"; return;
    }
}
inline void readTx16w(const uint8_t* d, size_t n, Loaded& out) {
    if (n < 40 || std::memcmp(d, "LM8953", 6) != 0) return; const int fmt = d[22], rate = d[23]; const auto len = [&](int i) { return d[i] | d[i + 1] << 8 | (d[i + 2] & 1) << 16; }; const int a = len(24), l = len(27); auto s = std::make_shared<Sample>(); s->rate = rate == 2 ? 50000.f : rate == 3 ? 16667.f : 33333.f; s->key = 60;
    for (size_t i = 32; i + 2 < n; i += 3) { const int x = d[i] << 4 | (d[i + 1] & 15), y = d[i + 2] << 4 | d[i + 1] >> 4; s->d.push_back((int16_t) (x << 4)); s->d.push_back((int16_t) (y << 4)); } if (s->d.size() < 32) return;
    const int total = std::min(a + l, (int) s->d.size()); s->end = total > 16 ? total : (int) s->d.size(); s->mode = fmt == 0x49 && l > 8 && a + l <= (int) s->d.size() ? 1 : 0; s->loopA = s->mode ? a : 0; auto w = std::make_shared<Wave>(); w->name = "TX16W"; w->s.push_back(s); w->map.fill(0); out.waves.push_back(w); out.kind = "TX16W wave";
}
// Looks at the contents, not the file's name.
inline Loaded readAny(const uint8_t* d, size_t n) {
    Loaded r; if (n < 16) return r; if (std::memcmp(d, "LM8953", 6) == 0) { readTx16w(d, n, r); return r; }
    size_t f0 = 0; while (f0 < std::min<size_t>(n, 4096) && d[f0] != 0xF0) ++f0; if (f0 < std::min<size_t>(n, 4096) && f0 + 1 < n && (d[f0 + 1] == 0x43 || d[f0 + 1] == 0x7E)) { readSysex(d, n, r); if (!r.empty()) return r; }
    readCard(d, n, r); if (!r.empty()) return r; readDisk(d, n, r); if (!r.empty()) return r; readSysex(d, n, r); return r;
}
} // namespace kg
