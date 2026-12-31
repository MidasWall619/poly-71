#pragma once
#include "Engine.h"
#include <functional>
namespace qp {
inline double dial(double mark) { return (mark - 1) / 9; }       // RATE and DEPTH are marked 1 to 10
struct Preset { const char* name; std::function<void(Settings&)> make; };
inline Settings build(const Preset& p) { Settings s; p.make(s); return s; }
// The first group follows the owner's manual, figures A and B and the settings its text describes.
inline const std::vector<Preset>& presets() {
    auto quad = [](Settings& s, Input in, double depth, double fb) { s.quad = true; for (int i = 0; i < 4; ++i) { auto& p = s.ph[i]; p.input = i ? in : InA; p.depth = dial(depth); p.feedback = fb / 10; p.source = Gen1; } };
    auto bi = [](Settings& s, Input in, double depth, double fb) { for (int i = 0; i < 4; ++i) { auto& p = s.ph[i]; p.input = i ? in : InA; p.depth = dial(depth); p.feedback = fb / 10; p.source = Gen1; } };
    static const std::vector<Preset> all = {
        {"Bi: Double-depth phasing", [=](Settings& s) { bi(s, Previous, 8, 0); s.gen[0].rate = dial(3.2); }},
        {"Bi: Double depth with feedback", [=](Settings& s) { bi(s, Previous, 8, 6); s.gen[0].rate = dial(2.4); }},
        {"Bi: Stereo phasing", [=](Settings& s) { bi(s, InA, 10, 8); s.ph[1].sync = Reverse; s.gen[0].rate = dial(3); }},
        {"Bi: Side to side", [=](Settings& s) { bi(s, InA, 10, 8); s.ph[1].sync = Reverse; s.gen[0] = {dial(5.5), true}; }},
        {"Bi: Two speeds", [=](Settings& s) { bi(s, Previous, 10, 9); s.gen[0].rate = dial(1.8); s.ph[1].source = Gen2; s.gen[1].rate = dial(6); s.ph[1].depth = dial(5.5); s.ph[1].feedback = .5; }},
        {"Bi: Defies description", [=](Settings& s) { bi(s, Previous, 8, 8); s.gen[0].rate = dial(3); s.ph[1].source = Gen2; s.gen[1].rate = dial(4); }},
        {"Bi: Slow dub (A only)", [=](Settings& s) { bi(s, Previous, 9, 9); s.ph[1].on = false; s.gen[0].rate = dial(1.4); }},
        {"Quad: Four-corner swirl", [=](Settings& s) { quad(s, InA, 9, 7); s.gen[0].rate = dial(2.8); for (int i = 0; i < 4; ++i) s.ph[i].sync = i; }},
        {"Quad: Twenty-four stages", [=](Settings& s) { quad(s, Previous, 7.5, 0); s.gen[0].rate = dial(2.6); }},
        {"Quad: True stereo pair", [=](Settings& s) { quad(s, Previous, 8.5, 5); s.ph[2].input = InB; s.ph[2].sync = s.ph[3].sync = Reverse; s.gen[0].rate = dial(2.6); }},
        {"Quad: Four clocks", [=](Settings& s) { quad(s, Previous, 7, 4); const double r[] = {1.7, 2.6, 3.5, 5}; for (int i = 0; i < 4; ++i) { s.ph[i].source = i; s.gen[i].rate = dial(r[i]); } s.ph[2].input = InA; }},
        {"Quad: Square dance", [=](Settings& s) { quad(s, InA, 10, 8.5); s.gen[0] = {dial(5.4), true}; for (int i = 0; i < 4; ++i) s.ph[i].sync = i; }},
        {"Quad: Metal ring", [=](Settings& s) { quad(s, InA, 7, 9); const double r[] = {10, 9.6, 9.2, 8.8}; for (int i = 0; i < 4; ++i) { s.ph[i].source = i; s.gen[i].rate = dial(r[i]); } }},
        {"Quad: Pedal wah (move PEDAL)", [=](Settings& s) { quad(s, Previous, 7, 6); for (auto& p : s.ph) p.source = Pedal; s.pedal = .5; }},
    };
    return all;
}
constexpr int kDefaultPreset = 7;
} // namespace qp
