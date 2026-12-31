#pragma once
#include "PluginProcessor.h"

namespace ui {
constexpr int kW = 1480, kH = 600;
enum Page { Programs, Digital, Tuning };

struct Look : juce::LookAndFeel_V4 { Look(); juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override; juce::Font getPopupMenuFont() override; };

struct Knob : learn::Slider {                                  // reads 0 to 63 in the display, like the instrument
    Knob(); void paint(juce::Graphics&) override; void bind(BrandungProcessor&, const juce::String& id); void mouseEnter(const juce::MouseEvent&) override; void mouseExit(const juce::MouseEvent&) override; void mouseDoubleClick(const juce::MouseEvent&) override;
    juce::String id; bool large = false; std::function<void(const juce::String&)> onTouch; std::function<void()> onReset; std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> att;
};
struct Push : learn::Button {
    void paintButton(juce::Graphics&, bool, bool) override; juce::String caption; bool lamp = false, hasLamp = false; void set(bool l) { if (l != lamp) { lamp = l; repaint(); } }
};
struct Cell { juce::String id; int row, col, width; };
struct Display : juce::Component, juce::SettableTooltipClient { // four lines of forty characters
    void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; void mouseDoubleClick(const juce::MouseEvent&) override; void mouseWheelMove(const juce::MouseEvent&, const juce::MouseWheelDetails&) override;
    int find(juce::Point<float>) const; juce::Rectangle<float> area(int row, int col, int width) const; void show(const std::array<juce::String, 4>& l, int c) { if (l != line || c != chosen) { line = l; chosen = c; repaint(); } }
    std::array<juce::String, 4> line; std::vector<Cell> cells; int chosen = -1, start = 0; float wheel = 0; std::function<void(int)> onPick, onList; std::function<void(int, int)> onStep; std::function<void()> onTitle;
};
struct Screen : juce::Component, juce::SettableTooltipClient {  // the chosen table, all 64 waves, with the ones now sounding lit
    void paint(juce::Graphics&) override; void set(std::shared_ptr<const wave::TableSet> s, int t, int a, int b) { if (s != set_ || t != table || a != at[0] || b != at[1]) { set_ = std::move(s); table = t; at[0] = a; at[1] = b; repaint(); } } std::shared_ptr<const wave::TableSet> set_; int table = 0, at[2] { -1, -1 };
};
struct Artwork : juce::Component { Artwork() { setInterceptsMouseClicks(false, false); setBufferedToImage(true); } void paint(juce::Graphics&) override; };

struct Panel : juce::Component, juce::Timer {
    explicit Panel(BrandungProcessor&); ~Panel() override { stopTimer(); }
    void timerCallback() override; void setPage(int); void setGroup(int); void choose(int cell); void step(int cell, int by); void digit(int); void put(int cell, int v); void list(int cell); void programs(); void waves(); void message(const juce::String& m) { note = m; hold = 60; }
    juce::RangedAudioParameter& param(int cell) { return *proc.apvts.getParameter(display.cells[(size_t) cell].id); }
    juce::String cellText(const Cell&) const, explain(const juce::String& id) const;
    BrandungProcessor& proc; Artwork art; std::array<Knob, 24> knobs; Display display; Screen screen; std::array<Push, 3> pages; std::array<Push, 2> groups; std::array<Push, 12> pad; Push copy, back, next, load; juce::MidiKeyboardComponent keyboard;
    int page = Programs, group = 0, hold = 0, typed = 0, typing = 0; juce::String note, touched; std::unique_ptr<juce::FileChooser> chooser;
    learn::Links links { *this, proc.learned };
};
}
class BrandungEditor : public juce::AudioProcessorEditor {
public:
    explicit BrandungEditor(BrandungProcessor&); ~BrandungEditor() override { setLookAndFeel(nullptr); }
    void resized() override; void paint(juce::Graphics& g) override { g.fillAll(juce::Colour(0xff0b0b0d)); }
    ui::Look look; ui::Panel panel;
private:
    BrandungProcessor& proc; juce::TooltipWindow tips { this, 900 };
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(BrandungEditor)
};
