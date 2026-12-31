#pragma once
#include <juce_audio_processors/juce_audio_processors.h>
#include <unordered_map>
#include "dsp/PolyEngine.h"
#include "ParamDefs.h"
#include "Learning.h"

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

    const juce::String getName() const override { return "Goom"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    double getTailLengthSeconds() const override { return 8.0; }

    int getNumPrograms() override { return poly::kNumVoices; }
    int getCurrentProgram() override;
    void setCurrentProgram(int index) override;
    const juce::String getProgramName(int index) override;
    void changeProgramName(int, const juce::String&) override {}

    void getStateInformation(juce::MemoryBlock& destData) override;
    void setStateInformation(const void* data, int sizeInBytes) override;

    juce::AudioProcessorValueTreeState apvts;
    juce::MidiKeyboardState keyboardState;
    learn::Map learned { apvts };

    // Patch bay: for each input jack, the output plugged into it (-1 = normal).
    int getPatch(int dst) const { return patch[dst].load(); }
    void setPatch(int dst, int src) { patch[dst].store(src); }

private:
    float v(const char* id) const { return raw.at(id)->load(); }
    void pullParams();
    void handleMidi(const juce::MidiMessage& m);

    poly::PolyEngine engine;
    std::unordered_map<std::string, std::atomic<float>*> raw;
    juce::AudioBuffer<float> mono;
    std::atomic<int> patch[poly::kNumDst];

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(PolyEmuProcessor)
};
