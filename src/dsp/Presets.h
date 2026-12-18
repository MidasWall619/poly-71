// Polymoog emulation - the eight factory Modes ("Presets").
//
// The original stored these in the Master Preset logic as fixed resistor
// networks; the exact slider-equivalent values are not published. Values here
// are reconstructed from the Owner's Manual descriptions (pp. 4-8, 15-27) and
// the per-mode facts it states (e.g. Vibes uses only the square rank; Brass has
// vibrato and a sharp attack; Funk has chorus-like modulation; VCF voices 2, 3,
// 6, 7, 8 use the contour; VCF voice 5 is sample & hold). The fixed Mode filter
// for each is the exact circuit from the service manual (ModeFilterCoefs.h).
#pragma once
#include "Params.h"

namespace poly {

struct ModePreset {
    const char* name;
    int waveLower, waveUpper, sawFoot, rectFoot, lock, finalDecay;
    VarSections v;
    float articulatorRatio;   // per-key articulator low-pass, as a multiple of the key's fundamental
    float modeLevel;          // Mode input level (board #8 R21-R28 network into the 75k summer, plus the
                              // Preset Gain Select trim), normalised so the eight Modes sit at similar loudness
};

// VarSections field order:
// sawLevelLower, sawLevelUpper, rectShapeLower, rectShapeUpper, rectAmtLower, rectAmtUpper, rectRate,
// sawFmRate, sawFmAmt, rectFmRate, rectFmAmt, rankTune,
// kbDyn, attack, decayLower, decayUpper, sustain,
// cutoff, emph, kb, modRate, modAmt, sh, contAmt, contAttack, contDecay, contSustain
static const ModePreset kModes[8] = {
    { "Strings", WaveBoth, WaveBoth, 0, 1, 0, 1,
      { 6, 7, 30, 30, 6, 6, 4.5f,   6.5f, 2.0f, 5.5f, 3.0f, 0,
        8, 3.5f, 5.5f, 5.5f, 9,     3.5f, 2, 6, 2, 0, 0, 6, 6.5f, 6, 6 },
      6.0f, 2.70f },
    { "Piano", WaveBoth, WaveSaw, 0, 1, 0, 0,
      { 7, 7, 40, 40, 0, 0, 3,      6, 0, 5, 0, 0,
        0, 0, 7, 6.5f, 0,           3, 3, 7, 2, 0, 0, 6, 0, 6, 0 },
      10.0f, 3.30f },
    { "Organ", WaveRect, WaveBoth, 1, 0, 1, 0,
      { 4, 4, 50, 50, 0, 0, 3,      6, 0, 5, 0, 0,
        3, 0, 6, 6, 10,             3, 4, 7, 2, 0, 0, 7, 0, 4, 0 },
      12.0f, 0.47f },
    { "Harpsi", WaveBoth, WaveBoth, 1, 1, 1, 0,
      { 7, 7, 12, 12, 0, 0, 3,      6, 0, 5, 0, 0,
        2, 0, 5.5f, 5, 0,           3, 4, 7, 2, 0, 0, 6, 4.5f, 5, 0 },
      20.0f, 4.25f },
    { "Funk", WaveBoth, WaveBoth, 0, 1, 0, 0,
      { 6, 6, 20, 20, 8, 8, 7.5f,   6, 0, 6.5f, 4, 0,
        4, 0, 4.5f, 4, 4,           5, 7, 5, 6, 0, 8, 0, 0, 4, 0 },
      8.0f, 1.36f },
    { "Clav", WaveRect, WaveRect, 0, 1, 1, 0,
      { 5, 5, 10, 10, 0, 0, 3,      6, 0, 5, 0, 0,
        0, 0, 4, 3.5f, 0,           3, 6, 6, 2, 0, 0, 7, 0, 3.5f, 0 },
      16.0f, 5.90f },
    { "Vibes", WaveRect, WaveRect, 0, 1, 1, 1,
      { 0, 0, 50, 50, 0, 0, 3,      6, 0, 5, 0, 0,
        3, 0, 7.5f, 7, 0,           3, 2, 7, 2, 0, 0, 5, 0, 7, 0 },
      4.0f, 2.60f },
    { "Brass", WaveSaw, WaveBoth, 0, 1, 1, 0,
      { 8, 8, 40, 40, 0, 0, 3,      7, 3, 5, 0, 0,
        5, 1.5f, 4.5f, 4.5f, 8,     3, 4, 6, 2, 0, 0, 8, 4.5f, 5, 4 },
      10.0f, 2.80f },
};

} // namespace poly
