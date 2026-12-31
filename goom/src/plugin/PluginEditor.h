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

// ARP 2600-style patch bay: outputs on top, inputs below, drag cables between them.
class PatchBay : public juce::Component, public juce::TooltipClient, private juce::Timer {
public:
    explicit PatchBay(PolyEmuProcessor&);
    void paint(juce::Graphics&) override;
    void resized() override;
    void mouseDown(const juce::MouseEvent&) override;
    void mouseDrag(const juce::MouseEvent&) override;
    void mouseUp(const juce::MouseEvent&) override;
    void mouseMove(const juce::MouseEvent&) override;
    void mouseExit(const juce::MouseEvent&) override;
    void mouseDoubleClick(const juce::MouseEvent&) override;
    juce::String getTooltip() override;
    void clearAll();

private:
    void timerCallback() override;
    int srcAt(juce::Point<float>) const;
    int dstAt(juce::Point<float>) const;
    void drawJack(juce::Graphics&, juce::Point<float>, const char* label, bool lit, bool hover) const;
    void drawCable(juce::Graphics&, juce::Point<float> a, juce::Point<float> b, juce::Colour) const;
    static juce::Colour cableColour(int src);

    PolyEmuProcessor& proc;
    juce::Point<float> srcPos[poly::kNumSrc], dstPos[poly::kNumDst];
    juce::Rectangle<float> groups[4];
    int dragSrc = -1, dragDst = -1;   // cable end being held (from an output, or from an empty input)
    juce::Point<float> dragPt;
    int hoverSrc = -1, hoverDst = -1;
    int last[poly::kNumDst] {};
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
    struct Section { juce::String title; std::vector<Control> controls; juce::Rectangle<int> bounds; int page = 0; };

    static int widthOf(const pdefs::Def& d);
    void showPage(int p);
    void layoutSection(Section& s, int x, int y);
    static int sectionWidth(const Section& s);

    PolyEmuProcessor& proc;
    PolyLook look;
    std::vector<Section> sections;
    juce::MidiKeyboardComponent keyboard;
    PatchBay bay;
    learn::TextButton panelBtn { "PANEL" }, patchBtn { "PATCH & MODS" }, clearBtn { "PULL ALL CABLES" };
    juce::TooltipWindow tips { this, 400 };
    juce::Rectangle<int> helpBox;
    int page = 0, rows = 1;
    learn::Links links { *this, proc.learned };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(PolyEmuEditor)
};
