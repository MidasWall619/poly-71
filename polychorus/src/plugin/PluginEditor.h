#pragma once
#include "PluginProcessor.h"

class Look : public juce::LookAndFeel_V4 {
public:
    Look();
    void drawRotarySlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider&) override;
    void drawButtonBackground(juce::Graphics&, juce::Button&, const juce::Colour&, bool, bool) override;
    void drawButtonText(juce::Graphics&, juce::TextButton&, bool, bool) override;
    juce::Font getComboBoxFont(juce::ComboBox&) override;
};

class Panel : public juce::Component, private juce::Timer {
public:
    static constexpr int W = 900, H = 400;
    explicit Panel(ShoalProcessor&);
    ~Panel() override;
    void paint(juce::Graphics&) override;
private:
    void timerCallback() override;
    void knob(juce::Slider&, const char* id, juce::Rectangle<int>);
    void showMode();
    ShoalProcessor& proc;
    Look look;
    learn::Slider rate, width, tune, feedback, input, output;
    learn::TextButton modes[4], filter, foot;
    learn::ComboBox presetBox, outs;
    juce::OwnedArray<juce::AudioProcessorValueTreeState::SliderAttachment> sa;
    std::unique_ptr<juce::AudioProcessorValueTreeState::ButtonAttachment> filterAtt;
    std::unique_ptr<juce::AudioProcessorValueTreeState::ComboBoxAttachment> outsAtt;
    juce::ParameterAttachment modeAtt, bypassAtt;
    juce::String readout; float lamp = 0; int mode = 0;
    learn::Links links{*this, proc.learned};
};

class ShoalEditor : public juce::AudioProcessorEditor {
public:
    explicit ShoalEditor(ShoalProcessor&);
    void resized() override { panel.setTransform(juce::AffineTransform::scale((float)getWidth() / (float)Panel::W)); }
private:
    Panel panel;
    juce::TooltipWindow tips{this, 500};
};
