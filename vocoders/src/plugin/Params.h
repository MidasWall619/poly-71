// One table per plugin: every control, how it reaches the engine, and the factory presets.
#pragma once
#include <juce_audio_processors/juce_audio_processors.h>
#include <functional>
#include <vector>
#include "dsp/Engines.h"

#if VOC_RACK
using Engine = voc::RackEngine;
using EngineParams = voc::RackParams;
#else
using Engine = voc::SynthEngine;
using EngineParams = voc::SynthParams;
#endif

namespace params {

enum class Kind { Slider, Switch, Choice };
struct Def {
    juce::String id, name; Kind kind; float lo, hi, def; juce::StringArray choices;
    std::function<void(EngineParams&, float)> set;
};
struct Preset { const char* name; std::vector<std::pair<const char*, float>> values; };

inline const std::vector<Def>& defs() {
    static const std::vector<Def> all = [] {
        std::vector<Def> d;
        using P = EngineParams;
        auto slider = [&](juce::String id, juce::String name, float def, std::function<void(P&, float)> f, float lo = 0, float hi = 10) { d.push_back({id, name, Kind::Slider, lo, hi, def, {}, std::move(f)}); };
        auto sw = [&](juce::String id, juce::String name, bool def, std::function<void(P&, float)> f) { d.push_back({id, name, Kind::Switch, 0, 1, def ? 1.f : 0.f, {}, std::move(f)}); };
        auto choice = [&](juce::String id, juce::String name, juce::StringArray c, int def, std::function<void(P&, float)> f) { d.push_back({id, name, Kind::Choice, 0, (float)c.size() - 1, (float)def, c, std::move(f)}); };

        for (int i = 0; i < 11; ++i)
            slider("char" + juce::String(i + 1), "Voice Character " + juce::String(i + 1), 10, [i](P& p, float v) { p.fader[i] = v * 0.1; });
#if VOC_RACK
        slider("micLevel", "Microphone Level", 5, [](P& p, float v) { p.micLevel = v * 0.1; });
        slider("carLevel", "Instrument Level", 5, [](P& p, float v) { p.carLevel = v * 0.1; });
        sw("guitar", "Guitar Input", false, [](P& p, float v) { p.guitar = v > .5f; });
        slider("harmonics", "Harmonics", 0, [](P& p, float v) { p.harmonics = v * 0.1; });
        slider("balance", "Balance", 10, [](P& p, float v) { p.balance = v * 0.1; });
        slider("volume", "Volume", 7, [](P& p, float v) { p.volume = v * 0.1; });
        sw("ensemble", "Ensemble", true, [](P& p, float v) { p.ensemble = v > .5f; });
        sw("hold", "Hold", false, [](P& p, float v) { p.hold = v > .5f; });
        sw("direct", "Direct", false, [](P& p, float v) { p.direct = v > .5f; });
        const char* src[] = {"Main L", "Main R", "Side L", "Side R", "Tone", "Noise"};
        const float mod[] = {5, 5, 0, 0, 0, 0}, car[] = {0, 0, 5, 5, 6, 0};
        const int nSrc = voc::kNumRackSources;
        choice("toneRoot", "Tone Root", [] { juce::StringArray a; for (int n = 24; n <= 72; ++n) a.add(juce::MidiMessage::getMidiNoteName(n, true, true, 3)); return a; }(), 21, [](P& p, float v) { p.toneRoot = 24 + juce::roundToInt(v); });
        choice("toneChord", "Tone Chord", {"Single", "Octave", "Fifth", "Major", "Minor", "Major 7", "Minor 7"}, 4, [](P& p, float v) { p.toneChord = juce::roundToInt(v); });
#else
        slider("balDirect", "Direct Mic", 0, [](P& p, float v) { p.balDirect = v * 0.1; });
        slider("balHuman", "Human Voice Level", 9, [](P& p, float v) { p.balHuman = v * 0.1; });
        slider("balStrings", "Strings Level", 9, [](P& p, float v) { p.balStrings = v * 0.1; });
        slider("vibRate", "Vibrato Rate", 4, [](P& p, float v) { p.vibRate = v * 0.1; });
        slider("vibDelay", "Vibrato Delay Time", 2, [](P& p, float v) { p.vibDelay = v * 0.1; });
        slider("vibDepth", "Vibrato Depth", 3, [](P& p, float v) { p.vibDepth = v * 0.1; });
        slider("vocTone", "Vocoder Tone", 10, [](P& p, float v) { p.vocTone = v * 0.1; });
        slider("micLevel", "Mic Level", 5, [](P& p, float v) { p.micLevel = v * 0.1; });
        sw("vocLower", "Vocoder Lower", true, [](P& p, float v) { p.vocLower = v > .5f; });
        sw("vocUpper", "Vocoder Upper", true, [](P& p, float v) { p.vocUpper = v > .5f; });
        sw("vocEnsemble", "Vocoder Ensemble", true, [](P& p, float v) { p.vocEnsemble = v > .5f; });
        sw("hvMale8L", "Male 8' Lower", true, [](P& p, float v) { p.hvMale8L = v > .5f; });
        sw("hvMale4L", "Male 4' Lower", false, [](P& p, float v) { p.hvMale4L = v > .5f; });
        sw("hvMale8U", "Male 8' Upper", true, [](P& p, float v) { p.hvMale8U = v > .5f; });
        sw("hvFemale4U", "Female 4' Upper", true, [](P& p, float v) { p.hvFemale4U = v > .5f; });
        sw("hvEnsemble", "Human Voice Ensemble", true, [](P& p, float v) { p.hvEnsemble = v > .5f; });
        slider("hvAttack", "Human Voice Attack", 3, [](P& p, float v) { p.hvAttack = v * 0.1; });
        slider("release", "Release", 4, [](P& p, float v) { p.release = v * 0.1; });
        slider("strAttack", "Strings Attack", 1, [](P& p, float v) { p.strAttack = v * 0.1; });
        slider("strTone", "Strings Tone", 7, [](P& p, float v) { p.strTone = v * 0.1; });
        sw("strLower", "Strings Lower", false, [](P& p, float v) { p.strLower = v > .5f; });
        sw("strUpper", "Strings Upper", false, [](P& p, float v) { p.strUpper = v > .5f; });
        slider("pitchTime", "Pitch Shift Time", 3, [](P& p, float v) { p.pitchTime = v * 0.1; });
        slider("pitchSet", "Pitch Set", 3, [](P& p, float v) { p.pitchSet = v * 0.1; });
        slider("pitchShift", "Pitch Shift", 0, [](P& p, float v) { p.pitchShift = v * 0.1; });
        choice("pitchMode", "Pitch Shift Mode", {"Auto", "Off", "Manual"}, 1, [](P& p, float v) { p.pitchMode = juce::roundToInt(v); });
        slider("volume", "Master Volume", 7, [](P& p, float v) { p.volume = v * 0.1; });
        // added to the original
        slider("balVocoder", "Vocoder Level", 5.5f, [](P& p, float v) { p.balVocoder = v * 0.1; });
        sw("hold", "Vocoder Hold", false, [](P& p, float v) { p.hold = v > .5f; });
        const char* bars[] = {"16'", "8'", "5 1/3'", "4'", "2 2/3'", "2'"}; const float barDef[] = {8, 10, 4, 5, 0, 2};
        for (int i = 0; i < 6; ++i) slider("draw" + juce::String(i + 1), juce::String("Organ ") + bars[i], barDef[i], [i](P& p, float v) { p.organ.draw[i] = v * 0.1; });
        slider("orgBright", "Organ Bright", 1, [](P& p, float v) { p.organ.bright = v * 0.1; });
        slider("orgSustain", "Organ Sustain", 0, [](P& p, float v) { p.organ.sustain = v * 0.1; });
        slider("balOrgan", "Organ Level", 7, [](P& p, float v) { p.balOrgan = v * 0.1; });
        sw("orgLower", "Organ Lower", false, [](P& p, float v) { p.organLower = v > .5f; });
        sw("orgUpper", "Organ Upper", false, [](P& p, float v) { p.organUpper = v > .5f; });
        sw("perc2", "Percussion 2nd", false, [](P& p, float v) { p.organ.perc = (p.organ.perc & 2) | (v > .5f ? 1 : 0); });
        sw("perc3", "Percussion 3rd", false, [](P& p, float v) { p.organ.perc = (p.organ.perc & 1) | (v > .5f ? 2 : 0); });
        sw("percSoft", "Percussion Soft", false, [](P& p, float v) { p.organ.percSoft = v > .5f; });
        sw("percFast", "Percussion Fast", true, [](P& p, float v) { p.organ.percFast = v > .5f; });
        choice("orgMode", "Organ Effect", {"Dry", "Vibrato", "Ensemble"}, 2, [](P& p, float v) { p.organMode = juce::roundToInt(v); });
        slider("bendRange", "Bend Range", 2, [](P& p, float v) { p.bendRange = v; }, 0, 12);
        const char* src[] = {"In 1 L", "In 1 R", "In 2 L", "In 2 R", "Keys", "Strings", "Human Voice", "Organ", "Noise"};
        const float mod[] = {5, 5, 0, 0, 0, 0, 0, 0, 0}, car[] = {0, 0, 0, 0, 10, 0, 0, 0, 0};
        const int nSrc = voc::kNumSynthSources;
#endif
        slider("tune", "Tune", 0, [](P& p, float v) { p.tune = v; }, -50, 50);
        for (int i = 0; i < nSrc; ++i) {
            slider("mod" + juce::String(i + 1), juce::String("Voice from ") + src[i], mod[i], [i](P& p, float v) { p.mod[i] = v * 0.1; });
            slider("car" + juce::String(i + 1), juce::String("Sound from ") + src[i], car[i], [i](P& p, float v) { p.car[i] = v * 0.1; });
        }
        slider("bandShift", "Formant Shift", 0, [](P& p, float v) { p.bandShift = juce::roundToInt(v); }, -9, 9);
        return d;
    }();
    return all;
}

inline const std::vector<Preset>& presets() {
#if VOC_RACK
    static const std::vector<Preset> all = {
        {"Robot chord (built-in tone)", {}},
        {"Stock rack: sidechain sound", {{"car5", 0}}},
        {"Robot monotone", {{"toneChord", 0}, {"toneRoot", 21}, {"ensemble", 0}}},
        {"Wide octaves", {{"toneChord", 1}, {"toneRoot", 16}}},
        {"Whisper", {{"car5", 0}, {"car3", 0}, {"car4", 0}, {"car6", 8}, {"ensemble", 0}}},
        {"Telephone robot", {{"char1", 0}, {"char2", 0}, {"char9", 1}, {"char10", 0}, {"char11", 0}, {"toneChord", 2}}},
        {"Talking guitar", {{"car5", 0}, {"guitar", 1}, {"harmonics", 7}}},
        {"Swapped: track is the sound", {{"mod1", 0}, {"mod2", 0}, {"mod3", 5}, {"mod4", 5}, {"car1", 5}, {"car2", 5}, {"car3", 0}, {"car4", 0}, {"car5", 0}}},
        {"Track vocodes itself", {{"car1", 5}, {"car2", 5}, {"car3", 0}, {"car4", 0}, {"car5", 0}, {"bandShift", 2}}},
        {"Small formants (shift up)", {{"bandShift", 2}, {"toneRoot", 28}}},
        {"Giant formants (shift down)", {{"bandShift", -2}, {"toneRoot", 14}, {"toneChord", 2}}}};
#else
    static const std::vector<Preset> all = {
        {"Choir and vocoder", {}},
        {"Vocoder only", {{"hvMale8L", 0}, {"hvMale8U", 0}, {"hvFemale4U", 0}, {"balVocoder", 7}}},
        {"Human voice, slow", {{"vocLower", 0}, {"vocUpper", 0}, {"hvAttack", 6}, {"release", 6}}},
        {"Strings", {{"hvMale8L", 0}, {"hvMale8U", 0}, {"hvFemale4U", 0}, {"vocLower", 0}, {"vocUpper", 0}, {"strLower", 1}, {"strUpper", 1}, {"strAttack", 2}, {"release", 6}}},
        {"Strings and choir", {{"vocLower", 0}, {"vocUpper", 0}, {"strLower", 1}, {"strUpper", 1}, {"strAttack", 3}, {"release", 6}}},
        {"Organ", {{"hvMale8L", 0}, {"hvMale8U", 0}, {"hvFemale4U", 0}, {"vocLower", 0}, {"vocUpper", 0}, {"orgLower", 1}, {"orgUpper", 1}, {"release", 0}}},
        {"Organ, percussion", {{"hvMale8L", 0}, {"hvMale8U", 0}, {"hvFemale4U", 0}, {"vocLower", 0}, {"vocUpper", 0}, {"orgLower", 1}, {"orgUpper", 1}, {"release", 0}, {"perc3", 1}, {"draw4", 0}, {"draw6", 0}}},
        {"Combo organ, bright", {{"hvMale8L", 0}, {"hvMale8U", 0}, {"hvFemale4U", 0}, {"vocLower", 0}, {"vocUpper", 0}, {"orgLower", 1}, {"orgUpper", 1}, {"release", 0}, {"orgBright", 8}, {"orgMode", 1}, {"draw6", 8}, {"balOrgan", 5}}},
        {"Talking organ", {{"hvMale8L", 0}, {"hvMale8U", 0}, {"hvFemale4U", 0}, {"car5", 0}, {"car8", 10}, {"orgBright", 10}, {"draw1", 10}, {"draw2", 10}, {"draw3", 6}, {"draw4", 10}, {"draw5", 6}, {"draw6", 10}}},
        {"Talking strings", {{"hvMale8L", 0}, {"hvMale8U", 0}, {"hvFemale4U", 0}, {"strLower", 1}, {"strUpper", 1}, {"balStrings", 0}, {"car5", 0}, {"car6", 10}, {"strTone", 10}}},
        {"In 1 talks through In 2", {{"hvMale8L", 0}, {"hvMale8U", 0}, {"hvFemale4U", 0}, {"car5", 0}, {"car3", 5}, {"car4", 5}}},
        {"Choir talks through the organ", {{"hvMale8L", 1}, {"hvMale8U", 1}, {"hvFemale4U", 1}, {"balHuman", 0}, {"mod1", 0}, {"mod2", 0}, {"mod7", 7}, {"car5", 0}, {"car8", 10}, {"orgBright", 10}, {"draw4", 10}, {"draw6", 10}}},
        {"Auto pitch dive", {{"pitchMode", 0}, {"pitchSet", 4}, {"pitchTime", 4}}}};
#endif
    return all;
}

inline juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    juce::AudioProcessorValueTreeState::ParameterLayout l;
    for (auto& d : defs()) {
        const juce::ParameterID id(d.id, 1);
        if (d.kind == Kind::Switch) l.add(std::make_unique<juce::AudioParameterBool>(id, d.name, d.def > .5f));
        else if (d.kind == Kind::Choice) l.add(std::make_unique<juce::AudioParameterChoice>(id, d.name, d.choices, (int)d.def));
        else l.add(std::make_unique<juce::AudioParameterFloat>(id, d.name, juce::NormalisableRange<float>(d.lo, d.hi, d.id == "bandShift" ? 1.f : 0.f), d.def,
                       juce::AudioParameterFloatAttributes().withStringFromValueFunction([](float v, int) { return juce::String(v, 1); })));
    }
    return l;
}

} // namespace params
