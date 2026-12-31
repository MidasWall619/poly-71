#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "Engine.h"

class StaircaseProcessor : public juce::AudioProcessor, private juce::AsyncUpdater,
                           private juce::AudioProcessorValueTreeState::Listener {
public:
    StaircaseProcessor();
    ~StaircaseProcessor() override;
    void prepareToPlay(double, int) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout&) const override;
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "Staircase"; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 0.05; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram(int) override {}
    const juce::String getProgramName(int) override { return "Default"; }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;
    juce::AudioProcessorParameter* getBypassParameter() const override { return state.getParameter("bypass"); }

    juce::AudioProcessorValueTreeState state;

    // Pitch history for the picture: one point every 5 ms or so, audio thread writes, editor reads
    struct Point { float in, out; };
    bool readPoint(Point&);
    double pointSeconds() const { return 256.0 / juce::jmax(1.0, getSampleRate()); }
    static int scaleMask(int key, int scale);
    int currentMask() const;

private:
    void parameterChanged(const juce::String&, float) override { triggerAsyncUpdate(); }
    void handleAsyncUpdate() override;
    void configure();
    StaircaseEngine engine;
    std::vector<float> mono;
    int count = 0;
    float mix = 1; // glides between tuned and untuned
    std::vector<float> delay[2]; int dpos = 0;
    juce::AbstractFifo fifo { 4096 };
    Point points[4096] {};
    std::atomic<float>*pAge, *pRobot, *pVocode, *pWear, *pThroat, *pKey, *pScale, *pRange, *pBypass;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(StaircaseProcessor)
};
