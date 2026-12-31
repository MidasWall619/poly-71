// Measures the engine against the EMS alignment manual and against ngspice simulations of the factory drawings.
#include "dsp/Engine.h"
#include <chrono>
#include <complex>
#include <cstdio>
#include <cstring>
#include <functional>
using namespace vcs;
static int failed = 0;
static void check(const char* what, double got, double low, double high) { const bool ok = got >= low && got <= high; if (!ok) ++failed; std::printf("%s %-68s %10.4g   (%g to %g)\n", ok ? "  ok " : "FAIL ", what, got, low, high); }
static constexpr double fs = 48000;
static Patch bare() { Patch p; p.k[Drift] = 0; p.k[PinSpread] = 0; return p; }
static void pin(Patch& p, int r, int c, Pin k = White) { p.pin[(size_t) r][(size_t) c] = k; }
struct Run {
    Engine e; explicit Run(const Patch& p, double rate = fs) { e.patch = p; e.prepare(rate); }
    std::vector<double> take(double seconds, const std::function<double(const Engine&)>& f, double skip = 0.05) { std::vector<double> o; float l, r; for (int i = 0; i < (int) (skip * fs); ++i) e.process(nullptr, nullptr, &l, &r, 1); for (int i = 0; i < (int) (seconds * fs); ++i) { e.process(nullptr, nullptr, &l, &r, 1); o.push_back(f(e)); } return o; }
    std::vector<double> row(int r, double s, double skip = 0.05) { return take(s, [r](const Engine& x) { return x.row(r); }, skip); }
};
static double mean(const std::vector<double>& x) { double s = 0; for (double v : x) s += v; return s / (double) x.size(); }
static double span(const std::vector<double>& x) { return *std::max_element(x.begin(), x.end()) - *std::min_element(x.begin(), x.end()); }
static double pitch(const std::vector<double>& x) { const double m = mean(x), h = 0.1 * span(x); double first = -1, last = 0; int n = 0; bool armed = false; for (size_t i = 1; i < x.size(); ++i) { if (x[i] < m - h) armed = true; if (armed && x[i - 1] < m && x[i] >= m) { const double t = (double) i - (x[i] - m) / (x[i] - x[i - 1]); if (first < 0) first = t; else { last = t; ++n; } armed = false; } } return n ? n * fs / (last - first) : 0; }
static double tone(const std::vector<double>& x, double hz) { std::complex<double> s = 0; double w = 0; for (size_t i = 0; i < x.size(); ++i) { const double k = 0.5 - 0.5 * std::cos(2 * kPi * (double) i / (double) x.size()); s += k * x[i] * std::polar(1.0, -2 * kPi * hz * (double) i / fs); w += k; } return 2 * std::abs(s) / w; }
static double dB(double r) { return 20 * std::log10(std::max(r, 1e-12)); }

int main() {
    std::puts("Oscillators: alignment manual pages 22 to 26");
    { for (int i = 0; i < 2; ++i) { Patch p = bare(); p.k[O1Sine] = p.k[O1Ramp] = p.k[O2Square] = p.k[O2Ramp] = 10; const int f = i ? O2Freq : O1Freq, r = i ? rRamp2 : rRamp1; const char* n[2][3] = { { "Osc 1, dial 6: 261 Hz", "Osc 1, dial 8: 2088 Hz", "Osc 1, dial 10: at least 10 kHz" }, { "Osc 2, dial 6: 261 Hz", "Osc 2, dial 8: 2088 Hz", "Osc 2, dial 10: at least 10 kHz" } };
        p.k[(size_t) f] = 6; check(n[i][0], pitch(Run(p).row(r, 0.5)), 260, 263); p.k[(size_t) f] = 8; check(n[i][1], pitch(Run(p).row(r, 0.5)), 2010, 2130); p.k[(size_t) f] = 10; check(n[i][2], pitch(Run(p).row(i ? rSquare2 : rSine, 0.3)), 10000, 20000); }
      Patch p = bare(); p.k[O3Ramp] = p.k[O3Square] = p.k[O3Shape] = 10; p.k[O3Freq] = 8; check("Osc 3, dial 8: 63 Hz", pitch(Run(p).row(rRamp3, 1)), 62, 64); p.k[O3Freq] = 10; check("Osc 3, dial 10: 500 Hz", pitch(Run(p).row(rRamp3, 0.5)), 460, 520);
      p.k[O3Freq] = 0; const auto x = Run(p).row(rRamp3, 4); check("Osc 3, dial 0: slower than 20 s (ramp rise over 4 s, V)", span(x), 0.02, 4.7 * 2 * 4 / 20.0); }
    { Patch p = bare(); p.k[O1Sine] = p.k[O1Ramp] = p.k[O2Square] = p.k[O2Ramp] = 10; p.k[O1Freq] = 7; p.k[O2Freq] = 7; const double load = 5000.0 / 5220;
      auto s = Run(p).row(rSine, 0.2); const double f = pitch(s); check("Osc 1 sine, peak to peak (simulated drawing: 3.4 V)", span(s), 3.2 * load, 3.6 * load); check("Osc 1 sine at 5: second harmonic, dB", dB(tone(s, 2 * f) / tone(s, f)), -80, -24); check("Osc 1 sine at 5: third harmonic, dB", dB(tone(s, 3 * f) / tone(s, f)), -80, -24);
      check("Osc 1 ramp, peak to peak (simulated: 4.9 V)", span(Run(p).row(rRamp1, 0.2)), 4.5, 5.1); check("Osc 2 triangle, peak to peak (simulated: 4.35 V)", span(Run(p).row(rRamp2, 0.2)), 4.2, 4.5); check("Osc 2 square, peak to peak (simulated: 4.85 V)", span(Run(p).row(rSquare2, 0.2)), 4.6, 5.0);
      check("Osc 2 square at 5: average, V (simulated: 0.24)", mean(Run(p).row(rSquare2, 0.5)), 0.05, 0.45); p.k[O2Shape] = 10; auto up = Run(p).row(rRamp2, 0.2); check("Osc 2 ramp at shape 10, peak to peak (simulated: 7.3 V)", span(up), 6.9, 7.7); }
    { Patch p = bare(); p.k[RangeX] = 10; pin(p, rStickX, cO1); p.k[O1Ramp] = 10; p.k[StickX] = 0; const double a = pitch(Run(p).row(rRamp1, 0.5)); p.k[StickX] = -1; Run r(p); const double b = pitch(r.row(rRamp1, 0.5)); const double volts = -r.e.row(rStickX); check("Osc 1 control sensitivity, V per octave (0.32)", volts / std::log2(b / a), 0.30, 0.35); }

    std::puts("Filter: alignment manual page 16, and simulation");
    { Patch p = bare(); p.k[FLevel] = 10; p.k[FFreq] = 5; p.k[FResponse] = 10; auto x = Run(p).row(rFilter, 0.6, 1.5); check("Oscillates at 261 Hz with Frequency on 5", pitch(x), 250, 275); check("Oscillation, peak to peak (manual: about 1.5 V, simulated: 1.8 V)", span(x), 1.4, 2.1); const double f = pitch(x); check("Reasonably sinusoidal: third harmonic, dB", dB(tone(x, 3 * f) / tone(x, f)), -90, -20);
      p.k[FResponse] = 4.6; check("Response 4.6: no oscillation (V p.p.)", span(Run(p).row(rFilter, 0.5, 3)), 0, 0.12); p.k[FResponse] = 5.5; check("Response 5.5: oscillates (V p.p.)", span(Run(p).row(rFilter, 0.5, 3)), 0.3, 2);
      for (double k : { 1.0, 3.0, 7.0, 9.5 }) { p.k[FFreq] = k; p.k[FResponse] = 7; check("Oscillates over the whole Frequency range (V p.p.)", span(Run(p).row(rFilter, 1.2, 3)), 1, 2.4); }
      p.k[FResponse] = 0; p.k[FFreq] = 5; p.k[O1Freq] = 6; p.k[O1Sine] = 1; pin(p, rSine, cFilter); double g[3]; int i = 0; for (double oct : { 6.0, 6 + 2 / 1.5 * 1.0, 6 + 3 / 1.5 * 1.0 }) { p.k[O1Freq] = oct; Run r(p); auto y = r.row(rFilter, 0.5, 0.5); auto in = Run(p).row(rSine, 0.5, 0.5); g[i++] = tone(y, pitch(in)) / tone(in, pitch(in)); }
      check("Slope between 1 and 2 kHz, dB per octave (18 in the manual)", dB(g[1] / g[2]), 15, 25); }

    std::puts("Trapezoid and envelope: alignment manual page 14");
    { auto times = [](double a, double o, double d, double f, double press, double total) { Patch p = bare(); p.k[Attack] = a; p.k[On] = o; p.k[Decay] = d; p.k[Off] = f; p.k[TrapLevel] = 10; Run r(p); r.row(rTrap, 0.01, 0.3); std::vector<double> x; r.e.attackButton = press > 0; auto y = r.take(std::max(press, 0.001), [](const Engine& e) { return e.trapezoid().high ? 1.0 + e.trapezoid().level() * 0.001 : -e.trapezoid().level() * 0.001; }, 0); r.e.attackButton = false; x = y; y = r.take(total, [](const Engine& e) { return e.trapezoid().high ? 1.0 + e.trapezoid().level() * 0.001 : -e.trapezoid().level() * 0.001; }, 0); x.insert(x.end(), y.begin(), y.end()); return x; };
      auto length = [](const std::vector<double>& x, bool on, int which) { int seen = 0, n = 0; for (size_t i = 1; i < x.size(); ++i) { const bool h = x[i] > 0.5, was = x[i - 1] > 0.5; if (h == on) { if (was != h) { ++seen; n = 0; } ++n; } else if (was == on && seen == which) return n / fs; } return seen >= which ? 99.0 : -1.0; };
      auto x = times(0, 10, 0, 10, 0.05, 9); check("On at 10 after the button, seconds (about 5)", length(x, true, 1), 4, 6.5);
      x = times(0, 10, 0, 3, 0.05, 14); check("On at 10 when repeating, seconds (at least 2.5)", length(x, true, 2), 2.4, 4);
      x = times(0, 0, 0, 7.5, 0.02, 12); check("Off at 7.5: does not repeat (99 = never)", length(x, false, 1), 99, 99); x = times(0, 0, 0, 0, 0.02, 1); int n = 0; for (size_t i = 1; i < x.size(); ++i) n += x[i] > 0.5 && x[i - 1] < 0.5; check("All at 0: free-running cycles per second", n, 15, 90);
      Patch p = bare(); p.k[TrapLevel] = 10; p.k[On] = 10; p.k[Attack] = 10; p.k[Decay] = 10; Run r(p); check("Trapezoid at rest, V (simulated: 6.6)", mean(r.row(rTrap, 0.1, 0.1)), 6.4, 6.8); r.e.attackButton = true; auto y = r.row(rTrap, 3, 0); check("Trapezoid when open, V (simulated: -2.9)", y.back(), -3.1, -2.7); size_t t = 0; while (y[t] > -2.7) ++t; check("Slowest attack, seconds (1 in the manual)", (double) t / fs, 0.8, 1.4);
      r.e.attackButton = false; y = r.row(rTrap, 26, 0); size_t a = 0; while (a < y.size() && y[a] < -2.8) ++a; size_t b = a; while (b < y.size() && y[b] < 6.5) ++b; check("Slowest decay, seconds (over 15 in the manual, about)", (double) (b - a) / fs, 12, 22);
      p = bare(); pin(p, rFilter, cEnv); p.k[FResponse] = 10; p.k[FFreq] = 5; p.k[FLevel] = p.k[SignalLevel] = 10; Run s(p); auto shut = s.row(rEnv, 0.3, 1); s.e.attackButton = true; auto opened = s.row(rEnv, 0.3, 0.3); check("Closed envelope lets through, mV p.p. (5 in the manual)", 1000 * span(shut), 0, 6); check("Open envelope against its input (at least 1)", span(opened) / span(s.take(0.2, [](const Engine& e) { return e.column(cEnv); })), 1.5, 2.3); }

    std::puts("Ring modulator: alignment manual page 18");
    { Patch p = bare(); p.k[FResponse] = 10; p.k[FFreq] = 5; p.k[FLevel] = 10; p.k[RingLevel] = 10; pin(p, rFilter, cRingA); pin(p, rFilter, cRingB); Run r(p); auto y = r.row(rRing, 0.5, 2); auto in = r.take(0.5, [](const Engine& e) { return e.column(cRingA); }); check("Same sine on A and B: output pitch over input pitch", pitch(y) / pitch(in), 1.98, 2.02); check("Output at least as big as the input", span(y) / span(in), 1, 4);
      p.pin[rFilter][cRingB] = None; Run a(p); y = a.row(rRing, 0.5, 2); in = a.take(0.5, [](const Engine& e) { return e.column(cRingA); }); check("Input A alone, breakthrough in dB (50 to 60 down)", dB(span(y) / span(in)), -65, -45); }

    std::puts("Outputs, reverberation");
    { auto level = [](double k, double lev, double sine, int stick) { Patch p = bare(); p.k[O1Freq] = 7; p.k[O1Sine] = sine; p.k[Level1] = k; p.k[Pan1] = 0; p.k[Volume] = 7; pin(p, rSine, cOut1); if (stick) { pin(p, rStickY, cLevel1); p.k[StickY] = lev; p.k[RangeY] = 10; } Run r(p); return r; };
      auto loud = [](Run& r) { std::vector<double> o; float a, b; for (int i = 0; i < 24000; ++i) { r.e.process(nullptr, nullptr, &a, &b, 1); if (i > 12000) o.push_back(a); } return span(o); };
      auto r0 = level(10, 0, 5, 0), r1 = level(0, 0, 5, 0), r2 = level(0, 0.95, 5, 1), r3 = level(10, 0, 10, 0); const double full = loud(r0); check("Level 10 is loud (p.p., full scale is 2)", full, 0.3, 2); check("Level 0 is silent", loud(r1), 0, 2e-3); check("Level 0 opened by a positive voltage", loud(r2), 0.05 * full, full); check("Hard driven output stays inside the guard", loud(r3), 1.8, 2.6);
      Patch p = bare(); p.k[RevMix] = 0; p.k[RevLevel] = 10; p.k[O1Sine] = 7; p.k[O1Freq] = 6; pin(p, rSine, cReverb, White); Run d(p); auto y = d.row(rReverb, 0.3, 1), in = d.take(0.3, [](const Engine& e) { return e.column(cReverb); }); check("Reverb mix 0: dry gain (simulated: 2.6)", span(y) / span(in), 2.2, 2.8);
      p.k[RevMix] = 10; Run w(p); y = w.row(rReverb, 1, 1); check("Reverb mix 10: level, V p.p. (5 in the manual)", span(y), 1.5, 14);
      w.e.patch.pin[rSine][cReverb] = None; auto tail = w.row(rReverb, 3, 0.05); auto power = [&](double from) { double s = 0; for (int i = 0; i < 9600; ++i) { const double v = tail[(size_t) (from * fs) + (size_t) i]; s += v * v; } return s; }; check("Reverb time, seconds (2 in the manual)", 60 / (10 * std::log10(power(0.05) / power(0.85)) / 0.8), 1.3, 2.7); }

    std::puts("Matrix, keyboard, housekeeping");
    { Patch p = bare(); p.k[O1Ramp] = 6; pin(p, rRamp1, cOut1); auto one = span(Run(p).take(0.1, [](const Engine& e) { return e.column(cOut1); })); pin(p, rRamp1, cMeter); auto two = span(Run(p).take(0.1, [](const Engine& e) { return e.column(cOut1); })); check("A second pin loads the first (level left)", two / one, 0.4, 0.95);
      p = bare(); pin(p, rRamp1, cOut1); pin(p, rRamp2, cOut1); pin(p, rRamp2, cOut2); p.k[O2Ramp] = p.k[O1Ramp] = 6; p.k[O2Freq] = 0; check("Two rows sharing pins leak into each other, dB", dB(span(Run(p).take(0.05, [](const Engine& e) { return e.column(cOut2); })) / one), -40, -3);
      p = bare(); pin(p, rIn2, cO1, Red); pin(p, rTrap, cO1, White); check("Keyboard can be tuned", Engine::tuneKeys(p), 1, 1); double worst = 0, base = 0; for (int n : { 48, 60, 67, 72, 84 }) { Run r(p); r.e.noteOn(n, 0.8); r.e.patch.cable[pKeyGate][sAttack] = false; const double f = pitch(r.row(rRamp1, 0.6, 0.1)); if (n == 48) base = f; else worst = std::max(worst, std::abs(1200 * std::log2(f / base) - 100 * (n - 48))); } check("Tuned keyboard, worst error over three octaves, cents", worst, 0, 45); std::printf("      (the oscillator itself runs flat high up: the discharge takes time)\n"); }
    { Patch p = bare(); pin(p, rRamp1, cFilter); pin(p, rFilter, cOut1); pin(p, rNoise, cFilter); auto run = [&](int block) { Engine e; e.patch = p; e.prepare(fs); std::vector<float> l(6000), r(6000); for (int i = 0; i < 6000; i += block) e.process(nullptr, nullptr, &l[(size_t) i], &r[(size_t) i], std::min(block, 6000 - i)); return l; }; check("Block size does not change the sound", run(1) == run(977) && run(64) == run(500), 1, 1);
      Noise dice(3); double worst = 0; bool fine = true; const auto t0 = std::chrono::steady_clock::now(); double audio = 0; Engine e; e.prepare(44100);
      for (int k = 0; k < 150; ++k) { for (size_t i = 0; i < kKnobs; ++i) { const auto& d = defs()[i]; if (d.kind != Switch) e.patch.k[i] = d.low + (d.high - d.low) * (dice.flat() < 0.2 ? std::round(dice.flat()) : dice.flat()); } e.patch.k[Volume] = 7; for (auto& r : e.patch.pin) for (auto& c : r) c = dice.flat() < 0.12 ? (uint8_t) (1 + 2.99 * dice.flat()) : 0; for (auto& r : e.patch.cable) for (auto& c : r) c = dice.flat() < 0.25; if (k & 1) e.noteOn(40 + k % 40, 0.7); else e.allOff(); std::vector<float> l(4410), r(4410); e.process(nullptr, nullptr, l.data(), r.data(), 4410); audio += 0.1; for (size_t i = 0; i < l.size(); ++i) { fine &= std::isfinite(l[i]) && std::isfinite(r[i]); worst = std::max({ worst, (double) std::abs(l[i]), (double) std::abs(r[i]) }); } }
      check("150 random patches: every sample is a number", fine, 1, 1); check("150 random patches: loudest sample", worst, 0.05, 1.31); std::printf("      processor use with crowded patches: %.1f %% of one core\n", 100 * std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count() / audio); }
    { Patch p = bare(); p.k[Quality] = 1; p.k[O1Ramp] = 10; Run r(p); check("High quality keeps the pitch", pitch(r.row(rRamp1, 0.3)), 260, 263); Run h(bare(), 96000); check("At 96 kHz the factor halves", h.e.factor(), 2, 2); Engine q; q.prepare(fs); std::vector<float> l(4800), rr(4800); q.process(nullptr, nullptr, l.data(), rr.data(), 4800); double s = 0; for (float x : l) s = std::max(s, (double) std::abs(x)); check("No pins, no sound", s, 0, 1e-4); }
    std::printf(failed ? "\n%d checks FAILED\n" : "\nAll checks passed\n", failed); return failed != 0;
}
