#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "dsp/Rokton.h"
#include "dsp/Sequencer.h"
#include "Learning.h"

struct Kit { const char* ru; const char* en; std::array<rk::DrumKnobs, 5> drum; float cymDur; };
const std::vector<Kit>& kits();
struct ModInfo { const char *id, *name; struct { const char *id, *name; float lo, hi, def; } knob[2]; };
extern const ModInfo kMods[8];                 // a switch "<id>_on" and one or two knobs each
extern const char* const kDrumIds[5];          // "sn", "st", "mt", "bt", "bd"

class RoktonProcessor : public juce::AudioProcessor {
public:
    RoktonProcessor();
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
    int getNumPrograms() override { return (int)kits().size(); }
    int getCurrentProgram() override { return program; }
    void setCurrentProgram(int) override;
    const juce::String getProgramName(int i) override { return juce::isPositiveAndBelow(i, getNumPrograms()) ? kits()[(size_t)i].en : ""; }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;

    juce::AudioProcessorValueTreeState apvts;
    learn::Map learned{apvts};
    rk::Bank bank;
    std::atomic<bool> english{false};
    enum Unit { NoUnit, SequencerUnit, ModsUnit }; std::atomic<int> unit{SequencerUnit};   // which box stands beside the panel
    std::atomic<int> slot{0};                     // the pattern on the grid

    // For the editor
    std::array<std::atomic<int>, rk::kVoices> hits{};   // counts up at every hit
    std::atomic<int> seqPosition{-1}, beats{0};         // slot * 16 + step; beats since the start
    std::atomic<float> bpmNow{120};
    std::atomic<bool> rhythmPlaying{false}, seqPlaying{false};
    void strike(int voice) { pending[(size_t)voice] = 1; }
    // One pattern: the one on the grid plays. A chain always starts from the first pattern.
    int chainCount() const { return juce::jlimit(1, rk::kSlots, juce::roundToInt(chain->load()) + 1); }
    int chainFirst() const { return chainCount() > 1 ? 0 : slot.load(); }
    int copyRhythm();                              // the selected factory rhythm onto the grid; returns patterns filled

    // The pattern (or chain) on the sequencer as a MIDI file, and back. importMidi returns the number of slots filled.
    juce::MidiFile exportMidi() const;
    int importMidi(const juce::MidiFile&);
    void setParam(const juce::String& id, float value);
    bool anyMod() const { for (auto* p : modOn) if (*p > .5f) return true; return false; }
    float get(const juce::String& id) const { return apvts.getRawParameterValue(id)->load(); }
private:
    struct Event { int offset, voice; float volts; bool open; bool pedal = false; };
    void pull();
    void adopt(const rk::Bank& from, int used);
    void add(int offset, int voice, double volts, bool open) { if (count < (int)events.size()) events[(size_t)count++] = {offset, voice, (float)volts, open}; }
    void addRow(int offset, int row, double volts) { add(offset, row >= rk::rClosed ? (int)rk::HiHat : row, volts, row == rk::rOpen); }
    void transport(int numSamples);

    rk::Engine engine;
    std::array<Event, 1024> events; int count = 0;
    struct Clock { double pos = 0, expected = 0; bool wasOn = false, free = false; } rhythmClock, seqClock;
    bool hostWasPlaying = false; double rate = 44100;
    std::array<std::atomic<int>, rk::kVoices> pending{};
    std::array<std::array<std::atomic<float>*, 8>, 5> dk{};
    std::array<std::atomic<float>*, 5> syn{};
    std::array<std::atomic<float>*, 8> modOn{}; std::array<std::array<std::atomic<float>*, 2>, 8> modKnob{};
    std::array<std::atomic<float>*, 7> conn{};
    std::atomic<float>*cymSens, *cymDur, *cymVol, *hatSens, *hatV1, *hatV2, *master, *phones, *outOn, *synthOn, *rhythm, *tempo, *rhythmVol, *run, *seqRun, *sync, *swing, *chain;
    std::atomic<int> program{0};
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(RoktonProcessor)
};
