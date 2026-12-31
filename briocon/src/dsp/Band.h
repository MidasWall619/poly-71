// A piece that comes with the plugin: up to sixteen parts, each with a voice of its own, played beside the keyboards from the same pool of oscillators.
#pragma once
#include "Sound.h"
namespace ads {
constexpr int kBand = 16;
struct BandPart { std::string name; Slot slot; };
struct BandEvent { enum What : uint8_t { Off, On, Swell }; double at = 0; uint8_t part = 0; What what = Off; uint8_t key = 60; float value = 1; };       // at: seconds, tempo changes already worked in
struct Band { std::string name; std::vector<BandPart> parts; std::vector<BandEvent> events; std::vector<std::pair<double, double>> tempo; double length = 0;
    double bpm(double at) const { double b = 120; for (auto& t : tempo) { if (t.first > at + 1e-9) break; b = t.second; } return b; } };
class BandPlayer {
public:
    enum State { Stopped, Playing, Paused }; State state = Stopped; double at = 0; bool repeat = false;
    template <class E> void play(const Band& b, E& e) { if (state != Paused) { rewind(e); } state = b.events.empty() ? Stopped : Playing; }
    template <class E> void pause(E& e) { if (state == Playing) { e.bandQuiet(); state = Paused; } else if (state == Paused) state = Playing; }
    template <class E> void stop(E& e) { if (state != Stopped) e.bandQuiet(); state = Stopped; at = 0; next = 0; }
    template <class E> void run(const Band& b, double seconds, E& e) {
        if (state != Playing) return; at += seconds;
        for (; next < b.events.size() && b.events[next].at <= at; ++next) { auto& v = b.events[next]; if (v.what == BandEvent::On) e.bandOn(v.part, v.key, v.value); else if (v.what == BandEvent::Off) e.bandOff(v.part, v.key); else e.bandSwell(v.part, v.value); }
        if (at >= b.length) { if (repeat) rewind(e); else stop(e); }
    }
private:
    template <class E> void rewind(E& e) { e.bandQuiet(); for (int i = 0; i < kBand; ++i) e.bandSwell(i, 1); at = 0; next = 0; }
    size_t next = 0;
};
}
