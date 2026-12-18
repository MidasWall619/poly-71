#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "PluginProcessor.h"

class PolyLook : public juce::LookAndFeel_V4 {
public:
    PolyLook();
    void drawLinearSlider(juce::Graphics&, int x, int y, int w, int h, float pos, float minPos, float maxPos,
                          juce::Slider::SliderStyle, juce::Slider&) override;
    void drawButtonBackground(juce::Graphics&, juce::Button&, const juce::Colour&, bool, bool) override;
};

class PolyEmuEditor : public juce::AudioProcessorEditor {
public:
    explicit PolyEmuEditor(PolyEmuProcessor&);
    ~PolyEmuEditor() override;
    void paint(juce::Graphics&) override;
    void resized() override;

private:
    struct Control {
        const pdefs::Def* def;
        std::unique_ptr<juce::Component> comp;
        std::unique_ptr<juce::Label> label;
        std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> sa;
        std::unique_ptr<juce::AudioProcessorValueTreeState::ComboBoxAttachment> ca;
        std::unique_ptr<juce::AudioProcessorValueTreeState::ButtonAttachment> ba;
    };
    struct Section { juce::String title; std::vector<Control> controls; juce::Rectangle<int> bounds; };

    static int widthOf(const pdefs::Def& d);
    static int sectionWidth(const Section& s);

    PolyEmuProcessor& proc;
    PolyLook look;
    std::vector<Section> sections;
    juce::MidiKeyboardComponent keyboard;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(PolyEmuEditor)
};
