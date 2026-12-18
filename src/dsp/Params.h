// Polymoog emulation - parameter snapshot passed from the plugin to the engine.
// Units are musical (seconds, Hz, 0..1, 0..10 slider positions as printed on the panel).
#pragma once

namespace poly {

enum Wave { WaveSaw = 0, WaveRect = 1, WaveBoth = 2 };
enum PassMode { PassLow = 0, PassBand = 1, PassHigh = 2 };
enum Zone { ZoneLow = 0, ZoneHigh = 1, ZoneAll = 2 };

// The "Variable" section values (front panel sliders). In Preset state the
// engine substitutes the stored values of the selected Mode for these.
struct VarSections {
    // Sawtooth Rank Mix (level, 0..10) lower 2 octaves / upper 4 octaves
    float sawLevelLower = 7, sawLevelUpper = 7;
    // Rectangular Shape/Mod: pulse width 5..50 %, PWM amount 0..10, shared rate 0..10
    float rectShapeLower = 50, rectShapeUpper = 50, rectAmtLower = 0, rectAmtUpper = 0, rectRate = 5;
    // Sawtooth FM and Rectangular FM/PM (rate, amount 0..10)
    float sawFmRate = 7, sawFmAmt = 0, rectFmRate = 4, rectFmAmt = 0;
    // Sawtooth Rank Tune, semitones (+/- a sixth)
    float rankTune = 0;
    // Loudness Contour
    float kbDyn = 5, attack = 0, decayLower = 5, decayUpper = 5, sustain = 7;
    // VCF
    float cutoff = 5, emph = 0, kb = 5, modRate = 3, modAmt = 0, sh = 0,
          contAmt = 0, contAttack = 0, contDecay = 5, contSustain = 0;
};

struct Params {
    int voice = 1;                 // 1..8 = Modes, 9 = everything Variable
    int modeFilter = 1;            // fixed filter used while voice == 9
    bool varSawMix = false, varRect = false, varFm = false, varTune = false,
         varLoud = false, varVcf = false;
    VarSections var;

    // "Pre-set functions" (Preset = -1 means take the Mode's stored value)
    int waveLower = -1, waveUpper = -1;  // Wave
    int sawFoot = -1;                    // 0 = 8', 1 = 4'
    int rectFoot = -1;                   // 0 = 16', 1 = 8'
    int lock = -1;                       // 1 = Lock, 0 = Free
    int finalDecay = -1;                 // 1 = Lock, 0 = Manual (sustain pedal)

    // Tuning
    float fineTune = 0;      // semitones, +/-2
    float beat = 0;          // semitones, +/-0.5 (rect rank vs saw rank, Free only)
    float bendRange = 6;     // ribbon controller range, semitones
    float extGlide = 0;      // 0..10, glide of the mono keyboard bus (VCF KB / KB OUT)

    // Octave balance 0..10 (5 = nominal)
    float octBal[3] = {5, 5, 5};

    // Resonators
    int passMode = PassBand;
    float resCf[3] = {5, 5, 5}, resEmph[3] = {3, 3, 3}, resGain[3] = {5, 5, 5};
    int resZone = ZoneAll; bool resOn = true;

    // VCF routing
    bool vcfOn = true; int vcfKbZone = ZoneHigh; bool vcfSplit = false; bool singleTrig = false;

    // Master gain controls 0..10
    float gDirect = 0, gMode = 7, gRes = 0, gVcf = 0;
    float master = 0.8f;     // 0..1
};

} // namespace poly
