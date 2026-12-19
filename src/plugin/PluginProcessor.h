#pragma once
#include <juce_audio_processors/juce_audio_processors.h>
#include <unordered_map>
#include "dsp/PolyEngine.h"
#include "ParamDefs.h"

class PolyEmuProcessor : public juce::AudioProcessor {
public:
    PolyEmuProcessor();
    ~PolyEmuProcessor() override = default;

    void prepareToPlay(double sampleRate, int samplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout& layouts) const override;
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using AudioProcessor::processBlock;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "omni-moog"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 8.0; }

    int getNumPrograms() override { return 9; }
    int getCurrentProgram() override;
    void setCurrentProgram(int index) override;
    const juce::String getProgramName(int index) override;
    void changeProgramName(int, const juce::String&) override {}

    void getStateInformation(juce::MemoryBlock& destData) override;
    void setStateInformation(const void* data, int sizeInBytes) override;

    juce::AudioProcessorValueTreeState apvts;
    juce::MidiKeyboardState keyboardState;

private:
    float v(const char* id) const { return raw.at(id)->load(); }
    void pullParams();
    void handleMidi(const juce::MidiMessage& m);

    poly::PolyEngine engine;
    std::unordered_map<std::string, std::atomic<float>*> raw;
    juce::AudioBuffer<float> mono;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(PolyEmuProcessor)
};
