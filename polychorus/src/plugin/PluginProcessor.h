#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "dsp/Polychorus.h"
#include "Learning.h"

struct Preset { const char* name; float rate, width, tune, feedback; int mode; bool filter; };
const std::vector<Preset>& presets();

class ShoalProcessor : public juce::AudioProcessor {
public:
    ShoalProcessor();
    void prepareToPlay(double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout&) const override;
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using AudioProcessor::processBlock;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return JucePlugin_Name; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 5.0; }
    juce::AudioProcessorParameter* getBypassParameter() const override { return bypass; }
    int getNumPrograms() override { return (int)presets().size(); }
    int getCurrentProgram() override { return program; }
    void setCurrentProgram(int) override;
    const juce::String getProgramName(int i) override { return juce::isPositiveAndBelow(i, getNumPrograms()) ? presets()[(size_t)i].name : ""; }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;

    juce::AudioProcessorValueTreeState apvts;
    learn::Map learned{apvts};
    pc::Engine engine;
private:
    void pull();
    void setParam(const char* id, float value);
    std::atomic<float>*rate, *width, *tune, *feedback, *mode, *filter, *byp, *inGain, *outGain, *output;
    juce::AudioProcessorParameter* bypass;
    std::atomic<int> program{0};
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(ShoalProcessor)
};
