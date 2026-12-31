#pragma once
#include "PluginProcessor.h"

class Look : public juce::LookAndFeel_V4 {
public:
    Look();
    void drawRotarySlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider&) override;
    void drawLinearSlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider::SliderStyle, juce::Slider&) override;
    juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override;
    juce::Font getComboBoxFont(juce::ComboBox&) override;
    juce::Font getPopupMenuFont() override;
};

// A switch on the panel: a two-way rocker, a pointer knob, or a row of push buttons.
class Selector : public juce::Component, public juce::SettableTooltipClient {
public:
    enum Style { Rocker, Pointer, Row };
    struct Option { juce::String text; int value; };
    Selector(juce::RangedAudioParameter&, Style, std::vector<Option>, const juce::String& title);
    void paint(juce::Graphics&) override;
    void mouseDown(const juce::MouseEvent&) override;
    bool keyPressed(const juce::KeyPress&) override;
    void focusGained(FocusChangeType) override { repaint(); }
    void focusLost(FocusChangeType) override { repaint(); }
private:
    void choose(int index);
public:
    std::vector<learn::Spot> spots(const juce::String& id) const;      // each button of a row can have its own pad
private:
    int index() const;                      // which option the current value belongs to
    Style style; std::vector<Option> options; int value = 0;
    juce::ParameterAttachment att;
};

class Panel : public juce::Component, private juce::Timer {
public:
    static constexpr int W = 1180, H = 760;
    explicit Panel(QuadPhaseProcessor&);
    ~Panel() override;
    void paint(juce::Graphics&) override;
private:
    void timerCallback() override;
    juce::Slider& knob(const juce::String& id, const juce::String& tip);
    Selector& pick(const juce::String& id, Selector::Style, std::vector<Selector::Option>, const juce::String& title, const juce::String& tip);
    void arrange();
    QuadPhaseProcessor& proc;
    Look look;
    juce::OwnedArray<juce::Slider> sliders; juce::OwnedArray<Selector> selectors;
    juce::OwnedArray<juce::AudioProcessorValueTreeState::SliderAttachment> atts;
    juce::Slider *rate[4], *depth[4], *fb[4], *pedal, *spread, *input, *output;
    Selector *shape[4], *foot[4], *rateCtl, *mode, *bypass;
    Selector *biSrcA, *biSrcB, *biSync, *biIn, *qSrc[4], *qSync[4], *qIn[4];
    learn::ComboBox presetBox;
    bool quad = true; float glow[4] {}; juce::String route[4]; bool on[4] {};
    juce::ParameterAttachment quadAtt;
    learn::Links links{*this, proc.learned};
};

class QuadPhaseEditor : public juce::AudioProcessorEditor {
public:
    explicit QuadPhaseEditor(QuadPhaseProcessor&);
    void resized() override { panel.setTransform(juce::AffineTransform::scale((float)getWidth() / (float)Panel::W)); }
private:
    Panel panel;
    juce::TooltipWindow tips{this, 500};
};
