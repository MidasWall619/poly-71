#pragma once
#include "Processor.h"

struct Tint { juce::Colour a, b, c; }; // light, mid, deep: follows the Age dial
Tint tintFor(float age01);
juce::Font uiFont(float size, bool bold = false);

class AquaLook : public juce::LookAndFeel_V4 {
public:
    AquaLook();
    Tint tint;
    void drawRotarySlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider&) override;
    void drawLinearSlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider::SliderStyle, juce::Slider&) override;
    int getSliderThumbRadius(juce::Slider&) override { return 11; }
    void drawButtonBackground(juce::Graphics&, juce::Button&, const juce::Colour&, bool, bool) override;
    void drawComboBox(juce::Graphics&, int, int, bool, int, int, int, int, juce::ComboBox&) override;
    void positionComboBoxText(juce::ComboBox&, juce::Label&) override;
    juce::Font getTextButtonFont(juce::TextButton&, int) override { return uiFont(14); }
    juce::Font getComboBoxFont(juce::ComboBox&) override { return uiFont(14); }
    juce::Font getPopupMenuFont() override { return uiFont(14); }
};

class Face : public juce::Component, private juce::Timer {
public:
    explicit Face(StaircaseProcessor&);
    ~Face() override;
    void paint(juce::Graphics&) override;
    void resized() override;
    static constexpr int W = 800, H = 606;
private:
    void timerCallback() override;
    void drawStairs(juce::Graphics&, juce::Rectangle<int>, int note);
    void drawTrace(juce::Graphics&, juce::Rectangle<int>);
    using APVTS = juce::AudioProcessorValueTreeState;
    StaircaseProcessor& proc; AquaLook look;
    juce::Slider age; juce::Slider knobs[4]; juce::ComboBox key, scale, range; juce::TextButton ab { "Hear untuned" };
    std::unique_ptr<APVTS::SliderAttachment> aAge, aKnobs[4];
    std::unique_ptr<APVTS::ComboBoxAttachment> aKey, aScale, aRange;
    std::unique_ptr<APVTS::ButtonAttachment> aAb;
    juce::Image metal, stairs; int stairNote = -2, stairAge = -1; float stairScale = 0;
    static constexpr int HIST = 4096; StaircaseProcessor::Point hist[HIST] {}; int head = 0; float lo = 54, hi = 70;
    int quiet = 0;
};

class StaircaseEditor : public juce::AudioProcessorEditor {
public:
    explicit StaircaseEditor(StaircaseProcessor&);
    void resized() override;
    void paint(juce::Graphics& g) override { g.fillAll(juce::Colour(0xffc9ccd0)); }
private:
    Face face;
};
