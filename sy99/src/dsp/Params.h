// Every voice parameter of the instrument, in one flat list. Values are stored the way the instrument's display
// shows them (signed where the display is signed); Formats.h translates to and from Yamaha's bytes.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

namespace kg {

struct Def { std::string id, name, label; int low, high, start; const char* const* words; int nWords; };

// ---- voice common ----
enum Common {
    Mode, Volume, BendRange, TouchBend,
    PmDev, PmDepth, AmDev, AmDepth, FmDev, FmDepth, PanLfoDev, PanLfoDepth, PanBiasDev, PanBiasDepth,
    CutDev, CutDepth, EgDev, EgDepth, VolDev, VolLow,
    Tuning, RandomPitch, PortaMode, PortaTime, TouchZone, TouchSplit,
    FxMode, Fx1Type, Fx1P1, Fx1L1 = Fx1P1 + 10, Fx1L2, Fx2Type, Fx2P1, Fx2L1 = Fx2P1 + 10, Fx2L2, Fx2Mix, Wet1, Wet2,
    Ctl1Dev, Ctl1Par, Ctl1Min, Ctl1Max, Ctl2Dev, Ctl2Par, Ctl2Min, Ctl2Max, FxLfoWave, FxLfoSpeed, FxLfoDelay, FxLfoPhase,
    kCommon
};
// ---- one element; AFM and AWM elements share these ----
enum Element {
    Level, Detune, Shift, NoteLow, NoteHigh, VelLow, VelHigh, Out1, Out2, Micro,
    SendLevel, SendVel, SendScale, Send1, Send2, Send3, Send4,
    PanSource, PanDepth, PanHold, PanR1, PanR2, PanR3, PanR4, PanRR1, PanRR2, PanL0, PanL1, PanL2, PanL3, PanL4, PanRL1, PanRL2, PanLoop,
    PitR1, PitR2, PitR3, PitRR, PitL0, PitL1, PitL2, PitL3, PitRL, PitRange, PitScale, PitVel,
    LfoSpeed, LfoDelay, LfoPm, LfoAm, LfoFm, LfoWave, LfoPhase,
    SubWave, SubSpeed, SubMode, SubTime, SubPm,
    F1Type, F1Cut, F1Ctrl, F1R1, F1R2, F1R3, F1R4, F1RR1, F1RR2, F1L0, F1L1, F1L2, F1L3, F1L4, F1RL1, F1RL2, F1Scale,
    F1B1, F1B2, F1B3, F1B4, F1O1, F1O2, F1O3, F1O4,
    F2Type, F2EndMark = F2Type + 24, Reso, FiltVel, FiltLfo,
    WaveBank, WaveNo, WaveFixed, WaveNote, WaveFine, WavePms,
    AmpMode, AmpR1, AmpR2, AmpR3, AmpR4, AmpRR, AmpL2, AmpL3, AmpScale, AmpB1, AmpB2, AmpB3, AmpB4, AmpO1, AmpO2, AmpO3, AmpO4,
    AmpVel, AmpVelRate, AmpAms,
    Algo, kElementOnly
};
constexpr int kFilterSize = F2Type - F1Type;
// ---- one AFM operator ----
enum Operator {
    R1, R2, R3, R4, RR1, RR2, L0, L1, L2, L3, L4, RL1, RL2, Loop, Hold, RateScale,
    Coarse, Fine, OpDetune, OpWave, Fixed, Sync, Phase,
    OpLevel, B1, B2, B3, B4, O1, O2, O3, O4,
    Vel, VelRate, Ams, Pms, PegSw,
    In1, In2, Gain1, Gain2, Dest, Acc, Corr, OpOn,
    kOperator
};
constexpr int kElement = kElementOnly + 6 * kOperator, kTotal = kCommon + 4 * kElement;
constexpr int elementAt(int e) { return kCommon + e * kElement; }
constexpr int opAt(int e, int op) { return elementAt(e) + kElementOnly + op * kOperator; }     // op 0 is operator 1

// ---- a drum voice: 61 keys from C1 ----
enum Drum { DrGroup, DrOut1, DrOut2, DrBank, DrWave, DrLevel, DrTune, DrShift, DrPan, kDrum };
constexpr int kDrumKeys = 61, kDrumLow = 36;
using DrumKit = std::array<std::array<int16_t, kDrum>, kDrumKeys>;

namespace words {
#define KG_WORDS(n, ...) inline const char* const n[] = { __VA_ARGS__ }
KG_WORDS(offOn, "off", "on"); KG_WORDS(mode, "1 AFM mono", "2 AFM mono", "4 AFM mono", "1 AFM poly", "2 AFM poly", "1 AWM poly", "2 AWM poly", "4 AWM poly", "1 AFM + 1 AWM", "2 AFM + 2 AWM", "Drum set");
KG_WORDS(porta, "fingered", "full time"); KG_WORDS(zone, "all", "top", "bottom", "split hi", "split lo"); KG_WORDS(fxMode, "off", "serial", "parallel");
KG_WORDS(lfo, "triangle", "saw down", "saw up", "square", "sine", "s & h"); KG_WORDS(sub, "triangle", "saw down", "square", "s & h"); KG_WORDS(subMode, "delay", "decay");
KG_WORDS(panSrc, "velocity", "note", "LFO"); KG_WORDS(loop, "S1", "S2", "S3", "S4"); KG_WORDS(range, "8 oct", "2 oct", "1 oct", "1/2 oct");
KG_WORDS(filter1, "thru", "LPF", "HPF"); KG_WORDS(filter2, "thru", "LPF"); KG_WORDS(ctrl, "EG", "LFO", "EG-VA"); KG_WORDS(bank, "preset", "card", "AFM", "yours");
KG_WORDS(normFix, "normal", "fixed"); KG_WORDS(ratioFix, "ratio", "fixed"); KG_WORDS(ampMode, "attack", "hold");
KG_WORDS(input, "off", "next op", "AWM", "bus 1", "bus 2", "bus 3", "FB 1", "FB 2", "FB 3", "sum", "noise"); KG_WORDS(dest, "-", "FB 1", "FB 2", "FB 3"); KG_WORDS(acc, "clear", "keep", "start", "add");
#undef KG_WORDS
}

inline const std::vector<Def>& defs() {
    static const std::vector<Def> all = [] {
        std::vector<Def> d; d.reserve((size_t) kTotal);
        std::string idPre, namePre;
        auto n = [&](const char* id, const char* label, int lo, int hi, int st) { d.push_back({ idPre + id, namePre + label, label, lo, hi, st, nullptr, 0 }); };
        auto w = [&](const char* id, const char* label, const char* const* list, int count, int st) { d.push_back({ idPre + id, namePre + label, label, 0, count - 1, st, list, count }); };
#define W(a) words::a, (int) (sizeof(words::a) / sizeof(words::a[0]))
        w("mode", "Voice mode", W(mode), 3); n("volume", "Volume", 0, 127, 127); n("bend", "Bend range", 0, 12, 2); n("atbend", "Touch bend", -12, 12, 0);
        n("pmdev", "Pitch mod ctrl", 0, 121, 1); n("pmdep", "Pitch mod depth", 0, 127, 64); n("amdev", "Amp mod ctrl", 0, 121, 12); n("amdep", "Amp mod depth", 0, 127, 0);
        n("fmdev", "Filt mod ctrl", 0, 121, 1); n("fmdep", "Filt mod depth", 0, 127, 0); n("pldev", "Pan LFO ctrl", 0, 121, 13); n("pldep", "Pan LFO depth", 0, 127, 0);
        n("pbdev", "Pan bias ctrl", 0, 121, 10); n("pbdep", "Pan bias depth", 0, 127, 0); n("codev", "Cutoff ctrl", 0, 121, 12); n("codep", "Cutoff depth", 0, 127, 0);
        n("egdev", "EG bias ctrl", 0, 121, 2); n("egdep", "EG bias depth", 0, 127, 0); n("vldev", "Volume ctrl", 0, 121, 14); n("vllow", "Volume low", 0, 127, 0);
        n("tuning", "Micro tuning", 0, 65, 2); n("random", "Random pitch", 0, 7, 0); w("portam", "Portamento", W(porta), 0); n("portat", "Porta time", 0, 127, 0);
        w("atzone", "Touch zone", W(zone), 0); n("atsplit", "Touch split", 0, 127, 60);
        w("fxmode", "Effect mode", W(fxMode), 0);
        auto fx = [&](const std::string& u, int type) {
            idPre = "fx" + u + "_"; namePre = "Effect " + u + " "; n("type", "Type", 1, 63, type);
            for (int i = 1; i <= 10; ++i) n(("p" + std::to_string(i)).c_str(), ("Param " + std::to_string(i)).c_str(), 0, 10000, 5000);
            n("l1", "Level 1", 0, 100, 100); n("l2", "Level 2", 0, 100, 100); idPre = namePre = "";
        };
        fx("1", 1); fx("2", 1);
        n("fxmix", "Effect 2 mix", 0, 100, 100); n("wet1", "Wet out 1", 0, 100, 25); n("wet2", "Wet out 2", 0, 100, 25);
        for (int i = 1; i <= 2; ++i) { idPre = "ctl" + std::to_string(i) + "_"; namePre = "Effect ctrl " + std::to_string(i) + " "; n("dev", "Source", 0, 124, 0); n("par", "Target", 0, 27, 0); n("min", "Min", 0, 99, 0); n("max", "Max", 0, 99, 99); }
        idPre = "fxlfo_"; namePre = "Effect LFO "; w("wave", "Wave", W(lfo), 0); n("speed", "Speed", 0, 99, 65); n("delay", "Delay", 0, 99, 0); n("phase", "Phase", 0, 99, 0);

        for (int e = 1; e <= 4; ++e) {
            const std::string eid = "e" + std::to_string(e) + "_", en = "E" + std::to_string(e) + " ";
            idPre = eid; namePre = en;
            n("level", "Level", 0, 127, 127); n("detune", "Detune", -7, 7, 0); n("shift", "Note shift", -64, 63, 0); n("nlow", "Note low", 0, 127, 0); n("nhigh", "Note high", 0, 127, 127);
            n("vlow", "Vel low", 1, 127, 1); n("vhigh", "Vel high", 1, 127, 127); w("out1", "Output 1", W(offOn), 1); w("out2", "Output 2", W(offOn), 1); w("micro", "Micro tune", W(offOn), 0);
            n("send", "Send level", 0, 127, 127); n("sendv", "Send vel", -7, 7, 0); n("sendk", "Send scale", -7, 7, 0);
            w("send1", "Send 1", W(offOn), 1); w("send2", "Send 2", W(offOn), 1); w("send3", "Send 3", W(offOn), 1); w("send4", "Send 4", W(offOn), 1);
            namePre = en + "Pan "; w("pan_src", "Source", W(panSrc), 0); n("pan_dep", "Depth", 0, 127, 0); n("pan_hold", "Hold", 0, 63, 0);
            for (const char* q : { "R1", "R2", "R3", "R4", "RR1", "RR2" }) n((std::string("pan_") + q).c_str(), q, 0, 63, 63);
            for (const char* q : { "L0", "L1", "L2", "L3", "L4", "RL1", "RL2" }) n((std::string("pan_") + q).c_str(), q, -32, 32, 0);
            w("pan_loop", "Loop", W(loop), 3);
            namePre = en + "Pitch EG "; for (const char* q : { "R1", "R2", "R3", "RR1" }) n((std::string("peg_") + q).c_str(), q, 0, 63, 63);
            for (const char* q : { "L0", "L1", "L2", "L3", "RL1" }) n((std::string("peg_") + q).c_str(), q, -64, 63, 0);
            w("peg_range", "Range", W(range), 0); n("peg_rs", "Scaling", -7, 7, 0); w("peg_vel", "Velocity", W(offOn), 0);
            namePre = en + "LFO "; n("lfo_speed", "Speed", 0, 99, 65); n("lfo_delay", "Delay", 0, 99, 0); n("lfo_pm", "Pitch mod", 0, 127, 0); n("lfo_am", "Amp mod", 0, 127, 0); n("lfo_fm", "Filter mod", 0, 127, 0);
            w("lfo_wave", "Wave", W(lfo), 0); n("lfo_phase", "Phase", 0, 99, 0);
            namePre = en + "Sub LFO "; w("sub_wave", "Wave", W(sub), 0); n("sub_speed", "Speed", 0, 127, 80); w("sub_mode", "Mode", W(subMode), 0); n("sub_time", "Time", 0, 99, 0); n("sub_pm", "Pitch mod", 0, 127, 0);
            for (int f = 1; f <= 2; ++f) {
                namePre = en + "Filter " + std::to_string(f) + " "; idPre = eid + "f" + std::to_string(f) + "_";
                if (f == 1) w("type", "Type", W(filter1), 0); else w("type", "Type", W(filter2), 0);
                n("cut", "Cutoff", 0, 127, 127); w("ctrl", "Control", W(ctrl), 1);
                for (const char* q : { "R1", "R2", "R3", "R4", "RR1", "RR2" }) n(q, q, 0, 63, 63);
                for (const char* q : { "L0", "L1", "L2", "L3", "L4", "RL1", "RL2" }) n(q, q, -64, 63, 0);
                n("rs", "Scaling", -7, 7, 0); const int bp[4] = { 36, 55, 77, 96 };
                for (int i = 0; i < 4; ++i) n(("bp" + std::to_string(i + 1)).c_str(), ("BP" + std::to_string(i + 1)).c_str(), 0, 127, bp[i]);
                for (int i = 0; i < 4; ++i) n(("of" + std::to_string(i + 1)).c_str(), ("Offs " + std::to_string(i + 1)).c_str(), -127, 127, 0);
            }
            idPre = eid; namePre = en + "Filter "; n("reso", "Resonance", 0, 99, 0); n("fvel", "Velocity", -7, 7, 0); n("flfo", "LFO sens", -7, 7, 0);
            namePre = en + "AWM "; w("w_bank", "Bank", W(bank), 0); n("w_no", "Wave", 1, 267, 1); w("w_fixed", "Pitch mode", W(normFix), 0); n("w_note", "Fixed note", 0, 127, 60); n("w_fine", "Fine", -64, 63, 0); n("w_pms", "Pitch sens", 0, 7, 0);
            w("w_mode", "EG mode", W(ampMode), 0); n("w_R1", "R1 / hold", 0, 63, 63); n("w_R2", "R2", 0, 63, 63); n("w_R3", "R3", 0, 63, 63); n("w_R4", "R4", 0, 63, 0); n("w_RR", "RR", 0, 63, 63); n("w_L2", "L2", 0, 63, 63); n("w_L3", "L3", 0, 63, 63);
            n("w_rs", "Scaling", -7, 7, 0); const int bp[4] = { 36, 55, 77, 96 };
            for (int i = 0; i < 4; ++i) n(("w_bp" + std::to_string(i + 1)).c_str(), ("BP" + std::to_string(i + 1)).c_str(), 0, 127, bp[i]);
            for (int i = 0; i < 4; ++i) n(("w_of" + std::to_string(i + 1)).c_str(), ("Offs " + std::to_string(i + 1)).c_str(), -127, 127, 0);
            n("w_vel", "Velocity", -7, 7, 0); w("w_velr", "Rate vel", W(offOn), 0); n("w_ams", "Amp sens", -7, 7, 0);
            namePre = en; n("algo", "Algorithm", 0, 45, 30);                                    // 0: routing drawn by hand
            for (int o = 1; o <= 6; ++o) {
                idPre = eid + "o" + std::to_string(o) + "_"; namePre = en + "OP" + std::to_string(o) + " ";
                for (const char* q : { "R1", "R2", "R3", "R4", "RR1", "RR2" }) n(q, q, 0, 63, q[1] == 'R' ? 45 : 63);
                for (const char* q : { "L0", "L1", "L2", "L3", "L4", "RL1", "RL2" }) n(q, q, 0, 63, q[0] == 'R' ? 0 : 63);
                w("loop", "Loop", W(loop), 3); n("hold", "Hold", 0, 63, 0); n("rs", "Scaling", -7, 7, 0);
                n("coarse", "Coarse", 0, 31, 1); n("fine", "Fine", 0, 99, 0); n("detune", "Detune", -15, 15, 0); n("wave", "Wave", 1, 16, 1); w("fixed", "Freq mode", W(ratioFix), 0); w("sync", "Phase sync", W(offOn), 1); n("phase", "Phase", 0, 127, 0);
                n("level", "Level", 0, 127, o == 1 ? 127 : 0);
                for (int i = 0; i < 4; ++i) n(("bp" + std::to_string(i + 1)).c_str(), ("BP" + std::to_string(i + 1)).c_str(), 0, 127, bp[i]);
                for (int i = 0; i < 4; ++i) n(("of" + std::to_string(i + 1)).c_str(), ("Offs " + std::to_string(i + 1)).c_str(), -127, 127, 0);
                n("vel", "Velocity", -7, 7, 0); w("velr", "Rate vel", W(offOn), 0); n("ams", "Amp sens", 0, 7, 0); n("pms", "Pitch sens", 0, 7, 0); w("peg", "Pitch EG", W(offOn), 1);
                w("in1", "Input 1", W(input), 0); w("in2", "Input 2", W(input), 0); n("g1", "In 1 gain", 0, 7, 7); n("g2", "In 2 gain", 0, 7, o == 6 ? 0 : 7);
                w("dest", "FB source", W(dest), 0); w("acc", "Sum", W(acc), 3); n("corr", "Level corr", 0, 7, 0); w("on", "On", W(offOn), 1);
            }
        }
#undef W
        return d;
    }();
    return all;
}

struct Program {
    std::string name = "Init Voice", group;
    std::vector<int16_t> v; DrumKit drum {};
    Program() { v.reserve((size_t) kTotal); for (auto& d : defs()) v.push_back((int16_t) d.start); for (int i = 0; i < kDrumKeys; ++i) drum[(size_t) i] = { 0, 1, 1, 0, 1, 127, 0, 0, 0 }; }
    int16_t& c(int p) { return v[(size_t) p]; }
    int16_t& e(int el, int p) { return v[(size_t) (elementAt(el) + p)]; }
    int16_t& o(int el, int op, int p) { return v[(size_t) (opAt(el, op) + p)]; }
    int c(int p) const { return v[(size_t) p]; }
    int e(int el, int p) const { return v[(size_t) (elementAt(el) + p)]; }
    int o(int el, int op, int p) const { return v[(size_t) (opAt(el, op) + p)]; }
};

// What a voice mode means: how many elements, which of them are AFM, and whether it plays one note at a time.
struct ModeInfo { int elements; bool afm[4]; bool mono; };
inline const ModeInfo& modeInfo(int m) {
    static const ModeInfo t[11] = { { 1, { true }, true }, { 2, { true, true }, true }, { 4, { true, true, true, true }, true }, { 1, { true }, false }, { 2, { true, true }, false },
        { 1, {}, false }, { 2, {}, false }, { 4, {}, false }, { 2, { true, false }, false }, { 4, { true, true, false, false }, false }, { 0, {}, false } };
    return t[std::clamp(m, 0, 10)];
}
} // namespace kg
