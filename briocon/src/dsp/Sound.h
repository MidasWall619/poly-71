// A sound (Con Brio said "voice") and an ensemble: what is stored on the disk.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
namespace ads {
constexpr int kOscs = 16, kPoints = 16;
enum Wave { Sine, Triangle, Saw, Square, Pulse, Noise, kWaves };
enum How { PM, FM };
struct Point { float time = 0, level = 0; };                 // seconds since the point before, and where it goes
// Sixteen points. The key holds the envelope at point s; the points after s are played when the key is let go.
struct Env {
    float start = 0, delay = 0; int n = 0, d = 0, s = 0; std::array<Point, kPoints> p {};
    Env& to(float t, float l) { if (n < kPoints) p[(size_t) n++] = { t, l }; return *this; }
    Env& peak() { d = std::max(0, n - 1); return *this; }
    Env& hold() { s = std::max(0, n - 1); return *this; }
    float length(int a, int b) const { float t = 0; for (int i = std::max(0, a); i <= b && i < n; ++i) t += p[(size_t) i].time; return t; }
    void tidy(float top) {
        n = std::clamp(n, 1, kPoints); s = std::clamp(s, 0, n - 1); d = std::clamp(d, 0, s); start = std::clamp(start, 0.f, top); delay = std::clamp(delay, 0.f, 10.f);
        for (auto& q : p) { q.time = std::clamp(q.time, 0.f, 60.f); q.level = std::clamp(q.level, 0.f, top); }
    }
};
struct Osc {
    int wave = Sine, to = 0, how = PM;                       // to: 0 is the output, 1 to 16 another oscillator
    float ratio = 1, fine = 0, level = 1, keyScale = 0, phase = 0;      // fine in cents; keyScale in dB per octave above middle C; phase in turns, at the start of a note
    bool fixed = false; Env amp, pitch;                      // fixed: the ratio times 100 Hz, whatever the key
};
struct Sound {
    std::string name = "INIT"; int count = 1; std::array<Osc, kOscs> osc {};
    Sound() { for (auto& o : osc) { o.amp.to(.005f, 1).peak().hold().to(.1f, 0); o.pitch.start = 1; o.pitch.to(.01f, 1).hold(); } }
    void tidy() {
        count = std::clamp(count, 1, kOscs); if (name.size() > 8) name.resize(8);
        for (auto& o : osc) { o.wave = std::clamp(o.wave, 0, kWaves - 1); o.how = std::clamp(o.how, 0, 1); o.to = std::clamp(o.to, 0, kOscs); o.ratio = std::clamp(o.ratio, 0.f, 64.f); o.fine = std::clamp(o.fine, -100.f, 100.f); o.level = std::clamp(o.level, 0.f, 1.f); o.keyScale = std::clamp(o.keyScale, -24.f, 24.f); o.phase = std::clamp(o.phase, 0.f, 1.f); o.amp.tidy(1.5f); o.pitch.tidy(4); }
        bool heard = false; for (int i = 0; i < count; ++i) { auto& o = osc[(size_t) i]; if (o.to > count || o.to == i + 1) o.to = 0; heard |= o.to == 0; } if (!heard) osc[0].to = 0;
    }
};
enum Sec { LowerL, LowerR, UpperL, UpperR, kSecs };
constexpr int kSlots = 4;
struct Slot { bool on = false; int out = 0, transpose = 0; float volume = .8f; Sound sound; };        // out: 0 both, 1 left, 2 right
struct Section { std::array<Slot, kSlots> slot; std::vector<int> chord { 0 }; int couple = -1; };       // chord: the memorised interval
struct Ensemble { std::string name = "INIT"; std::array<Section, kSecs> sec; };

// ---- as text, for songs and files. Every value is a number; names carry no spaces.
inline std::string clean(const std::string& s) { std::string o; for (char c : s) { const int u = std::toupper((unsigned char) c); if (u > 32 && u < 96 && o.size() < 8) o += (char) u; } return o.empty() ? "INIT" : o; }
struct Writer { std::string s; void i(int v) { s += std::to_string(v) + " "; } void f(float v) { char b[32]; std::snprintf(b, sizeof b, "%.6g ", (double) v); for (char* c = b; *c; ++c) if (*c == ',') *c = '.'; s += b; } };
struct Reader {
    std::vector<std::string> w; size_t at = 0; bool bad = false;
    explicit Reader(const std::string& t) { std::string c; for (char x : t) if ((unsigned char) x <= 32) { if (!c.empty()) w.push_back(c); c.clear(); } else c += x; if (!c.empty()) w.push_back(c); }
    std::string word() { if (at >= w.size()) { bad = true; return "0"; } return w[at++]; }
    float f() { const auto t = word(); double v = 0, scale = 1; bool neg = false, dot = false, any = false; size_t i = 0; if (t[0] == '-') { neg = true; ++i; }           // no locale here: hosts may use decimal commas
        for (; i < t.size(); ++i) { const char c = t[i]; if (c >= '0' && c <= '9') { any = true; v = v * 10 + (c - '0'); if (dot) scale *= 10; } else if (c == '.' && !dot) dot = true; else if ((c == 'e' || c == 'E') && any) { v *= std::pow(10., std::clamp(std::atoi(t.c_str() + i + 1), -30, 30)); break; } else { bad = true; return 0; } }
        if (!any) bad = true; v /= scale; return std::isfinite(v) ? (float) (neg ? -v : v) : 0.f; }
    int i() { return (int) std::clamp(f(), -100000.f, 100000.f); }
};
inline void write(Writer& w, const Env& e) { w.f(e.start); w.f(e.delay); w.i(e.n); w.i(e.d); w.i(e.s); for (int i = 0; i < e.n; ++i) { w.f(e.p[(size_t) i].time); w.f(e.p[(size_t) i].level); } }
inline void read(Reader& r, Env& e) { e = {}; e.start = r.f(); e.delay = r.f(); const int n = std::clamp(r.i(), 1, kPoints); e.d = r.i(); e.s = r.i(); for (int i = 0; i < n; ++i) { const float t = r.f(); e.to(t, r.f()); } }
inline void write(Writer& w, const Sound& s) { w.s += clean(s.name) + " "; w.i(s.count); for (int i = 0; i < s.count; ++i) { auto& o = s.osc[(size_t) i]; w.i(o.wave); w.i(o.to); w.i(o.how); w.f(o.ratio); w.f(o.fine); w.f(o.level); w.f(o.keyScale); w.f(o.phase); w.i(o.fixed); write(w, o.amp); write(w, o.pitch); } }
inline void read(Reader& r, Sound& s) { s = {}; s.name = clean(r.word()); s.count = std::clamp(r.i(), 1, kOscs); for (int i = 0; i < s.count; ++i) { auto& o = s.osc[(size_t) i]; o.wave = r.i(); o.to = r.i(); o.how = r.i(); o.ratio = r.f(); o.fine = r.f(); o.level = r.f(); o.keyScale = r.f(); o.phase = r.f(); o.fixed = r.i() != 0; read(r, o.amp); read(r, o.pitch); } s.tidy(); }
inline std::string toText(const Sound& s) { Writer w; w.s = "BRIOCON-VOICE 1 "; write(w, s); return w.s; }
inline std::string toText(const Ensemble& e) {
    Writer w; w.s = "BRIOCON-ENSEMBLE 1 " + clean(e.name) + " "; for (auto& c : e.sec) { w.i(c.couple); w.i((int) c.chord.size()); for (int k : c.chord) w.i(k); for (auto& t : c.slot) { w.i(t.on); w.i(t.out); w.i(t.transpose); w.f(t.volume); write(w, t.sound); } } return w.s;
}
inline bool fromText(const std::string& t, Sound& s) { Reader r(t); if (r.word() != "BRIOCON-VOICE" || r.i() != 1) return false; Sound x; read(r, x); if (r.bad) return false; s = x; return true; }
inline bool fromText(const std::string& t, Ensemble& e) {
    Reader r(t); if (r.word() != "BRIOCON-ENSEMBLE" || r.i() != 1) return false; Ensemble x; x.name = clean(r.word());
    for (int c = 0; c < kSecs; ++c) { auto& q = x.sec[(size_t) c]; q.couple = std::clamp(r.i(), -1, kSecs - 1); if (q.couple == c) q.couple = -1; const int n = std::clamp(r.i(), 1, 8); q.chord.clear(); for (int i = 0; i < n; ++i) q.chord.push_back(std::clamp(r.i(), -60, 60));
        for (auto& s : q.slot) { s.on = r.i() != 0; s.out = std::clamp(r.i(), 0, 2); s.transpose = std::clamp(r.i(), -36, 36); s.volume = std::clamp(r.f(), 0.f, 1.f); read(r, s.sound); } if (r.bad) return false; }
    e = x; return true;
}
}
