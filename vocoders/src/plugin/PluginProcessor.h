#pragma once
#include "Params.h"
#include "Learning.h"

class VocProcessor : public juce::AudioProcessor, public juce::VST3ClientExtensions {
public:
    VocProcessor();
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
    double getTailLengthSeconds() const override { return 3.0; }

    int getNumPrograms() override { return (int)params::presets().size(); }
    int getCurrentProgram() override { return program; }
    void setCurrentProgram(int) override;
    const juce::String getProgramName(int i) override { return juce::isPositiveAndBelow(i, getNumPrograms()) ? params::presets()[(size_t)i].name : ""; }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;

    juce::VST3ClientExtensions* getVST3ClientExtensions() override { return this; }
    // The synth's audio inputs are sidechains; the rack processes the track it sits on.
    bool getPluginHasMainInput() const override { return VOC_RACK; }

    juce::AudioProcessorValueTreeState apvts;
    juce::MidiKeyboardState keyboardState;
    learn::Map learned{apvts};
    Engine engine;

private:
    static BusesProperties buses();
    void handleMidi(const juce::MidiMessage&);
    std::vector<std::atomic<float>*> raw;
    std::atomic<int> program{0};
    bool pedalHold = false;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(VocProcessor)
};
