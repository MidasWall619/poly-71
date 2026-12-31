// Bi-Phase: two phasors, two sweep generators. Quad-Phase: the same circuits four times over.
#pragma once
#include "Halfband.h"
#include "Phasor.h"
#include <atomic>

namespace qp {

enum Input { InA, Previous, InB };
enum Source { Gen1, Gen2, Gen3, Gen4, Pedal };
enum Sync { Norm, Quarter, Reverse, ThreeQuarter };

struct Settings {
    struct Gen { double rate = 0.3; bool square = false; } gen[4];
    struct Ph { double depth = 0.8, feedback = 0; int source = Gen1, sync = Norm, input = InA; bool on = true; } ph[4];
    bool quad = false, pedalRate = false, bypass = false;
    double pedal = 0.5, spread = 0.3, inputDb = 0, outputDb = 0;

    int phasors() const { return quad ? 4 : 2; }
    int inputOf(int p) const { return p == 0 ? InA : ph[p].input; }
    // A phasor that nothing follows is an output.
    bool isOutput(int p) const { return p < phasors() && !(p + 1 < phasors() && inputOf(p + 1) == Previous); }
    // Outputs are spread evenly from left to right; a single one sits in the middle.
    double pan(int p) const { int n = 0, at = 0; for (int i = 0; i < phasors(); ++i) if (isOutput(i)) { if (i < p) ++at; ++n; } return n < 2 ? 0 : 2.0 * at / (n - 1) - 1; }
    // The Bi-Phase panel has fewer positions than the Quad-Phase one.
    int sourceOf(int p) const { const int v = ph[p].source; return quad || v == Pedal ? v : (p == 0 ? Gen1 : std::min(v, (int)Gen2)); }
    int syncOf(int p) const { return p == 0 && !quad ? Norm : quad ? ph[p].sync : (ph[p].sync >= Reverse ? Reverse : Norm); }
};

class Engine {
public:
    Settings s;
    std::atomic<float> glow[4] {};                       // lamp brightness, for the panel
    static constexpr double kVolts = 4.0;                // 0 dBFS at the input jack

    void prepare(double sampleRate) {
        fs = sampleRate; dt = 1 / fs; twice = fs < 50000;
        for (int i = 0; i < 4; ++i) { gen[i].prepare(i == 0, fs); ph[i].prepare(twice ? 2 * fs : fs); }
        reset();
    }
    void reset() {
        for (auto& g : gen) g.reset();
        settle(); for (int i = 0; i < 4; ++i) { depth[i] = s.ph[i].depth; fb[i] = s.ph[i].feedback; ph[i].reset(); ph[i].setFeedback(fb[i]); wet[i].g = s.ph[i].on ? Phasor::kWetOn : Phasor::kWetOff; for (auto& c : cell[i]) c.g = 1e-5; }
        for (auto& x : up) x.reset();
        for (auto& x : down) x.reset();
        for (auto& d : dry) d.fill(0);
        dp = 0;
        pedal = s.pedal; gi = db(s.inputDb); go = db(s.outputDb); by = s.bypass;
    }
    int latency() const { return twice ? Halfband::latency : 0; }
    void process(const float* inL, const float* inR, float* outL, float* outR, int n) {
        const double kKnob = 1 - std::exp(-dt / 0.015), kSwitch = 1 - std::exp(-dt / 0.003);
        double slope[4]; slope[0] = SweepGenerator::slope1(s.gen[0].rate, s.pedalRate, pedal);
        for (int i = 1; i < 4; ++i) slope[i] = SweepGenerator::slope2(s.gen[i].rate);
        const int np = s.phasors();
        if (np == 4 && !wasQuad) for (int p = 2; p < 4; ++p) { ph[p].reset(); for (auto& c : cell[p]) c.g = 1e-5; }
        wasQuad = np == 4;
        targets();
        const double ti = db(s.inputDb), to = db(s.outputDb);
        for (int i = 0; i < n; ++i) {
            for (int j = 0; j < (np == 4 ? 4 : 2); ++j) gen[j].step(slope[j], s.gen[j].square);
            pedal += kKnob * (s.pedal - pedal); gi += kKnob * (ti - gi); go += kKnob * (to - go); by += kSwitch * ((s.bypass ? 1 : 0) - by); split += kSwitch * (tSplit - split);
            for (int p = 0; p < np; ++p) {
                sweep(p, kKnob);
                for (int j = 0; j < 3; ++j) wi[p][j] += kSwitch * (tIn[p][j] - wi[p][j]);
                for (int j = 0; j < 2; ++j) wo[p][j] += kSwitch * (tOut[p][j] - wo[p][j]);
            }
            const double l = inL[i], r = inR[i], mid = 0.5 * (l + r);
            const double a = (mid + split * (l - mid)) * gi * kVolts, b = (mid + split * (r - mid)) * gi * kVolts;
            double y[2] = {0, 0};
            if (twice) {
                double ua[2], ub[2], l2[2], r2[2]; up[0].up(a, ua[0], ua[1]); up[1].up(b, ub[0], ub[1]);
                for (int j = 0; j < 2; ++j) run(np, ua[j], ub[j], l2[j], r2[j]);
                y[0] = down[0].down(l2[0], l2[1]); y[1] = down[1].down(r2[0], r2[1]);
            } else run(np, a, b, y[0], y[1]);
            const int lat = latency(); dry[0][(size_t)dp] = l; dry[1][(size_t)dp] = r; const size_t q = (size_t)((dp - lat) & 63); dp = (dp + 1) & 63;
            outL[i] = (float)(y[0] * go / kVolts * (1 - by) + dry[0][q] * by);
            outR[i] = (float)(y[1] * go / kVolts * (1 - by) + dry[1][q] * by);
        }
        for (int p = 0; p < 4; ++p) glow[p] = p < np ? (float)std::pow(clampd(shown[p] / 9.0, 0, 1), 0.45) : 0.f;
    }
    const Cell* cells(int p) const { return cell[p]; }
    double milliamps(int p) const { return shown[p]; }
    const Lamp lamp;
private:
    static double db(double x) { return std::pow(10.0, x / 20); }
    void targets() {
        tSplit = 0;
        for (int p = 0; p < 4; ++p) {
            for (int j = 0; j < 3; ++j) tIn[p][j] = s.inputOf(p) == j;
            if (p < s.phasors() && s.inputOf(p) == InB) tSplit = 1;          // two inputs in use: left is A, right is B
            tOut[p][0] = tOut[p][1] = 0;
        }
        double sum = 0;
        for (int p = 0; p < s.phasors(); ++p) if (s.isOutput(p)) { tOut[p][0] = 0.5 * (1 - s.pan(p)); tOut[p][1] = 0.5 * (1 + s.pan(p)); sum += tOut[p][0]; }
        const double k = 1 / sum;
        for (auto& t : tOut) { t[0] *= k; t[1] *= k; }
    }
    void settle() { targets(); split = tSplit; for (int p = 0; p < 4; ++p) { for (int j = 0; j < 3; ++j) wi[p][j] = tIn[p][j]; for (int j = 0; j < 2; ++j) wo[p][j] = tOut[p][j]; } }
    void sweep(int p, double k) {
        depth[p] += k * (s.ph[p].depth - depth[p]);
        if (std::fabs(s.ph[p].feedback - fb[p]) > 1e-5) { fb[p] += k * (s.ph[p].feedback - fb[p]); ph[p].setFeedback(fb[p]); }
        const int src = s.sourceOf(p), sync = s.syncOf(p);
        double v, rs = 0;
        if (src == Pedal) v = kSweepPeak * (2 * pedal - 1);
        else { v = sync & 1 ? gen[src].out90 : gen[src].out0; rs = gen[src].source(); }
        shown[p] = lamp.milliamps(lamp.drive(v, rs, depth[p], p > 0, sync >= Reverse));
        const double target = Cell::steady(shown[p]);
        // Real cells and capacitors differ by a few per cent, so the six stages never line up exactly.
        static constexpr double odd[4][6] = {{.9, -.6, .3, -1, .5, -.1}, {-.8, .4, 1, -.3, -.7, .4}, {.2, 1, -.9, .6, -.4, -.5}, {-.3, -.7, .6, .1, 1, -.7}};
        double g[6];
        for (int i = 0; i < 6; ++i) { cell[p][i].step(target * (1 + 0.25 * s.spread * odd[p][i]), dt); g[i] = cell[p][i].g; }
        wet[p].step(s.ph[p].on ? Phasor::kWetOn : Phasor::kWetOff, dt);
        ph[p].setCells(g, wet[p].g);
    }
    void run(int np, double a, double b, double& l, double& r) {
        double prev = 0; l = r = 0;
        for (int p = 0; p < np; ++p) {
            prev = ph[p].process(wi[p][0] * a + wi[p][1] * prev + wi[p][2] * b);
            l += wo[p][0] * prev; r += wo[p][1] * prev;
        }
    }
    double fs = 48000, dt = 1 / 48000.0; bool twice = true, wasQuad = false;
    SweepGenerator gen[4]; Phasor ph[4]; Cell cell[4][6], wet[4];
    Halfband up[2], down[2]; std::array<double, 64> dry[2] {}; int dp = 0;
    double depth[4] {}, fb[4] {}, shown[4] {}, pedal = 0.5, gi = 1, go = 1, by = 0, split = 0, tSplit = 0;
    double wi[4][3] {}, wo[4][2] {}, tIn[4][3] {}, tOut[4][2] {};
};

} // namespace qp
