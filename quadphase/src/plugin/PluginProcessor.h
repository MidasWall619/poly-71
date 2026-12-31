#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "dsp/Presets.h"
#include "Learning.h"

class QuadPhaseProcessor : public juce::AudioProcessor {
public:
    QuadPhaseProcessor();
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
    double getTailLengthSeconds() const override { return 1.0; }
    juce::AudioProcessorParameter* getBypassParameter() const override { return apvts.getParameter("bypass"); }
    int getNumPrograms() override { return (int)qp::presets().size(); }
    int getCurrentProgram() override { return program; }
    void setCurrentProgram(int) override;
    const juce::String getProgramName(int i) override { return juce::isPositiveAndBelow(i, getNumPrograms()) ? qp::presets()[(size_t)i].name : ""; }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;

    qp::Settings read() const;                         // the panel as the engine sees it
    void setParam(const juce::String& id, float value);
    float get(const char* id) const { return apvts.getRawParameterValue(id)->load(); }

    juce::AudioProcessorValueTreeState apvts;
    learn::Map learned{apvts};
    qp::Engine engine;
private:
    using Raw = std::atomic<float>*;
    Raw quad, rateCtl, pedal, spread, input, output, bypass;
    struct { Raw rate, shape; } gen[4];
    struct { Raw depth, fb, src, sync, in, on; } ph[4];
    std::atomic<int> program{qp::kDefaultPreset};
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(QuadPhaseProcessor)
};
