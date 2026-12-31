#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "PluginProcessor.h"

class Look : public juce::LookAndFeel_V4 {
public:
    Look();
    void drawLinearSlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider::SliderStyle, juce::Slider&) override;
    void drawRotarySlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider&) override;
    void drawButtonBackground(juce::Graphics&, juce::Button&, const juce::Colour&, bool, bool) override;
    void drawButtonText(juce::Graphics&, juce::TextButton&, bool, bool) override {}
    juce::Font getComboBoxFont(juce::ComboBox&) override { return juce::Font(juce::FontOptions(13.f)); }
};

// A lamp bar: horizontal chain for input level, vertical for a vocoder band.
class Lamps : public juce::Component {
public:
    explicit Lamps(int count_) : count(count_) { setInterceptsMouseClicks(false, false); }
    void set(float v) { const int n = juce::roundToInt(v * (float)count); if (n != lit) { lit = n; repaint(); } }
    void paint(juce::Graphics&) override;
private:
    int count, lit = 0;
};

class Panel : public juce::Component, private juce::Timer {
public:
    explicit Panel(VocProcessor&);
    ~Panel() override;
    void paint(juce::Graphics&) override;
    int designW = 0, designH = 0;
private:
    using R = juce::Rectangle<int>;
    struct Text { juce::String s; R r; float size; bool bold; juce::Colour c; };
    struct Box { juce::String title; R r; bool added; };
    void timerCallback() override;
    void box(juce::String title, R r, bool added = false) { boxes.push_back({title, r, added}); }
    void text(juce::String s, R r, float size = 10.5f, bool bold = false, juce::Colour c = juce::Colour(0xffe6e2d8)) { texts.push_back({s, r, size, bold, c}); }
    juce::Slider& slider(const juce::String& id, juce::Slider::SliderStyle, R r);
    void fader(const juce::String& id, const juce::String& label, int x, int y, int w, int h, juce::Colour cap = juce::Colour(0xffefefef));
    void knob(const juce::String& id, const juce::String& label, int cx, int y, int size, juce::Colour = juce::Colour(0xffefefef));
    void tablet(const juce::String& id, const juce::String& label, int x, int y, int w, int h, juce::Colour);
    void choice(const juce::String& id, const juce::String& label, R r);
    void routing(int x, int y, int step, const juce::StringArray& names);
    void character(int x, int y, int step, int h);
    void buildSynth();
    void buildRack();

    VocProcessor& proc;
    Look look;
    std::vector<Text> texts; std::vector<Box> boxes;
    juce::OwnedArray<juce::Component> controls;
    juce::OwnedArray<juce::AudioProcessorValueTreeState::SliderAttachment> sa;
    juce::OwnedArray<juce::AudioProcessorValueTreeState::ButtonAttachment> ba;
    juce::OwnedArray<juce::AudioProcessorValueTreeState::ComboBoxAttachment> ca;
    learn::ComboBox presetBox;
    Lamps micLamp{10}, carLamp{10}; juce::OwnedArray<Lamps> bandLamps;
    std::unique_ptr<juce::MidiKeyboardComponent> keys;
    learn::Links links{*this, proc.learned};
};

class VocEditor : public juce::AudioProcessorEditor {
public:
    explicit VocEditor(VocProcessor&);
    void resized() override;
private:
    Panel panel;
    juce::TooltipWindow tips{this, 500};
};
