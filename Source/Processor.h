#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "Glorp.h"

struct Pattern { float wob[16], lane[4][16], move[4][16], bars[4][9]; };

class GlorpProcessor : public juce::AudioProcessor {
public:
    GlorpProcessor();
    void prepareToPlay(double, int) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout& b) const override { return b.getMainOutputChannelSet() == juce::AudioChannelSet::stereo() || b.getMainOutputChannelSet() == juce::AudioChannelSet::mono(); }
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "GLORP"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 0.2; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram(int) override {}
    const juce::String getProgramName(int) override { return "Default"; }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;

    static const char* const IDS[glorp::NPARAM];
    juce::AudioProcessorValueTreeState state;
    juce::MidiKeyboardState keys;
    std::unique_ptr<glorp::Synth> synth;

    // everything below is for the message thread
    Pattern pat {};
    void sendPattern();               // lanes, moves, wobble
    void sendBars();                  // drawbars
    juce::String presetName;
    juce::StringArray presetNames() const;
    void loadPreset(int);
    void splat();
    bool feed(const juce::File&);     // eat a sound file
    void setChew(bool keepMouth);
    bool chewMouth = true; juce::String foodName; int patternVersion = 0, foodVersion = 0;
    float valueOf(const char* id) const;
    void setValue(const char* id, float realValue);

private:
    void apply(const juce::var&);
    void digest();
    bool readFood(juce::AudioFormatReader*);
    juce::var presets;
    std::atomic<float>* raw[glorp::NPARAM];
    std::vector<float> food; double foodRate = 44100; bool foodIsDemo = true;
    juce::SpinLock patLock; Pattern incoming {}; bool fresh = false;
    double freeBeat = 0; std::vector<float> spareR;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(GlorpProcessor)
};
