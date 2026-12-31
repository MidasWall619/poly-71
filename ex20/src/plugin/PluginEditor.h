#pragma once
#include "PluginProcessor.h"

namespace ui {
constexpr int kW = 1480, kH = 566;

enum Page { Harmonics, VoicePage, Envelope, FilterPage, Output, Play, kPages };

// One editable value of a sound: where it sits on the sixteen sliders and how the display writes it.
struct Setting {
    juce::String id, label, name; int page; float low, high; bool whole;
    std::function<float(const ex20::Patch&, int)> get; std::function<void(ex20::Patch&, int, float)> set; std::function<juce::String(float)> text; float curve = 1;
    bool perLayer() const { return page <= Envelope; }
};
const std::vector<Setting>& settings();

struct Look : juce::LookAndFeel_V4 { Look(); juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override; juce::Font getPopupMenuFont() override; };

struct Display : juce::Component {                           // two lines of forty characters
    void paint(juce::Graphics&) override; void show(const juce::String& a, const juce::String& b) { if (a != top || b != bottom) { top = a; bottom = b; repaint(); } }
    void mouseDown(const juce::MouseEvent& e) override { if (onClick && !e.mods.isPopupMenu()) onClick(); }
    std::function<void()> onClick; juce::String top, bottom;
};
struct Push : learn::Button {                                 // square key with a lamp above
    void paintButton(juce::Graphics&, bool, bool) override;
    juce::String caption; bool lamp = false, chosen = false, hasLamp = true; void set(bool l, bool c = false) { if (l != lamp || c != chosen) { lamp = l; chosen = c; repaint(); } }
};
struct Fader : learn::Slider {
    void attach(ZwanzigerProcessor&, const char* id); void paint(juce::Graphics&) override; std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> att;
};
struct Bank : juce::Component {                              // the sixteen sliders
    void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override;
    void mouseMove(const juce::MouseEvent&) override; void mouseExit(const juce::MouseEvent&) override; void mouseDoubleClick(const juce::MouseEvent&) override; void mouseWheelMove(const juce::MouseEvent&, const juce::MouseWheelDetails&) override;
    int slot(float x) const { return juce::jlimit(0, 15, (int) (x * 16 / (float) getWidth())); }
    std::array<float, 16> pos {}; std::array<juce::String, 16> label; int used = 16, hover = -1, held = -1; float grab = 0;
    std::function<void(int, float)> onMove; std::function<void(int)> onReset, onHover; std::function<void(int, bool)> onGrab; bool sweep = false;
};
struct Artwork : juce::Component { Artwork() { setInterceptsMouseClicks(false, false); setBufferedToImage(true); } void paint(juce::Graphics&) override; };

struct Panel : juce::Component, juce::Timer {
    explicit Panel(ZwanzigerProcessor&); ~Panel() override { stopTimer(); }
    void timerCallback() override; void refresh(); void select(int page, int layer); void moved(int slot, float pos); void reset(int slot); void menu(); void message(const juce::String&, int ticks = 45);
    juce::String describe(int slot); void showBank(int first);
    ZwanzigerProcessor& proc; Artwork art; Display display; Bank bank; std::array<Fader, 4> faders; std::array<Push, 12> matrix; std::array<Push, 20> voices; Push back, next, load, save; juce::MidiKeyboardComponent keyboard;
    int page = Harmonics, layer = 0, version = -1, hold = 0, first = 0, focus = -1; juce::String note; std::unique_ptr<juce::FileChooser> chooser; std::vector<const Setting*> shown; juce::String slotId(int slot) const;
    learn::Links links { *this, proc.learned };
};
}

class ZwanzigerEditor : public juce::AudioProcessorEditor {
public:
    explicit ZwanzigerEditor(ZwanzigerProcessor&); ~ZwanzigerEditor() override { setLookAndFeel(nullptr); }
    void resized() override; void paint(juce::Graphics& g) override { g.fillAll(juce::Colour(0xff0c0c0e)); }
    ui::Look look; ui::Panel panel;
private:
    ZwanzigerProcessor& proc; juce::TooltipWindow tips { this, 900 };
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(ZwanzigerEditor)
};
