// The two effect units: 63 types with up to ten parameters each. Names, parameters and their ranges follow the owner's manual;
// how each effect is made inside is our own, since the effect chips' programs were never published.
#pragma once
#include "Voice.h"

namespace kg {
struct FxParam { const char* name; float lo, hi; bool log; const char* unit; };
struct FxType { const char* name; std::vector<FxParam> p; };
namespace fxp {
inline const FxParam RT { "Reverb time", .3f, 30, true, "s" }, HI { "High decay", .1f, 1, false, "" }, DF { "Diffusion", 0, 10, false, "" }, HP { "HPF", 28, 1000, true, "Hz" }, LP { "LPF", 1000, 18000, true, "Hz" }, NO { "-", 0, 1, false, "" };
inline const FxParam LG { "Low gain", -12, 12, false, "dB" }, MG { "Mid gain", -12, 12, false, "dB" }, HG { "High gain", -12, 12, false, "dB" }, LF { "Low freq", 32, 2000, true, "Hz" }, MF { "Mid freq", 315, 6300, true, "Hz" }, HF { "High freq", 500, 16000, true, "Hz" };
inline const FxParam FQ { "Mod freq", .05f, 40, true, "Hz" }, DP { "Mod depth", 0, 100, false, "%" }, PM { "PM depth", 0, 100, false, "%" }, AM { "AM depth", 0, 100, false, "%" }, FBG { "Feedback", -99, 99, false, "%" };
inline FxParam ms(const char* n, float hi, float lo = .1f) { return { n, lo, hi, true, "ms" }; }
inline FxParam pc(const char* n) { return { n, 0, 100, false, "%" }; }
inline FxParam li(const char* n, float a, float b, const char* u = "") { return { n, a, b, false, u }; }
}
inline const std::array<FxType, 64>& fxTypes() {
    using namespace fxp; using V = std::vector<FxParam>;
    static const std::array<FxType, 64> t = [] {
        std::array<FxType, 64> a; a[0] = { "Off", {} };
        const V rev { RT, HI, DF, ms("Init delay", 200), ms("Rev delay", 200), li("Density", 0, 4), pc("ER/Rev bal"), LG, HG, LP };
        const V room { RT, HI, DF, ms("Init delay", 200), li("Width", .5f, 30.2f, "m"), li("Height", .5f, 30.2f, "m"), li("Depth", .5f, 30.2f, "m"), li("Wall vary", 0, 30), HP, LP };
        const V er { li("Type", 0, 5), li("Room size", .1f, 20), li("Liveness", 0, 10), DF, ms("Init delay", 400), li("ER number", 1, 19), ms("FB delay", 800), FBG, HP, LP };
        V gate = er; gate[0] = li("Type", 0, 1);
        const V eq { LF, LG, MF, MG, HF, HG }; const auto with = [](V a1, const V& b) { a1.insert(a1.end(), b.begin(), b.end()); return a1; };
        const char* names[] = { "Rev Hall", "Rev Room 1", "Rev Room 2", "Rev Room 3", "Rev Stage 1", "Rev Stage 2", "Rev Plate" }; for (int i = 0; i < 7; ++i) a[(size_t) i + 1] = { names[i], rev };
        const char* rooms[] = { "White Room", "Tunnel", "Canyon", "Basement" }; for (int i = 0; i < 4; ++i) a[(size_t) i + 8] = { rooms[i], room };
        a[12] = { "Early Ref 1", er }; a[13] = { "Early Ref 2", er }; a[14] = { "Gate Reverb", gate }; a[15] = { "Reverse Gate", gate };
        const float D = 1360; a[16] = { "Delay L,R", { ms("L delay", D), ms("R delay", D), NO, ms("FB1 delay", D), ms("FB2 delay", D), FBG, li("FB1 high", .1f, 1), li("FB2 high", .1f, 1), HP, LP } };
        a[17] = { "Delay L,C,R", { ms("L delay", D), ms("R delay", D), ms("C delay", D), ms("FB1 delay", D), ms("FB2 delay", D), FBG, li("FB1 high", .1f, 1), li("FB2 high", .1f, 1), HP, LP } };
        a[18] = { "Stereo Echo", { ms("L init dly", 680), ms("L FB delay", 680), li("L feedback", -99, 99, "%"), ms("R init dly", 680), ms("R FB delay", 680), li("R feedback", -99, 99, "%"), li("L high", .1f, 1), li("R high", .1f, 1), HP, LP } };
        const FxParam pit = li("Pitch", -24, 24, "st"), fin = li("Fine", -100, 100, "ct");
        a[19] = { "Pitch Change 1", { li("1 Pitch", -24, 24, "st"), li("1 Fine", -100, 100, "ct"), ms("1 Delay", 650), li("1 Feedbk", -99, 99, "%"), pc("1 Level"), li("2 Pitch", -24, 24, "st"), li("2 Fine", -100, 100, "ct"), ms("2 Delay", 650), li("2 Feedbk", -99, 99, "%"), pc("2 Level") } };
        a[20] = { "Pitch Change 2", { li("L Pitch", -24, 24, "st"), li("L Fine", -100, 100, "ct"), ms("L Delay", 650), li("L Feedbk", -99, 99, "%"), li("R Pitch", -24, 24, "st"), li("R Fine", -100, 100, "ct"), ms("R Delay", 650), li("R Feedbk", -99, 99, "%") } };
        a[21] = { "Pitch Change 3", { li("1 Pitch", -24, 24, "st"), li("1 Fine", -100, 100, "ct"), ms("1 Delay", 1300), li("2 Pitch", -24, 24, "st"), li("2 Fine", -100, 100, "ct"), ms("2 Delay", 1300), li("3 Pitch", -24, 24, "st"), li("3 Fine", -100, 100, "ct"), ms("3 Delay", 1300) } }; (void) pit; (void) fin;
        const FxParam xh { "HPF", 500, 16000, true, "Hz" }; a[22] = { "Aural Exciter", { xh, pc("Enhance"), pc("Mix level"), ms("Delay", 650) } };
        const V eg { ms("Attack", 22000, 2), pc("Attack lvl"), ms("Release", 22000, 2), li("EG target", 0, 1), LG, HG };
        a[23] = { "EG Flange", with(eg, { FQ, DP, ms("Mod delay", 100), FBG }) }; a[24] = { "EG Chorus", with(eg, { FQ, PM, AM }) }; a[25] = { "EG Symphonic", with(eg, { FQ, DP }) }; a[26] = { "EG Phasing", with(eg, { FQ, DP, ms("Mod delay", 5) }) };
        a[27] = { "Rotary SP", { { "Mid speed", .05f, 40, true, "Hz" }, DP, ms("Transition", 22000, 2), { "L diff", .05f, 5.8f, true, "Hz" }, { "M diff", .05f, 5.8f, true, "Hz" }, { "H diff", .05f, 5.8f, true, "Hz" }, li("Speed L/M/H", 0, 2), LG, HG } };
        a[28] = { "Ring Mod", { PM, { "PM freq", .05f, 40, true, "Hz" }, AM, { "AM freq", .05f, 4000, true, "Hz" }, LG, HG } };
        a[29] = { "Dyna Filter Wah", { { "Frequency", 125, 14000, true, "Hz" }, li("Q 1", 1, 5), li("Gain 1", 0, 12, "dB"), li("Q 2", .1f, .7f) } };
        const FxParam bal = pc("ER/Rev bal"), rm = pc("Reverb mix");
        a[30] = { "Echo>Reverb", { ms("L delay", 320), li("L feedback", -99, 99, "%"), ms("R delay", 320), li("R feedback", -99, 99, "%"), RT, HI, bal, rm, HP, LP } };
        a[31] = { "Delay>Reverb", { ms("L delay", 640), ms("R delay", 640), FBG, li("FB high", .1f, 1), RT, HI, bal, rm, HP, LP } };
        a[32] = { "Flange>Rev", { FQ, DP, ms("Mod delay", 100), FBG, RT, HI, ms("Init delay", 200), rm, HP, LP } }; a[33] = { "Chorus>Rev", { FQ, PM, AM, NO, RT, HI, ms("Init delay", 200), rm, HP, LP } };
        a[34] = { "Symphonic>Rev", { FQ, DP, NO, NO, RT, HI, ms("Init delay", 200), rm, HP, LP } }; a[35] = { "Phaser>Rev", { FQ, DP, ms("Mod delay", 5), NO, RT, HI, ms("Init delay", 200), rm, HP, LP } };
        a[36] = { "Exciter>Rev", { xh, pc("Enhance"), pc("Mix level"), RT, HI, DF, ms("Init delay", 400), rm, HP, LP } };
        const V dist { pc("Distortion"), MF, MG, li("Treble", -12, 12, "dB") }; a[37] = { "Dist>Rev", with(dist, { RT, HI, ms("Init delay", 400), rm, HP, LP }) };
        a[38] = { "Dist>Delay", with(dist, { ms("L delay", D), ms("R delay", D), FBG, pc("Delay mix"), HP, LP }) }; a[39] = { "Dist>Echo", with(dist, { ms("L delay", 680), ms("R delay", 680), FBG, pc("Echo mix"), HP, LP }) };
        a[40] = { "EQ>Rev Hall", with(eq, { RT, ms("Init delay", 400), bal, rm }) }; a[41] = { "EQ>Rev Room", a[40].p }; a[42] = { "EQ>Delay", with(eq, { ms("L delay", D), ms("R delay", D), FBG, pc("Mix") }) }; a[43] = { "EQ>Echo", with(eq, { ms("L delay", 680), ms("R delay", 680), FBG, pc("Mix") }) };
        a[44] = { "EQ>Flange", with(eq, { FQ, DP, FBG, pc("Mix") }) }; a[45] = { "EQ>Chorus", with(eq, { FQ, PM, AM, pc("Mix") }) }; a[46] = { "EQ>Symphonic", with(eq, { FQ, DP, NO, pc("Mix") }) }; a[47] = { "EQ>Phaser", with(eq, { FQ, DP, ms("Mod delay", 5), pc("Mix") }) };
        const V dl { ms("L delay", 800), ms("R delay", 800), ms("FB1 delay", 800), ms("FB2 delay", 800), li("Delay fb", -99, 99, "%"), pc("Delay mix") };
        a[48] = { "Flange>Delay", with({ FQ, DP, ms("Mod delay", 100), FBG }, dl) }; a[49] = { "Chorus>Delay", with({ FQ, PM, AM, NO }, dl) }; a[50] = { "Symph>Delay", with({ FQ, DP, NO, NO }, dl) }; a[51] = { "Phaser>Delay", with({ FQ, DP, ms("Mod delay", 5), NO }, dl) };
        a[52] = { "Hall & Plate", { RT, HI, DF, ms("Init delay", 200), LP, { "2 Rev time", .3f, 30, true, "s" }, { "2 High", .1f, 1, false, "" }, { "2 Diffuse", 0, 10, false, "" }, ms("2 Init dly", 200), { "2 LPF", 1000, 18000, true, "Hz" } } };
        a[53] = { "Echo & Rev", { ms("L delay", 320), ms("R delay", 320), FBG, RT, HI, DF, ms("Init delay", 100), bal, HP, LP } }; a[54] = { "Delay & Rev", { ms("L delay", 640), ms("R delay", 640), FBG, RT, HI, DF, ms("Init delay", 100), bal, HP, LP } };
        const FxParam f2 { "2 Mod freq", .05f, 40, true, "Hz" }, d2 = pc("2 Depth"), p2 = pc("2 PM depth"), a2 = pc("2 AM depth");
        a[55] = { "Flange & Chorus", { FQ, DP, ms("Mod delay", 100), FBG, NO, f2, p2, a2 } }; a[56] = { "Flange & Symph", { FQ, DP, ms("Mod delay", 100), FBG, NO, f2, d2 } }; a[57] = { "Symph & Chorus", { FQ, DP, NO, NO, NO, f2, p2, a2 } };
        const V rv { RT, HI, DF, ms("Init delay", 200), HP, LP }; a[58] = { "Flange & Rev", with({ FQ, DP, ms("Mod delay", 100), FBG }, rv) }; a[59] = { "Chorus & Rev", with({ FQ, PM, AM, NO }, rv) }; a[60] = { "Symph & Rev", with({ FQ, DP, NO, NO }, rv) };
        a[61] = { "Flange & Delay", with({ FQ, DP, ms("Mod delay", 100), FBG }, { ms("L delay", 800), ms("R delay", 800), li("Delay fb", -99, 99, "%"), li("FB high", .1f, 1), HP, LP }) };
        a[62] = { "Chorus & Delay", with({ FQ, PM, AM, NO }, { ms("L delay", 800), ms("R delay", 800), li("Delay fb", -99, 99, "%"), li("FB high", .1f, 1), HP, LP }) }; a[63] = { "Symph & Delay", with({ FQ, DP, NO, NO }, { ms("L delay", 800), ms("R delay", 800), li("Delay fb", -99, 99, "%"), li("FB high", .1f, 1), HP, LP }) };
        for (auto& x : a) x.p.resize(10, NO); return a;
    }();
    return t;
}
inline float fxValue(int type, int i, float norm) { const auto& p = fxTypes()[(size_t) std::clamp(type, 0, 63)].p[(size_t) i]; const float x = std::clamp(norm, 0.f, 10000.f) / 10000; return p.log ? p.lo * std::pow(p.hi / p.lo, x) : p.lo + (p.hi - p.lo) * x; }
inline int fxNorm(int type, int i, float v) { const auto& p = fxTypes()[(size_t) std::clamp(type, 0, 63)].p[(size_t) i]; v = std::clamp(v, p.lo, p.hi); return (int) std::lround(10000 * (p.log ? std::log(v / p.lo) / std::log(p.hi / p.lo) : (v - p.lo) / (p.hi - p.lo))); }
inline std::string fxText(int type, int i, float norm) {
    const auto& p = fxTypes()[(size_t) std::clamp(type, 0, 63)].p[(size_t) i]; if (p.name[0] == '-') return "-"; const float v = fxValue(type, i, norm); if (std::string(p.name) == "HPF" && p.lo < 30 && v < 32) return "Thru"; if (std::string(p.name).find("LPF") != std::string::npos && v > 16500) return "Thru";
    if (std::string(p.name) == "Type") { static const char* er[] = { "S-Hall", "L-Hall", "Random", "Reverse", "Plate", "Spring" }; return type >= 14 ? (v < .5f ? "A" : "B") : er[(int) std::lround(v)]; }
    char b[24]; const float a = std::abs(v); if (a >= 10000 && p.unit[0]) std::snprintf(b, sizeof b, "%.1fk%s", v / 1000, p.unit); else std::snprintf(b, sizeof b, a < 10 && p.hi - p.lo < 100 ? "%.2f%s" : a < 100 ? "%.1f%s" : "%.0f%s", v, p.unit); return b;
}
// Good starting values for a type, in the 0..10000 scale.
inline std::array<int, 10> fxDefaults(int type) {
    std::array<int, 10> r {}; const auto& t = fxTypes()[(size_t) std::clamp(type, 0, 63)];
    for (int i = 0; i < 10; ++i) {
        const std::string n = t.p[(size_t) i].name; const auto has = [&](const char* s) { return n.find(s) != std::string::npos; }; float v = (t.p[(size_t) i].lo + t.p[(size_t) i].hi) / 2;
        if (has("Reverb time") || has("Rev time")) v = type == 1 ? 2.6f : type == 10 ? 6.f : type == 9 ? 4.f : 1.8f; else if (has("Init d")) v = 20; else if (has("Rev delay")) v = 12; else if (has("HPF")) v = t.p[(size_t) i].lo > 400 ? 3000.f : 28.f; else if (has("LPF")) v = 9000;
        else if (has("gain") || has("Treble")) v = 0; else if (has("High decay") || has("2 High")) v = .6f; else if (has("Diff")) v = 8; else if (has("mix") || has("Mix")) v = 40; else if (has("ER/Rev")) v = 70;
        else if (has("Mod freq") || has("PM freq")) v = .7f; else if (has("depth") || has("Depth")) v = 45; else if (has("Mod delay")) v = t.p[(size_t) i].hi > 50 ? 2.5f : .8f; else if (has("eedb") || has(" fb")) v = has("Pitch") ? 0.f : 35.f;
        else if (has("L delay") || has("L init")) v = 250; else if (has("R delay") || has("R init")) v = 330; else if (has("C delay")) v = 170; else if (has("FB1") || has("L FB")) v = 330; else if (has("FB2") || has("R FB")) v = 440; if (has("high")) v = .7f;
        else if (has(" Delay") || n == "Delay") v = 25; else if (has("Pitch")) v = has("2") || has("R") ? -.0f : 0; else if (has("Fine")) v = has("2") || has("R") ? -8.f : 8.f; else if (has("Attack") && !has("lvl")) v = 30; else if (has("Release")) v = 300; else if (has("Mid speed")) v = 5.8f; else if (has("Trans")) v = 1200; else if (has("AM freq")) v = 180;
        else if (has("Speed L")) v = 1; else if (has("Type")) v = 0; else if (has("Level")) v = 80; else if (has("Enhance")) v = 50; else if (n == "Frequency") v = 700; else if (has("Q 1")) v = 3; else if (has("Distortion")) v = 50; else if (has("FB delay") && type >= 12 && type <= 15) v = 100;
        if (type >= 12 && type <= 15 && has("eedb")) v = 0; if (type == 20 || type == 19) if (has("eedb") || has("Feedbk")) v = 0;
        r[(size_t) i] = fxNorm(type, i, v);
    }
    return r;
}

// ---- building blocks, all on blocks of kTick samples ----
struct Line {
    std::vector<float> d; int w = 0; void size(int n) { int s = 1; while (s < n + 8) s <<= 1; d.assign((size_t) s, 0.f); w = 0; } void clear() { std::fill(d.begin(), d.end(), 0.f); }
    void put(float x) { d[(size_t) w] = x; w = (w + 1) & ((int) d.size() - 1); }
    float at(int n) const { return d[(size_t) ((w - 1 - n) & ((int) d.size() - 1))]; }
    float at(float n) const { const int i = (int) n; const float f = n - (float) i, a = at(i); return a + f * (at(i + 1) - a); }
};
struct OnePole { float z = 0; float lp(float x, float c) { z += c * (x - z); return z; } };
inline float poleOf(float hz) { return 1 - std::exp(-2 * kPi * std::min(hz, 20000.f) / (float) kRate); }
struct Bell { float a = 0, b = 0; float run(float x, float g, float k, float gain) { const float d = 1 / (1 + g * (g + k)), hp = (x - (g + k) * a - b) * d, bp = g * hp + a, lp = g * bp + b; a = g * hp + bp; b = g * bp + lp; return x + (gain - 1) * k * bp; } };
struct Smooth { float v = 0; bool set = false; float to(float x, float c = .02f) { if (!set) { v = x; set = true; } return v += c * (x - v); } };

struct Reverb {
    Line pre, line[8], ap[4]; OnePole damp[8], dc[2]; float len[8] {}, lfo = 0; std::array<int, 12> tap {};
    void prepare() { pre.size(30000); for (auto& l : line) l.size(12000); static const int a[4] = { 223, 367, 491, 613 }; for (int i = 0; i < 4; ++i) ap[i].size(a[i] + 4); }
    void clear() { pre.clear(); for (auto& l : line) l.clear(); for (auto& l : ap) l.clear(); for (auto& d : damp) d.z = 0; }
    struct Set { float rt = 2, high = .5f, diff = 8, init = 20, late = 10, size = 1, balance = .7f, vary = 0; float w = 0, h = 0, d = 0; };
    void run(const float* inL, const float* inR, float* L, float* R, int n, const Set& s) {
        static const float base[8] = { 1423, 1777, 2039, 2393, 2687, 3067, 3461, 3853 }; float g[8], c[8]; static const int apl[4] = { 223, 367, 491, 613 }; static const float er[6] = { .19f, .33f, .47f, .62f, .79f, 1 };
        for (int i = 0; i < 8; ++i) {
            float t = base[i] * s.size; if (s.w > 0) { const float m[3] = { s.w, s.h, s.d }; t = std::clamp(m[i % 3] * (float) kRate / 170 * (1 + .13f * (float) (i / 3)) + 200, 300.f, 11000.f); } t = std::min(t, 11000.f);
            len[i] += .002f * (t - len[i]); if (len[i] < 100) len[i] = t; g[i] = std::pow(.001f, len[i] / (float) kRate / std::max(.05f, s.rt)); const float hf = std::pow(.001f, len[i] / (float) kRate / std::max(.05f, s.rt * s.high)); const float q = std::min(.98f, hf / g[i]); c[i] = std::max(.03f, 2 * q / (1 + q));
        }
        const float ag = s.diff * .068f; const int p0 = (int) (s.init * .048f * 1000 / 1000 * 1) + 1, i0 = std::clamp((int) (s.init * (float) kRate / 1000), 1, 20000), l0 = std::clamp(i0 + (int) (s.late * (float) kRate / 1000), 1, 29000); (void) p0; lfo += .6f * (float) n / (float) kRate; if (lfo > 1) lfo -= 1; const float wob = 6 * std::sin(2 * kPi * lfo);
        const float eg = std::min(1.f, 2 * (1 - s.balance)), lg = std::min(1.f, 2 * s.balance);
        for (int k = 0; k < n; ++k) {
            pre.put((inL[k] + inR[k]) * .5f); float x = pre.at(l0), eL = 0, eR = 0; const float span = 2600 * s.size + 40 * s.vary; for (int i = 0; i < 6; ++i) { const float e = pre.at(std::min(29900, i0 + (int) (span * er[i]))) * (1 - .12f * (float) i); (i & 1 ? eR : eL) += e; }
            for (int i = 0; i < 4; ++i) { const float z = ap[i].at(apl[i]); const float y = z - ag * x; ap[i].put(x + ag * y); x = y; }
            float y[8], sum = 0; for (int i = 0; i < 8; ++i) { const float o = line[i].at(len[i] + (i & 1 ? wob : -wob)); y[i] = damp[i].lp(o, c[i]) * g[i]; }
            float h[8]; for (int i = 0; i < 4; ++i) { h[i] = y[i] + y[i + 4]; h[i + 4] = y[i] - y[i + 4]; } for (int j = 0; j < 8; j += 4) { const float a = h[j] + h[j + 2], b = h[j + 1] + h[j + 3], d = h[j] - h[j + 2], e = h[j + 1] - h[j + 3]; y[j] = a + b; y[j + 1] = a - b; y[j + 2] = d + e; y[j + 3] = d - e; }
            (void) sum; for (int i = 0; i < 8; ++i) line[i].put(y[i] * .353553f + (i & 1 ? -x : x) * .5f);
            L[k] = eL * .5f * eg + lg * .6f * (y[0] + y[2] - y[5]) * .353553f; R[k] = eR * .5f * eg + lg * .6f * (y[1] + y[3] - y[4]) * .353553f;
        }
    }
};

class FxUnit {
public:
    void prepare() { for (auto& d : dl) d.size(70000); for (auto& m : mod) m.size(6000); for (auto& r : rev) r.prepare(); clear(); }
    void clear() { for (auto& d : dl) d.clear(); for (auto& m : mod) m.clear(); for (auto& r : rev) r.clear(); for (auto& e : eq) e = Bell(); for (auto& o : pole) o.z = 0; for (auto& a : ph) a = 0; follow = 0; rot[0] = rot[1] = 0; for (auto& s : sm) s.set = false; }
    static bool dual(int t) { return t >= 52; }
    // a, b: the two inputs. Adds nothing; L and R are replaced. Level 2 is the second effect of a dual type.
    void run(int type, const float* norm, float l1, float l2, const float* a, const float* b, float* L, float* R) {
        type = std::clamp(type, 1, 63); if (type != last) { if (last) clear(); last = type; std::fill(shown.begin(), shown.end(), -1.f); }
        for (int i = 0; i < 10; ++i) if (norm[i] != shown[(size_t) i]) { shown[(size_t) i] = norm[i]; v[i] = fxValue(type, i, norm[i]); } n = kTick;
        std::copy(a, a + n, x); std::copy(b, b + n, y); go(type);
        const bool d = dual(type); for (int i = 0; i < n; ++i) { L[i] = d ? x[i] * l1 + x2[i] * l2 : x[i] * l1; R[i] = d ? y[i] * l1 + y2[i] * l2 : y[i] * l1; }
    }
private:
    int last = 0, n = kTick; std::array<float, 10> shown {}; float v[10] {}, x[kTick] {}, y[kTick] {}, x2[kTick] {}, y2[kTick] {}, t1[kTick] {}, t2[kTick] {};
    Line dl[2], mod[4]; Reverb rev[2]; Bell eq[8]; OnePole pole[12]; float ph[12] {}, follow = 0, apz[2][8] {}, rot[2] {}; Smooth sm[8];
    float ms(float t) const { return std::clamp(t * (float) kRate / 1000, 1.f, 66000.f); }

    void cut(float hp, float lp) { const float h = poleOf(hp), l = poleOf(lp); if (hp > 32) for (int i = 0; i < n; ++i) { x[i] -= pole[0].lp(x[i], h); y[i] -= pole[1].lp(y[i], h); } if (lp < 16500) for (int i = 0; i < n; ++i) { x[i] = pole[2].lp(x[i], l); y[i] = pole[3].lp(y[i], l); } }
    void shelf(float low, float high, float lf = 320, float hf = 3200) { const float a = dbGain(low) - 1, b = dbGain(high) - 1, l = poleOf(lf), h = poleOf(hf); if (a == 0 && b == 0) return; for (int i = 0; i < n; ++i) { x[i] += a * pole[4].lp(x[i], l) + b * (x[i] - pole[6].lp(x[i], h)); y[i] += a * pole[5].lp(y[i], l) + b * (y[i] - pole[7].lp(y[i], h)); } }
    void equal(int p) { shelf(v[p + 1], v[p + 5], v[p], v[p + 4]); mid(v[p + 2], v[p + 3]); }
    void mid(float hz, float db) { const float g = std::tan(kPi * hz / (float) kRate), k = 1.2f, a = dbGain(db); if (db == 0) return; for (int i = 0; i < n; ++i) { x[i] = eq[0].run(x[i], g, k, a); y[i] = eq[1].run(y[i], g, k, a); } }
    void reverb(Reverb& r, Reverb::Set s, float mix, float* L, float* R) { r.run(L, R, t1, t2, n, s); for (int i = 0; i < n; ++i) { L[i] += mix * (t1[i] - L[i]); R[i] += mix * (t2[i] - R[i]); } }
    // Two delays with a common or own feedback path. mix 1: only the echoes.
    void delay(float dL, float dR, float dC, float f1, float f2, float g1, float g2, float hi1, float hi2, float mix, float* L, float* R) {
        const float a = sm[0].to(ms(dL)), b = sm[1].to(ms(dR)), c = dC > 0 ? sm[2].to(ms(dC)) : 0, p = sm[3].to(ms(f1)), q = sm[4].to(ms(f2)); const float c1 = std::clamp(hi1 * hi1, .02f, 1.f), c2 = std::clamp(hi2 * hi2, .02f, 1.f);
        for (int i = 0; i < n; ++i) { const float u = dl[0].at(a), w = dl[1].at(b), m = c > 0 ? .7f * (dl[0].at(c) + dl[1].at(c)) * .5f : 0; dl[0].put(L[i] + g1 * pole[8].lp(dl[0].at(p), c1)); dl[1].put(R[i] + g2 * pole[9].lp(dl[1].at(q), c2)); L[i] += mix * (u + m - L[i]); R[i] += mix * (w + m - R[i]); }
    }
    enum Kind { Flange, Chorus, Symphonic, Phase };
    void moving(Kind k, float hz, float depth, float third, float fb, float* L, float* R, float mix, int bank) {          // bank 0 or 1: its own memory
        depth /= 100; fb = std::clamp(fb / 100, -.97f, .97f); Line* m = mod + bank * 2; float* p = ph + bank * 6; const float step = hz / (float) kRate; hz = std::max(hz, .01f);
        const float swing = k == Flange ? std::min(depth * .0035f, .35f / hz) : std::min(depth * (k == Chorus ? .004f : .005f), .004f / std::max(.3f, hz) + .0006f) , base = k == Flange ? third / 1000 : .009f;
        for (int i = 0; i < n; ++i) {
            p[0] += step; if (p[0] >= 1) p[0] -= 1; const float a = std::sin(2 * kPi * p[0]), b = std::cos(2 * kPi * p[0]); const float xl = L[i], xr = R[i]; float yl, yr;
            if (k == Phase) {
                const float sw[2] = { a, b }; float o[2] = { xl + fb * p[2], xr + fb * p[3] }; for (int c = 0; c < 2; ++c) { const float f = 250 * std::exp2(2.2f + 2.2f * depth * sw[c]) / (.4f + third), g = (std::tan(kPi * std::min(f, 18000.f) / (float) kRate) - 1) / (std::tan(kPi * std::min(f, 18000.f) / (float) kRate) + 1); for (int s = 0; s < 4; ++s) { float& z = apz[c][s + 4 * bank]; const float in = o[c], q = g * in + z; z = in - g * q; o[c] = q; } }
                p[2] = o[0]; p[3] = o[1]; yl = .5f * (xl + o[0]); yr = .5f * (xr + o[1]);
            } else if (k == Symphonic) {
                p[1] += step * 1.37f; if (p[1] >= 1) p[1] -= 1; const float c = std::sin(2 * kPi * p[1]), d = std::cos(2 * kPi * p[1]); m[0].put(xl); m[1].put(xr); const auto at = [&](Line& l, float ofs, float s) { return l.at((base + ofs + swing * s) * (float) kRate); };
                yl = .42f * (at(m[0], 0, a) + at(m[0], .004f, c) + at(m[1], .007f, -b)); yr = .42f * (at(m[1], 0, -a) + at(m[1], .0035f, d) + at(m[0], .0075f, b));
            } else {
                const float u = m[0].at(std::max(1.f, (base + swing * (1 + a)) * (float) kRate)), w = m[1].at(std::max(1.f, (base + swing * (1 + (k == Chorus ? -a : b))) * (float) kRate)); m[0].put(xl + fb * u); m[1].put(xr + fb * w);
                if (k == Chorus) { const float am = third / 100 * .5f; yl = .7f * (xl + u) * (1 - am * (1 + b)); yr = .7f * (xr + w) * (1 - am * (1 - b)); } else { yl = .7f * (xl + u); yr = .7f * (xr + w); }
            }
            L[i] += mix * (yl - L[i]); R[i] += mix * (yr - R[i]);
        }
    }
    void excite(float hz, float amount, float mix) { const float c = poleOf(hz); for (int i = 0; i < n; ++i) { const float a = x[i] - pole[10].lp(x[i], c), b = y[i] - pole[11].lp(y[i], c); const float g = 1 + amount * .12f; x[i] += mix * .01f * (std::tanh(a * g) + .5f * a * std::abs(std::tanh(a * g))); y[i] += mix * .01f * (std::tanh(b * g) + .5f * b * std::abs(std::tanh(b * g))); } }
    void distort() { const float g = std::exp2(v[0] / 14), c = poleOf(9000), out = .5f / std::pow(g, .2f); for (int i = 0; i < n; ++i) { const float m = (x[i] + y[i]) * .5f * g + .08f; const float z = pole[10].lp(m > 0 ? std::tanh(m) : std::tanh(m * .8f) * 1.05f, c); const float r = (z - pole[11].lp(z, poleOf(18))) * out; x[i] = y[i] = r; } mid(v[1], v[2]); shelf(0, v[3]); }
    void shift(int w, float semis, float cents, float d, float fb, const float* in, float* out, float level, float& phase) {      // two crossfading read heads
        constexpr float win = 2400; const float r = std::exp2((semis + cents / 100) / 12), step = (1 - r) / win; const float base = ms(d);
        for (int i = 0; i < n; ++i) { phase += step; phase -= std::floor(phase); const float q = phase < .5f ? phase + .5f : phase - .5f, g = 1 - std::abs(2 * phase - 1), y0 = dl[w].at(base + phase * win) * g + dl[w].at(base + q * win) * (1 - g); t1[i] = y0; out[i] += y0 * level; if (in) dl[w].put(in[i] + fb * y0); }
    }
    void early(bool gate, bool reverse) {
        const int kind = (int) std::lround(v[0]), count = (int) std::lround(v[5]); float at[2][19], g[2][19]; make::Rng r { (uint32_t) (kind * 77 + 5 + (gate ? 900 : 0)) }; const float span = ms(v[1] * 24); const bool back = reverse || (!gate && kind == 3);
        for (int c = 0; c < 2; ++c) for (int i = 0; i < count; ++i) { float u = ((float) i + .5f + .45f * r()) / (float) count; if (kind == 1) u *= 1.3f; if (kind == 5) u = std::sqrt(u); at[c][i] = ms(v[4]) + u * span; const float e = std::exp(-(gate ? .25f : 2.6f - .24f * v[2]) * u); g[c][i] = (back ? u * u : e) * (r() > 0 ? 1.f : -1.f) / std::sqrt((float) count) * 1.4f; }
        const float fbd = ms(v[6]), fb = v[7] / 100, ag = v[3] * .06f;
        for (int i = 0; i < n; ++i) { const float in = (x[i] + y[i]) * .5f; float s = in; for (int k = 0; k < 2; ++k) { const int len = k ? 389 : 241; const float z = mod[k].at(len), o = z - ag * s; mod[k].put(s + ag * o); s = o; } dl[0].put(s + fb * dl[0].at(fbd)); float o[2] = { 0, 0 }; for (int c = 0; c < 2; ++c) for (int k = 0; k < count; ++k) o[c] += dl[0].at((int) at[c][k]) * g[c][k]; x[i] = o[0]; y[i] = o[1]; }
        cut(v[8], v[9]);
    }
    float envelope() { float p = 0; for (int i = 0; i < n; ++i) p = std::max(p, std::abs(x[i]) + std::abs(y[i])); const float t = std::min(1.f, p * 4); const float s = (float) kTick / (float) kRate * 1000; follow += (t > follow ? 1 - std::exp(-s / v[0]) : 1 - std::exp(-s / v[2])) * (t - follow); return follow * v[1] / 100; }

    void go(int t) {
        Reverb::Set r; const float z = 1;
        const auto base = [&](int rt, int hi, int init) { r.rt = v[rt]; r.high = v[hi]; r.init = v[init]; };
        switch (t) {
            case 1: case 2: case 3: case 4: case 5: case 6: case 7: {
                static const float size[8] = { 1, 1.35f, .55f, .7f, .85f, 1.05f, 1.2f, .8f }; base(0, 1, 3); r.diff = v[2]; r.late = v[4]; r.size = size[t] * (1.1f - .05f * v[5]); r.balance = v[6] / 100; r.vary = t == 7 ? 0 : 4; reverb(rev[0], r, 1, x, y); shelf(v[7], v[8]); cut(20, v[9]); break; }
            case 8: case 9: case 10: case 11: { static const float k[4] = { 1, 2, 3, 1.2f }; base(0, 1, 3); r.diff = v[2]; r.w = v[4] * k[t - 8]; r.h = v[5] * k[t - 8]; r.d = v[6] * k[t - 8]; r.vary = v[7]; r.balance = t == 10 ? .5f : .75f; r.size = std::clamp((v[4] + v[5] + v[6]) / 30 * k[t - 8], .3f, 4.f); reverb(rev[0], r, 1, x, y); cut(v[8], v[9]); break; }
            case 12: case 13: early(false, false); break; case 14: early(true, false); break; case 15: early(true, true); break;
            case 16: case 17: { const float f = v[5] / 100; delay(v[0], v[1], t == 17 ? v[2] : 0, v[3], v[4], f, f, v[6], v[7], 1, x, y); cut(v[8], v[9]); break; }
            case 18: delay(v[0], v[3], 0, v[1], v[4], v[2] / 100, v[5] / 100, v[6], v[7], 1, x, y); cut(v[8], v[9]); break;
            case 19: case 20: case 21: {
                float in[kTick]; for (int i = 0; i < n; ++i) in[i] = (x[i] + y[i]) * .5f; float a[kTick] {}, b[kTick] {}, c[kTick] {};
                if (t == 21) { shift(0, v[0], v[1], v[2], 0, in, a, .7f, ph[0]); shift(0, v[3], v[4], v[5], 0, nullptr, b, .7f, ph[1]); shift(0, v[6], v[7], v[8], 0, nullptr, c, .7f, ph[2]); for (int i = 0; i < n; ++i) { x[i] = a[i] + c[i] * .7f; y[i] = b[i] + c[i] * .7f; } }
                else if (t == 19) { shift(0, v[0], v[1], v[2], v[3] / 100, in, a, v[4] / 100, ph[0]); shift(1, v[5], v[6], v[7], v[8] / 100, in, b, v[9] / 100, ph[1]); for (int i = 0; i < n; ++i) x[i] = y[i] = .7f * (a[i] + b[i]); }
                else { shift(0, v[0], v[1], v[2], v[3] / 100, x, a, 1, ph[0]); shift(1, v[4], v[5], v[6], v[7] / 100, y, b, 1, ph[1]); std::copy(a, a + n, x); std::copy(b, b + n, y); } break; }
            case 22: excite(v[0], v[1], v[2]); if (v[3] > 1) delay(v[3], v[3], 0, 1, 1, 0, 0, 1, 1, 1, x, y); break;
            case 23: case 24: case 25: case 26: { const float e = envelope(); const bool toFreq = v[3] < .5f; const float hz = toFreq ? v[6] * std::exp2(e * 3) : v[6]; const auto dep = [&](float d) { return toFreq ? d : d * e; }; if (t == 23) moving(Flange, hz, dep(v[7]), v[8], v[9], x, y, 1, 0); else if (t == 24) moving(Chorus, hz, dep(v[7]), v[8], 0, x, y, 1, 0); else if (t == 25) moving(Symphonic, hz, dep(v[7]), 0, 0, x, y, 1, 0); else moving(Phase, hz, dep(v[7]), v[8], 40, x, y, 1, 0); shelf(v[4], v[5]); break; }
            case 27: {                                                                             // horn and drum turning in opposite directions
                const int sw = (int) std::lround(v[6]); const float target = sw == 1 ? v[0] : sw == 0 ? v[3] : v[0] + v[5]; const float c = 1 - std::exp(-(float) kTick / (float) kRate * 2500 / v[2]); rot[0] += c * (target - rot[0]); rot[1] += c * .6f * ((sw == 1 ? std::max(.05f, v[0] - v[4]) : target) - rot[1]); const float d = v[1] / 100, lp = poleOf(800);
                for (int i = 0; i < n; ++i) { const float in = (x[i] + y[i]) * .5f, lo = pole[8].lp(in, lp), hi = in - lo; mod[0].put(hi); mod[1].put(lo); ph[0] += rot[0] / (float) kRate; ph[1] -= rot[1] / (float) kRate; ph[0] -= std::floor(ph[0]); ph[1] -= std::floor(ph[1]); const float a = std::sin(2 * kPi * ph[0]), b = std::cos(2 * kPi * ph[0]), e = std::sin(2 * kPi * ph[1]);
                    const float hl = mod[0].at(60 + 28 * d * a) * (1 - .45f * d * (1 + b)), hr = mod[0].at(60 - 28 * d * a) * (1 - .45f * d * (1 - b)), l0 = mod[1].at(40 + 12 * d * e) * (1 - .25f * d * (1 + e)); x[i] = hl + l0; y[i] = hr + l0; } shelf(v[7], v[8]); break; }
            case 28: { const float a = v[2] / 100, d = v[0] / 100 * .004f; for (int i = 0; i < n; ++i) { ph[0] += v[3] / (float) kRate; ph[1] += v[1] / (float) kRate; ph[0] -= std::floor(ph[0]); ph[1] -= std::floor(ph[1]); const float s = std::sin(2 * kPi * ph[0]), q = (1 + d * 0 + std::sin(2 * kPi * ph[1])) * d * (float) kRate + 1; mod[0].put(x[i]); mod[1].put(y[i]); x[i] = mod[0].at(q) * (1 - a + a * s); y[i] = mod[1].at(q) * (1 - a + a * s); } shelf(v[4], v[5]); break; }
            case 29: { const float k = 1 / v[1], g0 = dbGain(v[2]); for (int i = 0; i < n; ++i) { const float in = std::abs(x[i]) + std::abs(y[i]); follow += (in > follow ? .004f : .00012f) * (in - follow); const float f = std::min(v[0] * std::exp2(3.5f * std::min(1.f, follow * 3 * v[3] * 2)), 15000.f), g = std::tan(kPi * f / (float) kRate); float o[2] = { x[i], y[i] }; for (int c = 0; c < 2; ++c) { Bell& e = eq[c]; const float d = 1 / (1 + g * (g + k)), hp = (o[c] - (g + k) * e.a - e.b) * d, bp = g * hp + e.a, lp = g * bp + e.b; e.a = g * hp + bp; e.b = g * bp + lp; o[c] = (lp + bp * .5f) * g0 * .7f; } x[i] = o[0]; y[i] = o[1]; } break; }
            case 30: delay(v[0], v[2], 0, v[0], v[2], v[1] / 100, v[3] / 100, .8f, .8f, .5f, x, y); base(4, 5, 6); r.init = 10; r.balance = v[6] / 100; reverb(rev[0], r, v[7] / 100, x, y); cut(v[8], v[9]); break;
            case 31: delay(v[0], v[1], 0, v[0], v[1], v[2] / 100, v[2] / 100, v[3], v[3], .5f, x, y); base(4, 5, 6); r.init = 10; r.balance = v[6] / 100; reverb(rev[0], r, v[7] / 100, x, y); cut(v[8], v[9]); break;
            case 32: case 33: case 34: case 35: moving((Kind) (t - 32), v[0], v[1], v[2], t == 32 ? v[3] : 0, x, y, 1, 0); base(4, 5, 6); reverb(rev[0], r, v[7] / 100, x, y); cut(v[8], v[9]); break;
            case 36: excite(v[0], v[1], v[2]); base(3, 4, 6); r.diff = v[5]; reverb(rev[0], r, v[7] / 100, x, y); cut(v[8], v[9]); break;
            case 37: distort(); base(4, 5, 6); reverb(rev[0], r, v[7] / 100, x, y); cut(v[8], v[9]); break;
            case 38: case 39: distort(); delay(v[4], v[5], 0, t == 38 ? v[5] : v[4], v[5], v[6] / 100, v[6] / 100, .8f, .8f, v[7] / 100, x, y); cut(v[8], v[9]); break;
            case 40: case 41: equal(0); r.rt = v[6]; r.high = .55f; r.init = v[7]; r.size = t == 40 ? 1.3f : .6f; r.balance = v[8] / 100; reverb(rev[0], r, v[9] / 100, x, y); break;
            case 42: case 43: equal(0); delay(v[6], v[7], 0, t == 42 ? v[7] : v[6], v[7], v[8] / 100, v[8] / 100, .8f, .8f, v[9] / 100, x, y); break;
            case 44: equal(0); moving(Flange, v[6], v[7], 1.5f, v[8], x, y, v[9] / 100, 0); break; case 45: equal(0); moving(Chorus, v[6], v[7], v[8], 0, x, y, v[9] / 100, 0); break;
            case 46: equal(0); moving(Symphonic, v[6], v[7], 0, 0, x, y, v[9] / 100, 0); break; case 47: equal(0); moving(Phase, v[6], v[7], v[8], 40, x, y, v[9] / 100, 0); break;
            case 48: case 49: case 50: case 51: moving((Kind) (t - 48), v[0], v[1], v[2], t == 48 ? v[3] : 0, x, y, 1, 0); delay(v[4], v[5], 0, v[6], v[7], v[8] / 100, v[8] / 100, .8f, .8f, v[9] / 100, x, y); break;
            default: {                                                                              // dual: x feeds the first, y the second
                std::copy(y, y + n, x2); std::copy(y, y + n, y2); std::copy(x, x + n, y);
                if (t == 52) { base(0, 1, 3); r.diff = v[2]; r.size = 1.35f; reverb(rev[0], r, 1, x, y); Reverb::Set q; q.rt = v[5]; q.high = v[6]; q.diff = v[7]; q.init = v[8]; q.size = .8f; reverb(rev[1], q, 1, x2, y2); cut(20, v[4]); const float c = poleOf(v[9]); if (v[9] < 16500) for (int i = 0; i < n; ++i) { x2[i] = pole[8].lp(x2[i], c); y2[i] = pole[9].lp(y2[i], c); } break; }
                if (t == 53 || t == 54) { delay(v[0], v[1], 0, t == 53 ? v[0] : v[1], v[1], v[2] / 100, v[2] / 100, .8f, .8f, 1, x, y); base(3, 4, 6); r.diff = v[5]; r.balance = v[7] / 100; reverb(rev[0], r, 1, x2, y2); cut(v[8], v[9]); break; }
                if (t <= 57) { moving(t == 57 ? Symphonic : Flange, v[0], v[1], v[2], t == 57 ? 0 : v[3], x, y, 1, 0); moving(t == 56 ? Symphonic : Chorus, v[5], v[6], v[7], 0, x2, y2, 1, 1); break; }
                moving((Kind) ((t - 58) % 3), v[0], v[1], v[2], (t - 58) % 3 == 0 ? v[3] : 0, x, y, 1, 0);
                if (t <= 60) { base(4, 5, 7); r.diff = v[6]; reverb(rev[0], r, 1, x2, y2); } else delay(v[4], v[5], 0, v[4], v[5], v[6] / 100, v[6] / 100, v[7], v[7], 1, x2, y2);
                for (int i = 0; i < n; ++i) { std::swap(x[i], x2[i]); std::swap(y[i], y2[i]); } cut(v[8], v[9]); for (int i = 0; i < n; ++i) { std::swap(x[i], x2[i]); std::swap(y[i], y2[i]); } break; }
        }
        (void) z;
    }
};
} // namespace kg
