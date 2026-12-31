#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "dsp/Engine.h"
#include "dsp/Presets.h"
#include "Learning.h"

class ZwanzigerProcessor : public juce::AudioProcessor {
public:
    ZwanzigerProcessor();
    void prepareToPlay(double, int) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout& l) const override { return l.getMainOutputChannelSet() == juce::AudioChannelSet::stereo(); }
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "Zwanziger"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 6; }
    int getNumPrograms() override { return (int) ex20::presets().size(); }
    int getCurrentProgram() override { return program; }
    void setCurrentProgram(int) override;
    const juce::String getProgramName(int i) override { return juce::isPositiveAndBelow(i, getNumPrograms()) ? juce::String(ex20::presets()[(size_t) i].name) : juce::String(); }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;

    // The sound being played. Message thread only; the audio thread gets a finished copy.
    ex20::Patch patch; int program = 0;
    std::vector<ex20::Sound> bank; int bankIndex = -1;       // voices loaded from a file, and which one plays (-1: our own patch)
    void patchChanged();                                     // after editing "patch"
    void choose(int index);                                  // own sounds first, then the loaded bank
    int  chosen() const { return bankIndex >= 0 ? (int) ex20::presets().size() + bankIndex : program; }
    int  choices() { return getNumPrograms() + (int) bank.size(); }
    juce::String choiceName(int i);
    juce::String loadSysex(const juce::File&);               // an error message, or empty
    bool saveSysex(const juce::File&);
    std::atomic<int> soundVersion { 0 };

    void setParam(const juce::String& id, float value);
    float get(const char* id) const { return apvts.getRawParameterValue(id)->load(); }
    juce::AudioProcessorValueTreeState apvts;
    learn::Map learned { apvts };
    juce::MidiKeyboardState keys;
    std::atomic<float> editorScale { 1.f }; std::atomic<int> voicesOn { 0 };

    static constexpr int kParams = 17;
    static const char* const kIds[kParams];
private:
    void readControls(); void midi(const juce::MidiMessage&); void send(ex20::Sound);
    ex20::Engine engine; std::array<std::atomic<float>*, kParams> raw {};
    juce::SpinLock handover; std::shared_ptr<const ex20::Sound> waiting; bool fresh = false;
    juce::CriticalSection patchLock;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(ZwanzigerProcessor)
};
juce::ValueTree patchToTree(const ex20::Patch&);
ex20::Patch treeToPatch(const juce::ValueTree&);
