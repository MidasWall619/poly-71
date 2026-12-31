#pragma once
#include "PluginProcessor.h"

namespace ui {
constexpr int kW = 1400, kH = 770;

struct Look : juce::LookAndFeel_V4 {
    Look();
    juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override;
    juce::Font getPopupMenuFont() override;
    juce::Font getTextButtonFont(juce::TextButton&, int) override;
    void drawRotarySlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider&) override;
};

struct Knob : juce::Slider {
    void attach(MaestroProcessor&, const char* id);
    std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> att;
};

struct Key : juce::Button {                                  // the cream push-buttons
    Key() : juce::Button({}) {}
    void paintButton(juce::Graphics&, bool, bool) override;
};

struct Cell : juce::Button {                                 // one name on the timbre field; clicking it presses both buttons
    Cell() : juce::Button({}) {}
    void paintButton(juce::Graphics&, bool, bool) override;
    juce::String text; bool lit = false;
};

struct Lamp : juce::Component { Lamp() { setInterceptsMouseClicks(false, false); } void paint(juce::Graphics&) override; void set(bool b) { if (b != on) { on = b; repaint(); } } bool on = false; };

struct Stick : juce::Component, juce::SettableTooltipClient {
    explicit Stick(MaestroProcessor& p) : proc(p) { setMouseCursor(juce::MouseCursor::DraggingHandCursor); setTitle("Joystick: pitch and vibrato"); }
    void paint(juce::Graphics&) override;
    void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override;
    void show(float b, float v) { if (std::abs(b - bend) + std::abs(v - vib) > .002f) { bend = b; vib = v; repaint(); } }
    MaestroProcessor& proc; float bend = 0, vib = 0;
};

struct Keyboard : juce::Component {
    explicit Keyboard(MaestroProcessor& p) : proc(p) { setTitle("Keyboard"); }
    void paint(juce::Graphics&) override;
    void mouseDown(const juce::MouseEvent& e) override { press(keyAt(e.position)); }
    void mouseDrag(const juce::MouseEvent& e) override { press(keyAt(e.position)); }
    void mouseUp(const juce::MouseEvent&) override { press(-1); }
    void refresh();
    juce::Rectangle<float> area(int key) const; static bool black(int key) { return juce::MidiMessage::isMidiNoteBlack(kLowKey + key); }
    int keyAt(juce::Point<float>) const; void press(int key);
    MaestroProcessor& proc; int down = -1; std::array<bool, kKeys> lit{};
};

struct Artwork : juce::Component { explicit Artwork(MaestroProcessor& p) : proc(p) { setInterceptsMouseClicks(false, false); setBufferedToImage(true); } void paint(juce::Graphics&) override; MaestroProcessor& proc; };

struct Panel : juce::Component, juce::Timer {
    explicit Panel(MaestroProcessor&);
    void timerCallback() override; void relabel();
    MaestroProcessor& proc; Artwork art; Stick stick; Keyboard keyboard;
    std::array<Knob, 9> knobs; std::array<Key, 5> arpKeys; std::array<Key, 4> groupKeys; std::array<Key, 5> regKeys;
    std::array<Lamp, 9> arpLamps; std::array<Lamp, 4> groupLamps; std::array<Lamp, 5> regLamps; std::array<Cell, 20> cells; juce::TextButton language;
};
}

class MaestroEditor : public juce::AudioProcessorEditor {
public:
    explicit MaestroEditor(MaestroProcessor&);
    ~MaestroEditor() override { setLookAndFeel(nullptr); }
    void resized() override; void paint(juce::Graphics& g) override { g.fillAll(juce::Colour(0xff1a1613)); }
    ui::Panel panel;
private:
    MaestroProcessor& proc; ui::Look look; juce::TooltipWindow tips{this, 700};
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(MaestroEditor)
};
