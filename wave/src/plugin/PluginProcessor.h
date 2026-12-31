#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "dsp/Engine.h"
#include "dsp/Presets.h"
#include "dsp/Dump.h"
#include "Learning.h"

class BrandungProcessor : public juce::AudioProcessor {
public:
    BrandungProcessor();
    void prepareToPlay(double, int) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout& l) const override { return l.getMainOutputChannelSet() == juce::AudioChannelSet::stereo(); }
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "Brandung"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 10; }
    int getNumPrograms() override { return (int) wave::presets().size(); }
    int getCurrentProgram() override { return program; }
    void setCurrentProgram(int) override;
    const juce::String getProgramName(int i) override { return juce::isPositiveAndBelow(i, getNumPrograms()) ? juce::String(wave::presets()[(size_t) i].name) : juce::String(); }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;

    static juce::String sharedId(int i) { return wave::sharedDefs()[(size_t) i].id; }
    static juce::String groupId(int group, int i) { return juce::String(group ? "b_" : "a_") + wave::groupDefs()[(size_t) i].id; }
    // The list in the editor: our own programs, then those from the owner's file. The host only sees ours, since its list cannot grow.
    int total() const { return (int) (wave::presets().size() + mine.size()); }
    int chosen() const { return own >= 0 ? (int) wave::presets().size() + own : program; }
    const wave::Program& at(int i) const { const int n = (int) wave::presets().size(); return i < n ? wave::presets()[(size_t) i] : mine[(size_t) (i - n)]; }
    void choose(int i);
    juce::String loadPrograms(const juce::File&);             // an error message, or empty
    int  get(const juce::String& id) const { return juce::roundToInt(apvts.getRawParameterValue(id)->load()); }
    void set(const juce::String& id, int value);
    bool edited() const;                                      // differs from the program it started as
    void copyGroup(int from);

    juce::String loadChips(const juce::File&);                // an error message, or empty
    juce::String loadRecording(const juce::File&);
    std::shared_ptr<const wave::TableSet> tables() const { return shown; }
    std::atomic<int> tablesVersion { 0 };

    juce::AudioProcessorValueTreeState apvts;
    learn::Map learned { apvts };
    juce::MidiKeyboardState keys;
    std::atomic<float> editorScale { 1.f }; std::atomic<int> voicesOn { 0 }, places[2] { { -1 }, { -1 } };
private:
    void readControls(); void midi(const juce::MidiMessage&); void rebuild(); void apply(const wave::Program&); juce::String takeChips(const void*, size_t);
    wave::Engine engine; std::array<std::atomic<float>*, wave::kShared> rawS {}; std::array<std::array<std::atomic<float>*, wave::kGroup>, 2> rawG {};
    int program = 0, own = -1; std::vector<wave::Program> mine; juce::MemoryBlock dump, chips, user;           // an owner's own data, kept with the song
    juce::SpinLock handover; std::shared_ptr<const wave::TableSet> shown = wave::ownTables(), waiting; bool fresh = false;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(BrandungProcessor)
};
