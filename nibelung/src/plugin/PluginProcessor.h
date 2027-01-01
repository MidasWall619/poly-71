#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "dsp/Engine.h"
#include "dsp/Presets.h"
#include "Learning.h"

class NibelungProcessor : public juce::AudioProcessor {
public:
    NibelungProcessor();
    void prepareToPlay(double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout&) const override;
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using AudioProcessor::processBlock;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return juce::String::fromUTF8(JucePlugin_Name); }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 4.0; }
    juce::AudioProcessorParameter* getBypassParameter() const override { return apvts.getParameter("bypass"); }
    int getNumPrograms() override { return (int) nib::presets().size(); }
    int getCurrentProgram() override { return program; }
    void setCurrentProgram(int) override;
    const juce::String getProgramName(int i) override { return juce::isPositiveAndBelow(i, getNumPrograms()) ? nib::presets()[(size_t) i].name : ""; }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;

    nib::Settings read() const;
    void setParam(int id, float value);
    float get(int id) const { return raw[(size_t) id]->load(); }
    using Patch = std::array<int, nib::kDests>;
    Patch patch() const;
    void rewire(const Patch&);
    nib::Clips clips() const;
    void clip(const nib::Clips&);
    nib::Words words() const;
    void write(const nib::Words&);
    std::atomic<int> wordsVersion { 0 };
    std::atomic<int> patchVersion { 0 }, clipVersion { 0 }, lastTouched { 2 };     // the point a pad on your controller presses: the last one you touched

    juce::AudioProcessorValueTreeState apvts;
    learn::Map learned { apvts };
    nib::Engine engine;
private:
    void keys(const juce::MidiBuffer&);
    std::array<std::atomic<float>*, nib::kParams> raw {};
    std::array<std::atomic<int>, nib::kDests> cables {};
    std::array<std::atomic<int>, nib::kLetters> letters {};
    std::array<std::atomic<int>, nib::kClips> wires {};         // (a + 1) * 64 + b + 1
    std::atomic<int> program { nib::kDefaultPreset };
    std::array<int, 16> held {}; int holding = 0, lastNote = 60; double bend = 0;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(NibelungProcessor)
};
