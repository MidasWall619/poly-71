// Everything about the machine that no document settles, in one place, so that a recording can correct it.
// Facts from Con Brio's own spec sheet are in Oscillators.h and must not move here.
#pragma once
#include <cstdint>
namespace ads {
// Measured, not guessed: the notes of "Random Number demo" (Brian Kehew's video of the ADS 200R) climb past half the sample rate and
// fold back. Eleven of its notes and several of "Clear and Bright sequence" agree on 34.76 kHz, give or take 10 Hz; none fits 35.2 kHz.
constexpr double kMeasuredClock = 34760;
namespace guess {
constexpr int    kTick = 35;              // samples between looks of the control processor: 1 ms, the smallest time on its screen
constexpr double kPmCycles = 2.0;         // a modulator at full level pushes the phase by this many turns
constexpr int    kMixShift = 2;           // one oscillator at full level reaches a quarter of the converter's range
constexpr double kCorner = 15000;         // output filter: the spec sheet says 15 kHz bandwidth, not how steep
constexpr int    kOrder = 7;              // steepness of that filter (Butterworth poles)
constexpr int    kNoiseSteps = 64;        // new random values per turn of a pitched noise oscillator
constexpr double kPulseWidth = .25;       // the "pulse" waveform's high part
constexpr double kCoreCorner = 4;         // output transformer: lower corner in Hz
constexpr double kCoreCurve = 10;         // and how soon its iron saturates: about .6 % at 30 Hz, full level
}
// The same doubts, as switches on the SERVICE page.
struct Service {
    bool sheetClock = false;              // off: 34.76 kHz, measured on the ADS 200R. On: the 35.2 kHz printed on the ADS 100 sheet
    bool finePitch = false;               // off: steps of .134 Hz (17 bits over half the sample rate). On: .017 Hz, near the sheet's ".013"
    int  tableBits = 12;                  // waveform table: 2^n entries
    bool interpolate = false;             // read between the entries
    float pmCycles = (float) guess::kPmCycles;
    bool whiteNoise = false;              // off: noise follows the key
    bool filter = true, transformer = true;
};
}
