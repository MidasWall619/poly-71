#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "dsp/Edit.h"
#include "dsp/Engine.h"
#include "dsp/Presets.h"
#include "dsp/Recorder.h"
#include "BandFile.h"
#include "Learning.h"

class BrioConProcessor : public juce::AudioProcessor {
public:
    BrioConProcessor();
    void prepareToPlay(double, int) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout& l) const override { return l.getMainOutputChannelSet() == juce::AudioChannelSet::stereo(); }
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "BrioCon"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 8; }
    int getNumPrograms() override { return kSounds + (int) ads::ensembles().size(); }
    int getCurrentProgram() override { return program; }
    void setCurrentProgram(int) override;
    const juce::String getProgramName(int) override;
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;
    static constexpr int kSounds = 64;

    // ---- the instrument being edited. Message thread only; the audio thread gets a finished copy.
    ads::Ensemble ens; int program = 0, sec = 0, slot = 0, osc = 0, point = 0; bool all = true, pitch = false, oscSolo = false, allOscs = false;
    const ads::Sound& sound() const { return ens.sec[(size_t) sec].slot[(size_t) slot].sound; }
    const ads::Env& env() const { auto& o = sound().osc[(size_t) osc]; return pitch ? o.pitch : o.amp; }
    void edit(const std::function<void(ads::Slot&)>&);        // on the chosen part, or on all four
    void editPart(const std::function<void(ads::Section&, int)>&);
    void editOsc(const std::function<void(ads::Osc&)>&);      // on the chosen oscillator, or all of them with ALL ENV
    void focus(int section, int slotIndex, int oscillator);   // keeps the choices inside what exists
    void choose(int i) { setCurrentProgram(i); updateHostDisplay(ChangeDetails().withProgramChanged(true)); }
    void place(int soundNumber);                              // one of the sounds into the chosen slot
    juce::String load(const juce::File&); bool save(const juce::File&, bool whole);       // load: an error message, or empty
    void sent();                                              // after any change to "ens"
    std::atomic<int> version { 0 };

    ads::Recorder tape; juce::SpinLock tapeLock; std::function<void(int, int, bool, float)> toEngine; void tapeDo(const std::function<void(ads::Recorder&)>&);
    std::atomic<int> tapeCommand { 0 };                       // 1 play, 2 pause, 3 stop, 4 record

    // Sequence 0 is the four-track recorder, 1 the piece that comes with BrioCon.
    std::shared_ptr<const ads::Band> band; void setBand(std::shared_ptr<const ads::Band>); std::atomic<int> sequence { 0 }, bandState { 0 }; std::atomic<juce::uint32> bandMute { 0 }, bandSounds { 0 }; std::atomic<double> bandAt { 0 }, bandSeek { -1 };
    int tapeState() const { return sequence ? bandState.load() : (int) tape.state; } int sequences() const { return band ? 2 : 1; }
    void setParam(const juce::String& id, float value); float get(const juce::String& id) const { return apvts.getRawParameterValue(id)->load(); }
    juce::AudioProcessorValueTreeState apvts;
    learn::Map learned { apvts };
    juce::MidiKeyboardState keys;                             // channel 2 is the upper keyboard, every other channel the lower
    std::atomic<float> editorScale { 0.f }, peakL { 0 }, peakR { 0 }, lookAt { -1 }, stickX { 0 }, stickY { 0 }, lever { 0 }; float tapeTempo = 0; bool started = false; std::atomic<int> oscsOn { 0 }, lookOsc { 0 }, lookPart { 0 }; std::atomic<bool> panic { false }, overload { false };
    static const char* sectionId(int s) { static const char* const n[4] = { "ll", "lr", "ul", "ur" }; return n[s]; }
    static const char* sectionName(int s) { static const char* const n[4] = { "Lower left", "Lower right", "Upper left", "Upper right" }; return n[s]; }

    // The panel's buttons that are not parameters: id and spoken name.
    static const std::vector<std::pair<const char*, const char*>>& buttons();
private:
    void readControls(); void midi(const juce::MidiMessage&); std::atomic<float>* raw(const juce::String& id) const { return apvts.getRawParameterValue(id); }
    ads::Engine engine; std::vector<std::atomic<float>*> values; juce::SpinLock handover; std::shared_ptr<const ads::Ensemble> waiting; bool fresh = false, freshBand = false; std::shared_ptr<const ads::Band> waitingBand, playedBand; ads::BandPlayer player; int sequenceWas = 0; double bandTempo = 120; juce::CriticalSection patchLock;
    double rate = 48000, clickPhase = 0, clickLevel = 0, clickStep = 0; long long lastBeat = -1; bool footDown = false; float wheel = 0, bendIn = 0, stickWasX = 0, stickWasY = 0;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(BrioConProcessor)
};
