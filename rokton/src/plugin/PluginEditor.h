#pragma once
#include "PluginProcessor.h"

namespace ui {
constexpr int kConsoleW = 1000, kBoxW = 600, kH = 890;
enum class Cap { Cream, Green, Red };
enum class KeyStyle { Black, Ivory, Red, Grey, Orange };

class Look : public juce::LookAndFeel_V4 {
public:
    Look();
    void drawRotarySlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider&) override;
    void drawComboBox(juce::Graphics&, int, int, bool, int, int, int, int, juce::ComboBox&) override;
    juce::Font getComboBoxFont(juce::ComboBox&) override;
    juce::Font getPopupMenuFont() override;
    juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override;
};

// A square push button with an optional lamp behind its window.
class Key : public learn::Button {
public:
    void paintButton(juce::Graphics&, bool over, bool down) override;
    void setLit(bool b) { if (b != lit) { lit = b; repaint(); } }
    KeyStyle style = KeyStyle::Black; bool lamp = true, lit = false; juce::String text;
};

// A metal bat switch on a hexagonal nut.
class Toggle : public learn::Button {
public:
    Toggle() { setClickingTogglesState(true); }
    void paintButton(juce::Graphics&, bool over, bool down) override;
};

class Knob : public learn::Slider {
public:
    void attach(RoktonProcessor&, const juce::String& id, Cap, bool dot = true);
    Cap cap = Cap::Cream; bool darkTicks = false;
private:
    std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> att;
};

// Everything printed on the metal. Cached, because it only changes with the language.
class Artwork : public juce::Component {
public:
    explicit Artwork(RoktonProcessor& p) : proc(p) { setInterceptsMouseClicks(false, false); setBufferedToImage(true); }
    void paint(juce::Graphics&) override;
private:
    void console(juce::Graphics&); void box(juce::Graphics&); void mods(juce::Graphics&);
    RoktonProcessor& proc;
};

class Grid : public juce::Component, public juce::SettableTooltipClient {
public:
    static constexpr int kLabel = 118, kCell = 28, kTop = 26, kRowH = 38;
    explicit Grid(RoktonProcessor& p) : proc(p) {}
    void paint(juce::Graphics&) override;
    void mouseDown(const juce::MouseEvent&) override;
    void mouseDrag(const juce::MouseEvent&) override;
    void mouseUp(const juce::MouseEvent&) override;
    void refresh(); std::vector<learn::Spot> spots() const;
    std::function<void(juce::String)> say;
private:
    static int rowAt(int line);
    RoktonProcessor& proc;
    int line = -1, step = -1, startVel = 0, playing = -1; enum { None, Undecided, Velocity, Paint } mode = None;
};

class MidiChip : public juce::Component, public juce::SettableTooltipClient {
public:
    explicit MidiChip(RoktonProcessor& p) : proc(p) { setMouseCursor(juce::MouseCursor::DraggingHandCursor); }
    void paint(juce::Graphics&) override;
    void mouseDrag(const juce::MouseEvent&) override;
    void mouseUp(const juce::MouseEvent&) override { dragging = false; repaint(); }
    std::function<void(juce::String)> say;
private:
    RoktonProcessor& proc; bool dragging = false;
};

class Panel : public juce::Component, private juce::Timer {
public:
    explicit Panel(RoktonProcessor&);
    ~Panel() override;
    void paintOverChildren(juce::Graphics&) override;
    void dropped(const juce::File&);
    bool dropping = false;
    std::function<void()> onUnit;
    int width() const { return proc.unit != RoktonProcessor::NoUnit ? kConsoleW + kBoxW : kConsoleW; }
    void showBox();
private:
    void timerCallback() override;
    void language();
    void refresh();
    void say(const juce::String& s) { message = s; messageTicks = 90; }
    void remember();                              // for UNDO
    juce::String T(const char* ru, const char* en) const;
    void toggle(const juce::String& id) { proc.setParam(id, proc.get(id) > .5f ? 0.f : 1.f); }
    void addKey(Key&, juce::Rectangle<int>, KeyStyle, std::function<void()>);

    RoktonProcessor& proc; Look look; Artwork art;
    juce::OwnedArray<Knob> knobs;
    std::array<Key, 5> drumKey; Key cymKey, hatKey, synthKey, outKey, modeKey, runKey;
    std::array<Key, 4> rowKey, colKey;
    std::array<learn::TextButton, 7> pads;           // invisible buttons over the channel names
    Key lang, boxKey, modsKey;
    std::array<Toggle, 8> modSwitch; juce::OwnedArray<juce::AudioProcessorValueTreeState::ButtonAttachment> modAtt; juce::OwnedArray<Knob> modKnobs; Key stockKey; int shownUnit = -1;
    learn::ComboBox kit;
    // the sequencer box
    Grid grid; MidiChip chip; std::array<Key, 4> slotKey; Key playKey, syncKey, copyKey, clearKey, undoKey;
    learn::ComboBox rateBox, chainBox; std::unique_ptr<juce::AudioProcessorValueTreeState::ComboBoxAttachment> chainAtt;
    juce::Component display;                        // only its bounds are used
    juce::String message, line1, line2; int messageTicks = 0;
    std::array<int, rk::kVoices> seen{}; std::array<float, rk::kVoices> glow{}; float tempoLamp = 0; int lastBeat = 0; bool wasPlaying = false;
    struct Snapshot { std::array<std::array<uint8_t, rk::kRows * rk::kSteps>, rk::kSlots> v; std::array<int, rk::kSlots> len, rate; int slot, chain; }; std::unique_ptr<Snapshot> undo;
    bool shownEnglish = false;
    learn::Links links{*this, proc.learned};
};
} // namespace ui

class RoktonEditor : public juce::AudioProcessorEditor, public juce::FileDragAndDropTarget {
public:
    explicit RoktonEditor(RoktonProcessor&);
    void resized() override;
    bool isInterestedInFileDrag(const juce::StringArray&) override;
    void fileDragEnter(const juce::StringArray&, int, int) override { panel.dropping = true; panel.repaint(); }
    void fileDragExit(const juce::StringArray&) override { panel.dropping = false; panel.repaint(); }
    void filesDropped(const juce::StringArray&, int, int) override;
private:
    void fit(float scale);
    RoktonProcessor& proc;
    ui::Panel panel;
    juce::TooltipWindow tips{this, 600};
};
