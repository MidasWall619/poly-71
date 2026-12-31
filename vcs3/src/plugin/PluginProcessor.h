#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "dsp/Presets.h"
#include "Learning.h"

// The things you wire by hand: pins in the matrix, cables between the sockets.
struct Board {
    decltype(vcs::Patch::pin) pin {}; decltype(vcs::Patch::cable) cable {};
    bool operator==(const Board& o) const { return pin == o.pin && cable == o.cable; } bool operator!=(const Board& o) const { return !(*this == o); }
    int pins() const { int n = 0; for (auto& r : pin) for (auto p : r) n += p != vcs::None; return n; }
    juce::String text() const; static Board from(const juce::String&, const Board& otherwise);
};

class DeodarProcessor : public juce::AudioProcessor, public juce::VST3ClientExtensions {
public:
    DeodarProcessor();
    void prepareToPlay(double, int) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout&) const override;
    bool getPluginHasMainInput() const override { return false; }          // the input is a side-chain
    juce::VST3ClientExtensions* getVST3ClientExtensions() override { return this; }
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "Deodar"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 4; }
    int getNumPrograms() override { return (int) vcs::presets().size(); }
    int getCurrentProgram() override { return program; }
    void setCurrentProgram(int) override;
    const juce::String getProgramName(int i) override { return juce::isPositiveAndBelow(i, getNumPrograms()) ? juce::String(vcs::presets()[(size_t) i].name) : juce::String(); }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;

    // From the message thread
    Board board() const { const juce::SpinLock::ScopedLockType l(wires); return wired; }
    void rewire(const Board&, bool step = true);                             // step false: belongs to the step before it (a pin taken from one hole and put in another)
    void undo(); bool canUndo() const { return !history.empty(); }
    void choose(int);                                                        // a preset, undoable
    bool tune();
    double get(int knob) const { return raw[(size_t) knob]->load(); }
    void set(int knob, double value);
    vcs::Patch patch() const;                                                // the panel as it stands
    static juce::String pinId(int row, int col) { return "@pin" + juce::String(row) + "_" + juce::String(col); }
    static juce::String id(int knob) { return vcs::defs()[(size_t) knob].id; }

    juce::AudioProcessorValueTreeState apvts;
    learn::Map learned { apvts };
    juce::MidiKeyboardState keys;
    std::atomic<float> editorScale { 1.f }, meterDc { 0.f }, meterAc { 0.f }, bend { 0.f }, wheel { 0.f }; std::atomic<bool> lamp { false }, meterSignal { false }; std::atomic<int> boardVersion { 0 };
private:
    struct Step { Board board; std::vector<float> knobs; int program; };    // knobs only when a preset or TUNE changed them
    void remember(bool knobs); void put(const Board&); void midi(const juce::MidiMessage&); void readControls(); void apply(const vcs::Patch&, bool everything);
    vcs::Engine engine; std::array<std::atomic<float>*, vcs::kKnobs> raw {}; std::atomic<float>* button = nullptr;
    mutable juce::SpinLock wires; Board wired; std::vector<Step> history; int program = 0; juce::AudioBuffer<float> input;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(DeodarProcessor)
};
