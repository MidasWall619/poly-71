// Opening the case: the parts you can swap in every ring, the test points you can clip wires to, and what a wire or a finger does to a circuit.
#pragma once
#include <cmath>
namespace nib {
constexpr int kParts = 6, kPoints = 4, kClips = 8;              // per ring, per ring, in all
enum Fit { Fitted, Pulled, Shorted };
struct PartInfo { const char* name; double stock; char unit; const char* job; };                     // unit: R ohms, F farads, L henries
inline constexpr PartInfo kPart[8][kParts] = {
    { { "LINE", 600, 'R', "Series resistance of the line the signal comes in on." }, { "CARRIER LINE", 600, 'R', "Series resistance of the carrier generator. Small values slam the rectifiers." }, { "WINDINGS", 30, 'R', "Copper resistance from each end of a winding to its middle." }, { "RECEIVER", 600, 'R', "What the ring has to drive." }, { "CORE 1", 1.74, 'L', "Iron in the first transformer. Less of it loses the bass and bends what is left." }, { "CORE 2", 1.74, 'L', "Iron in the second transformer." } },
    { { "SIGNAL SOURCE", 600, 'R', "Resistance behind the signal winding." }, { "CARRIER SOURCE", 600, 'R', "Resistance behind the carrier winding." }, { "SIGNAL POT", 1000, 'R', "Balance pot across the signal winding." }, { "CARRIER POT", 1000, 'R', "Balance pot across the carrier winding." }, { "LOAD", 10000, 'R', "What the ring has to drive." }, { "CORES", 6.8, 'L', "Iron in both transformers." } },
    { { "C42", 2.5e-6, 'F', "Lets the signal in, keeps direct current out." }, { "R108", 6800, 'R', "Holds the signal down to what the transistors can take. Small values are fuzz." }, { "C44", 2.5e-6, 'F', "Lets the carrier in." }, { "R112", 6800, 'R', "Holds the carrier down." }, { "R117", 1000, 'R', "With R118, keeps the carrier pair straight. Shorted, the carrier turns square." }, { "R113", 47000, 'R', "Load of the crossed transistors: their gain." } },
    { { "C18", 5e-6, 'F', "With C19, lets the signal in." }, { "R30", 47000, 'R', "Holds the signal down to millivolts. Small values are fuzz." }, { "R3", 220, 'R', "The other half of that divider." }, { "C20", 5e-6, 'F', "With C21, lets the carrier in." }, { "R32", 18000, 'R', "Turns the carrier into a current." }, { "R16", 180000, 'R', "Feedback of the output amplifier: its gain." } },
    { { "INPUT CAP", .33e-6, 'F', "Lets the signal in." }, { "PREAMP 47K", 47000, 'R', "Feedback of the preamplifier. Pulled, it runs flat out." }, { "GATE CAP", 20e-6, 'F', "Remembers that you are playing. Make it tiny and the squelch chops at the pitch of the note." }, { "GATE BLEED", 10000, 'R', "How fast the squelch forgets you." }, { "CHIP LOAD", 3300, 'R', "Load of the 1495 multiplier." }, { "OUTPUT 47K", 47000, 'R', "Feedback of the output amplifier." } },
    { { "PREAMP 220K", 220000, 'R', "Feedback of the 741. Pulled, it runs flat out." }, { "BASS CAP", 10e-6, 'F', "Lets the preamplifier boost the low notes too." }, { "TONE CAP", .1e-6, 'F', "Darkens the output. Pull it for a bright Analyzer." }, { "FILTER 33K", 33000, 'R', "Corner of the filter, when its switch is in." }, { "FILTER CAPS", .1e-6, 'F', "The filter's three capacitors, all at once." }, { "FILTER 4.7K", 4700, 'R', "The bump at the filter's corner. Small values ring." } },
    { { "X CAP", .47e-6, 'F', "Lets the signal in." }, { "X 68K", 68000, 'R', "Holds the signal down for the 3080. Small values are fuzz." }, { "Y CAP", .47e-6, 'F', "Lets the carrier in." }, { "Y 47K", 47000, 'R', "Holds the carrier down for the steering pair." }, { "TAIL 2.2K", 2200, 'R', "Sets the current being steered. Off its value, the two paths no longer cancel." }, { "FEEDBACK 68K", 68000, 'R', "Gain of the bent path. Off its value, the two paths no longer cancel." } },
    { { "INPUT CAP", .1e-6, 'F', "Lets the signal in." }, { "DRIVE", 10000, 'R', "Gain of the drive stage. Pulled, it runs flat out." }, { "SIGNAL R", 10000, 'R', "Holds the signal down for the ring. Small values are fuzz." }, { "CARRIER CAP", 10e-6, 'F', "Lets the carrier in." }, { "CARRIER R", 10000, 'R', "Holds the carrier down. Small values make it square." }, { "TOP CAP", 1e-9, 'F', "Takes the top off the output." } },
};
constexpr const char* kPointName[kPoints] = { "SIGNAL", "CARRIER", "CORE", "OUT" };
// Points: ring * 4 + 0 to 3, then these, which push but cannot be pushed.
enum Outside { oPlus = 8 * kPoints, oMinus, oGround, oInput, oCar1, oCar2, oLfo, oHiss, kAllPoints };
constexpr const char* kOutsideName[kAllPoints - oPlus] = { "+12 V", "-12 V", "GROUND", "INPUT", "CARRIER 1", "CARRIER 2", "LFO", "HISS" };
constexpr const char* kOutsideId[kAllPoints - oPlus] = { "plus", "minus", "ground", "input", "car1", "car2", "lfo", "hiss" };

// knob 0 to 1, the stock part in the middle, fifty times smaller or larger at the ends
inline double partValue(int ring, int p, double knob, int fit) {
    const auto& i = kPart[ring][p]; if (fit == Pulled) return i.unit == 'F' ? 1e-15 : 1e9; if (fit == Shorted) return i.unit == 'F' ? 1e3 : i.unit == 'R' ? 1 : 1e-6;
    return std::abs(knob - .5) < 1e-4 ? i.stock : i.stock * std::pow(50.0, 2 * knob - 1);
}
inline double clipOhms(double strength) { return std::pow(10.0, 6.5 - 4.5 * strength); }        // 3.2 megohms to 100 ohms

// What a circuit shows at its four points, and what hangs on them. Passing a voltage through it, with the resistance behind it, gives the voltage that is
// really there: nothing attached, nothing changes; a strong point wins over a weak one.
struct Probe {
    double seen[kPoints] {}, behind[kPoints] { 1e3, 1e3, 1e3, 1e3 }, amps[kPoints] {}, siemens[kPoints] {};
    double operator()(int k, double v, double ohms) { seen[k] = v; behind[k] = ohms; return siemens[k] > 0 ? (v / ohms + amps[k]) / (1 / ohms + siemens[k]) : v; }
};
struct Bent { double v[kParts] {}; double supply = 1; Probe at; };
}
