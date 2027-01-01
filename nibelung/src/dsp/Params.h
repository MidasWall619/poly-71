// Every control and every jack of Burgundjans, in one table. The plugin's parameters, the presets and the tests all read it.
#pragma once
#include <array>
#include <cmath>
#include <cstdlib>
#include <string>
#include "Bends.h"
#include "Runes.h"
namespace nib {
constexpr int kRings = 8;
enum Ring { Telephone, Bode, Putney, Arp, Maestro, Analyzer, Serge, Fooger };
constexpr const char* kRingName[kRings] = { "TELEPHONE", "BODE", "VCS 3", "ARP 4014", "MAESTRO", "ANALYZER", "SERGE", "MOOGER" };
constexpr const char* kRingYear[kRings] = { "1934", "1961", "1969", "1970", "1971", "1973", "1974", "1998" };

enum class Kind { Linear, Log, Db, Switch, Choice, Hertz, Percent, Millis, Part, Ohms };
struct Param { const char* id; const char* name; float lo, hi, def; Kind kind; const char* choices; };

enum Id {
    Drive, X, Y, Spin, Squelch, Tone, Mix, Output, BlendLevel, UpLevel, DownLevel, Return, EchoTime, StereoPhase,
    Freq1, Ratio1, Wave1, Follow1, ModAmt1, Freq2, Ratio2, Wave2, Follow2, ModAmt2,
    LfoRate, LfoShape, EnvSens, EnvRelease, Bypass,
    Level0, Sig0 = Level0 + 8, Car0 = Sig0 + 8, TrimA0 = Car0 + 8, TrimB0 = TrimA0 + 8,
    Metal0 = TrimB0 + 8, Diode0 = Metal0 + 2, ArpDc = Diode0 + 8, MaestroSquelch, AnalyzerFilter, SergeAmp, Battery, Part0, Fit0 = Part0 + 8 * kParts, Clip0 = Fit0 + 8 * kParts, kParams = Clip0 + kClips
};
#define NIB8(id, name, lo, hi, def, kind) \
    { id "1", "Telephone " name, lo, hi, def, kind, "" }, { id "2", "Bode " name, lo, hi, def, kind, "" }, { id "3", "VCS 3 " name, lo, hi, def, kind, "" }, { id "4", "ARP 4014 " name, lo, hi, def, kind, "" }, \
    { id "5", "Maestro " name, lo, hi, def, kind, "" }, { id "6", "Analyzer " name, lo, hi, def, kind, "" }, { id "7", "Serge " name, lo, hi, def, kind, "" }, { id "8", "Mooger " name, lo, hi, def, kind, "" }
#define NIBP(r, n, ring) { "part" r n, ring " Part " n, 0, 1, .5f, Kind::Part, "" }
#define NIBF(r, n, ring) { "fit" r n, ring " Part " n " Fitted", 0, 2, 0, Kind::Choice, "Fitted|Pulled|Shorted" }
#define NIB6(M, r, ring) M(r, "1", ring), M(r, "2", ring), M(r, "3", ring), M(r, "4", ring), M(r, "5", ring), M(r, "6", ring)
#define NIB48(M) NIB6(M, "1", "Telephone"), NIB6(M, "2", "Bode"), NIB6(M, "3", "VCS 3"), NIB6(M, "4", "ARP 4014"), NIB6(M, "5", "Maestro"), NIB6(M, "6", "Analyzer"), NIB6(M, "7", "Serge"), NIB6(M, "8", "Mooger")
#define NIBC(n) { "clip" n, "Clip " n, 0, 1, .5f, Kind::Ohms, "" }
#define NIBD(r, n, ring) { "diode" r n, ring " Diode " n, 0, 2, 0, Kind::Choice, "In|Flipped|Pulled" }
inline const Param kParam[kParams] = {
    { "drive", "Drive", -24, 24, 0, Kind::Db, "" }, { "x", "Blend X", -1, 1, 0, Kind::Linear, "" }, { "y", "Blend Y", -1, 1, 0, Kind::Linear, "" }, { "spin", "Spin", 0, 1, 0, Kind::Percent, "" },
    { "squelch", "Squelch", 0, 1, 0, Kind::Percent, "" }, { "tone", "Tone", 300, 20000, 20000, Kind::Hertz, "" }, { "mix", "Mix", 0, 1, 1, Kind::Percent, "" }, { "output", "Output", -24, 24, 0, Kind::Db, "" },
    { "blend", "Rings Level", 0, 1, 1, Kind::Percent, "" }, { "up", "Shift Up Level", 0, 1, 0, Kind::Percent, "" }, { "down", "Shift Down Level", 0, 1, 0, Kind::Percent, "" }, { "return", "Return", 0, 1, 0, Kind::Percent, "" },
    { "echo", "Return Echo", 0, 1000, 0, Kind::Millis, "" }, { "stereo", "Stereo Phase", 0, 180, 0, Kind::Linear, "" },
    { "freq1", "Carrier 1 Frequency", .1f, 10000, 440, Kind::Hertz, "" }, { "ratio1", "Carrier 1 Ratio", .125f, 8, 1, Kind::Log, "" }, { "wave1", "Carrier 1 Wave", 0, 7, 1, Kind::Choice, "Sine|Moog|Maestro|Analyzer|Triangle|Square|Saw|Sidechain" }, { "follow1", "Carrier 1 Follows", 0, 2, 0, Kind::Choice, "Knob|Keys|Input pitch" }, { "mod1", "Carrier 1 Modulation", 0, 1, 0, Kind::Percent, "" },
    { "freq2", "Carrier 2 Frequency", .1f, 10000, 30, Kind::Hertz, "" }, { "ratio2", "Carrier 2 Ratio", .125f, 8, 1, Kind::Log, "" }, { "wave2", "Carrier 2 Wave", 0, 7, 0, Kind::Choice, "Sine|Moog|Maestro|Analyzer|Triangle|Square|Saw|Sidechain" }, { "follow2", "Carrier 2 Follows", 0, 2, 0, Kind::Choice, "Knob|Keys|Input pitch" }, { "mod2", "Carrier 2 Modulation", 0, 1, 0, Kind::Percent, "" },
    { "lforate", "LFO Rate", .05f, 30, 1, Kind::Hertz, "" }, { "lfoshape", "LFO Shape", 0, 4, 0, Kind::Choice, "Sine|Square|Triangle|Random|Runes" }, { "envsens", "Follower Sensitivity", -12, 36, 12, Kind::Db, "" }, { "envrel", "Follower Release", 10, 2000, 200, Kind::Millis, "" }, { "bypass", "Bypass", 0, 1, 0, Kind::Switch, "" },
    NIB8("level", "Level", -40, 12, 0, Kind::Db), NIB8("sig", "Signal Drive", -24, 24, 0, Kind::Db), NIB8("car", "Carrier Drive", -24, 24, 0, Kind::Db), NIB8("trima", "Trimmer A", -1, 1, 0, Kind::Linear), NIB8("trimb", "Trimmer B", -1, 1, 0, Kind::Linear),
    { "metal1", "Telephone Rectifiers", 0, 3, 0, Kind::Choice, "Copper oxide|Germanium|Silicon|Red LED" }, { "metal2", "Bode Rectifiers", 0, 3, 1, Kind::Choice, "Copper oxide|Germanium|Silicon|Red LED" },
    NIBD("1", "1", "Telephone"), NIBD("1", "2", "Telephone"), NIBD("1", "3", "Telephone"), NIBD("1", "4", "Telephone"), NIBD("2", "1", "Bode"), NIBD("2", "2", "Bode"), NIBD("2", "3", "Bode"), NIBD("2", "4", "Bode"),
    { "arpdc", "ARP 4014 Coupling", 0, 1, 0, Kind::Choice, "Audio|DC" }, { "msquelch", "Maestro Squelch", 0, 1, .35f, Kind::Percent, "" }, { "afilter", "Analyzer Filter", 0, 1, 0, Kind::Switch, "" }, { "samp", "Serge Initial Amplitude", 0, 1, 0, Kind::Percent, "" },
    { "battery", "Battery", 0, 1, 1, Kind::Percent, "" }, NIB48(NIBP), NIB48(NIBF), NIBC("1"), NIBC("2"), NIBC("3"), NIBC("4"), NIBC("5"), NIBC("6"), NIBC("7"), NIBC("8")
};
#undef NIB8
#undef NIBD
#undef NIBP
#undef NIBF
#undef NIB6
#undef NIB48
#undef NIBC

// The patch bay. Every input holds at most one cable; an output can feed any number. Normal: the connection made inside the box when nothing is plugged in.
enum Source { Normal, sInput, sSide, sCar1, sCar2, sLfo, sEnv, sRing0, sBlend = sRing0 + kRings, sUp, sDown, kSources };
enum Dest { dSig0, dCar0 = dSig0 + kRings, dMod1 = dCar0 + kRings, dMod2, dSpin, dShift, dReturn, dOut, kDests };
constexpr const char* kSourceId[kSources] = { "normal", "input", "side", "car1", "car2", "lfo", "env", "ring1", "ring2", "ring3", "ring4", "ring5", "ring6", "ring7", "ring8", "blend", "up", "down" };
constexpr const char* kDestId[kDests] = { "sig1", "sig2", "sig3", "sig4", "sig5", "sig6", "sig7", "sig8", "car1", "car2", "car3", "car4", "car5", "car6", "car7", "car8", "mod1", "mod2", "spin", "shift", "return", "out" };

struct Clip { int a = -1, b = -1; bool operator==(const Clip& o) const { return a == o.a && b == o.b; } };      // a wire between two points; -1: lying in the drawer
using Clips = std::array<Clip, kClips>;
inline std::string pointId(int p) { if (p >= oPlus) return kOutsideId[p - oPlus]; static const char* n[] = { "signal", "carrier", "core", "out" }; return std::string("r") + (char) ('1' + p / kPoints) + "." + n[p % kPoints]; }
inline int findPoint(const std::string& s) { for (int i = 0; i < kAllPoints; ++i) if (pointId(i) == s) return i; return -1; }
struct Settings {
    std::array<float, kParams> v {}; std::array<int, kDests> patch {}; Clips clips {}; Words words = carve(kBroochLine);
    Settings() { for (int i = 0; i < kParams; ++i) v[(size_t) i] = kParam[i].def; }
    float operator[](int i) const { return v[(size_t) i]; }
    float& operator[](int i) { return v[(size_t) i]; }
};
inline int findParam(const std::string& s) { for (int i = 0; i < kParams; ++i) if (s == kParam[i].id) return i; return -1; }
inline int findSource(const std::string& s) { for (int i = 0; i < kSources; ++i) if (s == kSourceId[i]) return i; return -1; }
inline int findDest(const std::string& s) { for (int i = 0; i < kDests; ++i) if (s == kDestId[i]) return i; return -1; }
// "freq1=30 level3=-6 sig2<ring1 r5.core~r7.signal": values, cables and clip leads. Returns false at the first word it does not know.
inline bool dial(Settings& s, const std::string& text) {
    for (size_t i = 0; i < text.size();) {
        while (i < text.size() && text[i] == ' ') ++i;
        const size_t e = std::min(text.find(' ', i), text.size()); if (e == i) break; const auto w = text.substr(i, e - i); i = e;
        if (const auto c = w.find('<'); c != std::string::npos) { const int d = findDest(w.substr(0, c)), q = findSource(w.substr(c + 1)); if (d < 0 || q < 0) return false; s.patch[(size_t) d] = q; }
        else if (const auto t = w.find('~'); t != std::string::npos) { const Clip k { findPoint(w.substr(0, t)), findPoint(w.substr(t + 1)) }; if (k.a < 0 || k.b < 0 || k.a == k.b) return false; for (auto& q : s.clips) if (q.a < 0) { q = k; break; } }
        else { const auto q = w.find('='); if (q == std::string::npos) return false; if (w.substr(0, q) == "runes") { s.words = carve(w.substr(q + 1)); continue; } const int p = findParam(w.substr(0, q)); if (p < 0) return false; const float x = (float) std::atof(w.c_str() + q + 1); if (x < kParam[p].lo || x > kParam[p].hi) return false; s[p] = x; }
    }
    return true;
}
// Where each circuit sits on the circle: number 1 at the top, then clockwise. And how much of each one a place inside the circle gives.
inline void ringPlace(int k, double& x, double& y) { const double a = 6.283185307179586 * k / kRings; x = std::sin(a); y = std::cos(a); }
inline void weights(double x, double y, double (&w)[kRings]) {
    const double r = std::sqrt(x * x + y * y); if (r > 1) { x /= r; y /= r; }
    double sum = 0; for (int k = 0; k < kRings; ++k) { double px, py; ringPlace(k, px, py); const double d = (x - px) * (x - px) + (y - py) * (y - py); w[k] = 1 / (d * d + 1e-6); sum += w[k]; }
    for (double& v : w) v /= sum;
}
}
