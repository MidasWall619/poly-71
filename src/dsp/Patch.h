// Goom patch bay: ARP 2600-style semi-modular routing.
//
// Every input jack is "normalled": with no cable in it, it carries the
// signal the original Polymoog hard-wires there. Plugging a cable into an
// input breaks that normal and feeds it from the chosen output instead.
// Outputs can feed any number of inputs (built-in multiples); each input
// takes one cable. Audio-rate outputs reach their inputs one sample late,
// which makes feedback patches stable and is inaudible otherwise.
#pragma once

namespace poly {

enum Src {
    SrcDirect = 0, SrcSawSum, SrcRectSum, SrcMode, SrcRes, SrcVcf, SrcRing, SrcMix,
    SrcNoise, SrcLfoSawFm, SrcLfoRect, SrcLfoPwm, SrcLfoVcf, SrcSH, SrcContour,
    SrcKbCv, SrcGate, SrcRibbon, SrcWheel, SrcFollower,
    kNumSrc
};

enum Dst {
    DstVcfIn = 0, DstResIn, DstModeIn, DstRingA, DstRingB, DstShIn, DstShClock, DstContourTrig,
    DstVcfCv, DstEmphCv, DstResCv, DstSawPitch, DstRectPitch, DstPwm, DstAmp,
    kNumDst
};

struct JackInfo { const char* label; const char* tip; };

inline const JackInfo& srcInfo(int i) {
    static const JackInfo s[kNumSrc] = {
        { "DIRECT", "Sum of all keys, unfiltered" },
        { "SAW RANK", "Sum of the sawtooth rank only" },
        { "RECT RANK", "Sum of the rectangular rank only" },
        { "MODE", "Mode filter board output" },
        { "RES", "Resonator output" },
        { "VCF", "VCF output" },
        { "RING", "Ring modulator output" },
        { "MIX", "Final mix (before master volume)" },
        { "NOISE", "White noise" },
        { "SAW FM LFO", "Sawtooth FM modulation oscillator, +/-1" },
        { "RECT LFO", "Rectangular FM/PM modulation oscillator, +/-1" },
        { "PWM LFO", "Pulse-width modulation oscillator, +/-1" },
        { "VCF LFO", "VCF modulation oscillator #5, +/-1" },
        { "S&H", "Sample & hold output" },
        { "CONTOUR", "VCF contour generator, 0..1" },
        { "KB CV", "Mono keyboard bus, 1 unit per octave from C4" },
        { "GATE", "1 while any VCF-zone key is held" },
        { "RIBBON", "Ribbon / pitch bend, +/-1" },
        { "WHEEL", "Mod wheel (MOD AMT pedal), 0..1" },
        { "FOLLOWER", "Envelope follower on the Direct sum, 0..1" },
    };
    return s[i];
}

inline const JackInfo& dstInfo(int i) {
    static const JackInfo d[kNumDst] = {
        { "VCF IN", "VCF audio input (normal: keys in the VCF zone)" },
        { "RES IN", "Resonator audio input (normal: keys in the RES zone)" },
        { "MODE IN", "Mode filter input (normal: articulator sum)" },
        { "RING A", "Ring modulator input A (normal: saw rank)" },
        { "RING B", "Ring modulator input B (normal: rect rank)" },
        { "S&H IN", "Sample & hold signal (normal: noise)" },
        { "S&H CLK", "Sample & hold clock, samples on rising zero cross (normal: VCF LFO)" },
        { "TRIG", "VCF contour trigger (normal: keyboard gate)" },
        { "VCF CV", "VCF cutoff CV, scaled by its attenuator" },
        { "EMPH CV", "VCF emphasis CV, scaled by its attenuator" },
        { "RES CV", "Resonator frequency CV (all three bands)" },
        { "SAW PITCH", "Sawtooth rank master clock FM (audio rate ok)" },
        { "RECT PITCH", "Rectangular rank master clock FM (audio rate ok)" },
        { "PWM CV", "Pulse width CV, all keys" },
        { "AMP CV", "Output VCA CV (tremolo, gating)" },
    };
    return d[i];
}

} // namespace poly
