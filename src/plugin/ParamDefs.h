// Parameter table shared by the processor and the editor.
#pragma once
#include <juce_audio_processors/juce_audio_processors.h>

namespace pdefs {

enum class Kind { Slider, Choice, Toggle };

struct Def {
    const char* id;
    const char* name;      // full name shown in the DAW
    const char* label;     // short panel label
    Kind kind;
    float lo, hi, def;
    const char* choices;   // '|'-separated for Choice
};

// Panel sections, left to right like the original front panel.
inline const std::vector<std::pair<const char*, std::vector<Def>>>& sections() {
    static const std::vector<std::pair<const char*, std::vector<Def>>> s = {
      { "TUNING", {
        { "fineTune", "Fine Tune", "FINE", Kind::Slider, -2, 2, 0, nullptr },
        { "beat", "Beat", "BEAT", Kind::Slider, -0.5f, 0.5f, 0, nullptr },
        { "extGlide", "Ext KB Glide", "GLIDE", Kind::Slider, 0, 10, 0, nullptr },
        { "bendRange", "Ribbon Range", "RIBBON", Kind::Slider, 0, 12, 6, nullptr },
      }},
      { "MASTER GAIN", {
        { "gDirect", "Direct Gain", "DIRECT", Kind::Slider, 0, 10, 0, nullptr },
        { "gMode", "Mode Gain", "MODE", Kind::Slider, 0, 10, 7, nullptr },
        { "gRes", "Resonator Gain", "RES", Kind::Slider, 0, 10, 0, nullptr },
        { "gVcf", "VCF Gain", "VCF", Kind::Slider, 0, 10, 0, nullptr },
        { "master", "Master Volume", "VOL", Kind::Slider, 0, 1, 0.8f, nullptr },
      }},
      { "OCTAVE BAL", {
        { "octBal1", "Octave Balance 1-2", "1-2", Kind::Slider, 0, 10, 5, nullptr },
        { "octBal2", "Octave Balance 3-4", "3-4", Kind::Slider, 0, 10, 5, nullptr },
        { "octBal3", "Octave Balance 5-6", "5-6", Kind::Slider, 0, 10, 5, nullptr },
      }},
      { "KEYBOARD WAVE / FOOTAGE", {
        { "waveLower", "Waveshape Lower", "LOWER", Kind::Choice, 0, 3, 0, "Preset|Saw|Rect|Both" },
        { "waveUpper", "Waveshape Upper", "UPPER", Kind::Choice, 0, 3, 0, "Preset|Saw|Rect|Both" },
        { "sawFoot", "Saw Rank Footage", "SAW FT", Kind::Choice, 0, 2, 0, "Preset|8'|4'" },
        { "rectFoot", "Rect Rank Footage", "RECT FT", Kind::Choice, 0, 2, 0, "Preset|16'|8'" },
        { "lock", "Rank Lock", "LOCK", Kind::Choice, 0, 2, 0, "Preset|Lock|Free" },
      }},
      { "SAW RANK MIX", {
        { "varSawMix", "Saw Mix Var", "VAR", Kind::Toggle, 0, 1, 0, nullptr },
        { "sawLevelLower", "Saw Level Lower", "LOWER", Kind::Slider, 0, 10, 7, nullptr },
        { "sawLevelUpper", "Saw Level Upper", "UPPER", Kind::Slider, 0, 10, 7, nullptr },
      }},
      { "SAW RANK TUNE", {
        { "varTune", "Rank Tune Var", "VAR", Kind::Toggle, 0, 1, 0, nullptr },
        { "rankTune", "Saw Rank Tune", "TUNE", Kind::Slider, -9, 9, 0, nullptr },
      }},
      { "VOICE", {
        { "voice", "Voice", "VOICE", Kind::Choice, 0, 8, 0, "1 Strings|2 Piano|3 Organ|4 Harpsi|5 Funk|6 Clav|7 Vibes|8 Brass|9 Variable" },
        { "modeFilter", "Voice 9 Mode Filter", "V9 FILTER", Kind::Choice, 0, 7, 0, "Strings|Piano|Organ|Harpsi|Funk|Clav|Vibes|Brass" },
      }},
      { "RECT SHAPE / MOD", {
        { "varRect", "Rect Shape Var", "VAR", Kind::Toggle, 0, 1, 0, nullptr },
        { "rectShapeLower", "Rect Shape Lower", "SHAPE L", Kind::Slider, 5, 50, 50, nullptr },
        { "rectAmtLower", "Rect Mod Lower", "AMT L", Kind::Slider, 0, 10, 0, nullptr },
        { "rectShapeUpper", "Rect Shape Upper", "SHAPE U", Kind::Slider, 5, 50, 50, nullptr },
        { "rectAmtUpper", "Rect Mod Upper", "AMT U", Kind::Slider, 0, 10, 0, nullptr },
        { "rectRate", "Rect Mod Rate", "RATE", Kind::Slider, 0, 10, 5, nullptr },
      }},
      { "SAW FM  /  RECT FM-PM", {
        { "varFm", "FM Var", "VAR", Kind::Toggle, 0, 1, 0, nullptr },
        { "sawFmRate", "Saw FM Rate", "RATE", Kind::Slider, 0, 10, 7, nullptr },
        { "sawFmAmt", "Saw FM Amount", "AMT", Kind::Slider, 0, 10, 0, nullptr },
        { "rectFmRate", "Rect FM/PM Rate", "RATE", Kind::Slider, 0, 10, 4, nullptr },
        { "rectFmAmt", "Rect FM/PM Amount", "AMT", Kind::Slider, 0, 10, 0, nullptr },
      }},
      { "LOUDNESS CONTOUR", {
        { "varLoud", "Loudness Var", "VAR", Kind::Toggle, 0, 1, 0, nullptr },
        { "kbDyn", "KB Dynamics", "KB DYN", Kind::Slider, 0, 10, 5, nullptr },
        { "attack", "Attack", "ATTACK", Kind::Slider, 0, 10, 0, nullptr },
        { "decayLower", "Decay/Release Lower", "D/R L", Kind::Slider, 0, 10, 5, nullptr },
        { "decayUpper", "Decay/Release Upper", "D/R U", Kind::Slider, 0, 10, 5, nullptr },
        { "sustain", "Sustain", "SUSTAIN", Kind::Slider, 0, 10, 7, nullptr },
        { "finalDecay", "Final Decay", "FINAL DEC", Kind::Choice, 0, 2, 0, "Preset|Lock|Manual" },
      }},
      { "RESONATORS", {
        { "resOn", "Resonators On", "ON", Kind::Toggle, 0, 1, 1, nullptr },
        { "passMode", "Pass Mode", "PASS", Kind::Choice, 0, 2, 1, "Low|Band|High" },
        { "resZone", "Resonator Keyboard", "KEYBD", Kind::Choice, 0, 2, 2, "Low|High|All" },
        { "resCf1", "Res Low CF", "CF 60", Kind::Slider, 0, 10, 5, nullptr },
        { "resEmph1", "Res Low Emph", "EMPH", Kind::Slider, 0, 10, 3, nullptr },
        { "resGain1", "Res Low Gain", "GAIN", Kind::Slider, 0, 10, 5, nullptr },
        { "resCf2", "Res Mid CF", "CF 300", Kind::Slider, 0, 10, 5, nullptr },
        { "resEmph2", "Res Mid Emph", "EMPH", Kind::Slider, 0, 10, 3, nullptr },
        { "resGain2", "Res Mid Gain", "GAIN", Kind::Slider, 0, 10, 5, nullptr },
        { "resCf3", "Res High CF", "CF 1.5K", Kind::Slider, 0, 10, 5, nullptr },
        { "resEmph3", "Res High Emph", "EMPH", Kind::Slider, 0, 10, 3, nullptr },
        { "resGain3", "Res High Gain", "GAIN", Kind::Slider, 0, 10, 5, nullptr },
      }},
      { "VOLTAGE CONTROLLED FILTER", {
        { "vcfOn", "VCF On", "ON", Kind::Toggle, 0, 1, 1, nullptr },
        { "varVcf", "VCF Var", "VAR", Kind::Toggle, 0, 1, 0, nullptr },
        { "vcfKbZone", "VCF Keyboard", "KB L/H", Kind::Choice, 0, 1, 1, "Low|High" },
        { "vcfSplit", "VCF All/Split", "SPLIT", Kind::Toggle, 0, 1, 0, nullptr },
        { "singleTrig", "Single Trigger", "SINGLE", Kind::Toggle, 0, 1, 0, nullptr },
        { "cutoff", "VCF Cutoff", "CUTOFF", Kind::Slider, 0, 10, 5, nullptr },
        { "emph", "VCF Emphasis", "EMPH", Kind::Slider, 0, 10, 0, nullptr },
        { "kb", "VCF Keyboard Amount", "KB", Kind::Slider, 0, 10, 5, nullptr },
        { "modRate", "VCF Mod Rate", "RATE", Kind::Slider, 0, 10, 3, nullptr },
        { "modAmt", "VCF Mod Amount", "AMT", Kind::Slider, 0, 10, 0, nullptr },
        { "sh", "VCF Sample & Hold", "S&H", Kind::Slider, 0, 10, 0, nullptr },
        { "contAmt", "Contour Amount", "CONT AMT", Kind::Slider, 0, 10, 0, nullptr },
        { "contAttack", "Contour Attack", "ATTACK", Kind::Slider, 0, 10, 0, nullptr },
        { "contDecay", "Contour Decay", "DECAY", Kind::Slider, 0, 10, 5, nullptr },
        { "contSustain", "Contour Sustain", "SUSTAIN", Kind::Slider, 0, 10, 0, nullptr },
      }},
    };
    return s;
}

inline juce::AudioProcessorValueTreeState::ParameterLayout makeLayout() {
    juce::AudioProcessorValueTreeState::ParameterLayout layout;
    for (auto& sec : sections())
        for (auto& d : sec.second) {
            const juce::ParameterID pid { d.id, 1 };
            if (d.kind == Kind::Slider)
                layout.add(std::make_unique<juce::AudioParameterFloat>(pid, d.name,
                    juce::NormalisableRange<float>(d.lo, d.hi, 0.f), d.def));
            else if (d.kind == Kind::Toggle)
                layout.add(std::make_unique<juce::AudioParameterBool>(pid, d.name, d.def > 0.5f));
            else
                layout.add(std::make_unique<juce::AudioParameterChoice>(pid, d.name,
                    juce::StringArray::fromTokens(d.choices, "|", ""), (int)d.def));
        }
    return layout;
}

} // namespace pdefs
