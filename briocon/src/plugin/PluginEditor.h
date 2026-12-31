#pragma once
#include "PluginProcessor.h"

namespace ui {
constexpr int kW = 1600, kH = 880;
using juce::Rectangle; using juce::String; using Point2 = juce::Point<float>;

struct Look : juce::LookAndFeel_V4 { Look(); juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override; juce::Font getPopupMenuFont() override; };

struct Dial : learn::Slider {                                // the silver knobs
    void attach(BrioConProcessor&, const char* id); void paint(juce::Graphics&) override; std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> att;
};
struct Lamp : learn::Button {                                // square lit button: dark, ready, or on
    void paintButton(juce::Graphics&, bool, bool) override; void show(int l) { if (l != light) { light = l; repaint(); } }
    String id, caption, help; int light = 0, glyph = -1, tint = 0; bool diamond = false; bool hitTest(int x, int y) override;
};
struct Artwork : juce::Component { Artwork() { setInterceptsMouseClicks(false, false); setBufferedToImage(true); } void paint(juce::Graphics&) override; };
struct Leds : juce::Component { void paint(juce::Graphics&) override; float l = 0, r = 0; bool over = false; };
struct Stick : juce::Component, juce::SettableTooltipClient {
    explicit Stick(BrioConProcessor& p) : proc(p) {} void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent& e) override { mouseDrag(e); } void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; BrioConProcessor& proc;
};
struct SplitBar : juce::Component, juce::SettableTooltipClient {       // the pointer above a keyboard
    void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent& e) override { mouseDrag(e); } void mouseDrag(const juce::MouseEvent&) override; juce::MidiKeyboardComponent* keys = nullptr; int note = 60; std::function<void(int)> moved;
};

enum Page { Envelope, Routing, Voices, Parts, Setup, Service, kPages };
struct Panel;
struct Screen : juce::Component {
    explicit Screen(Panel& p) : panel(p) { setOpaque(true); } void paint(juce::Graphics&) override;
    void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; void mouseDoubleClick(const juce::MouseEvent&) override; void mouseMove(const juce::MouseEvent&) override; void mouseExit(const juce::MouseEvent&) override;
    std::vector<learn::Spot> spots() const; std::vector<const char*> rows() const;
    void text(juce::Graphics&, float x, float y, const String&, float bright = .8f, bool inverse = false) const; Point2 at(int point) const; void layout(); Point2 node(int osc) const; int nodeAt(Point2) const; int voiceAt(Point2) const; void slide(const juce::MouseEvent&);
    Panel& panel; int page = Envelope, held = -1, hover = -1; bool moving = false; Point2 pull; std::array<float, ads::kPoints + 2> xs {}; float zoom = 1, scale = 1;      // envelope drawing, kept still while a point is held
};
enum Ask { AskVoice, AskOsc, AskPoint, AskCount, AskTrack, AskTempo };

struct Panel : juce::Component, juce::Timer {
    explicit Panel(BrioConProcessor&); ~Panel() override { stopTimer(); }
    void timerCallback() override; void press(const String& id, bool shift); int light(const String& id) const; void digit(int); void answer(); void ask(Ask, const String& question); void say(const String&, int ticks = 90); void toggle(const char* mode); void open(int page); void loadFile(); void saveFile(bool whole);
    Dial& dial(size_t i) { return dials[i]; } String status() const;
    BrioConProcessor& proc; Artwork art; Screen screen { *this }; Leds leds; Stick stick; std::array<Dial, 14> dials; std::array<Dial, 9> syn; std::vector<std::unique_ptr<Lamp>> lamps; Lamp disk; juce::MidiKeyboardComponent lower, upper; SplitBar splitLower, splitUpper;
    bool knobs = true, intoPart = false, splitting = false, shiftSeen = false; std::unique_ptr<ads::Env> carried; std::unique_ptr<ads::Slot> clip; Ask question = AskVoice; String prompt, digits, note, hint; int hold = 0, version = -1, ticks = 0; double watch = 0; bool watchRuns = false; juce::uint32 watchFrom = 0; std::vector<int> chord[2]; juce::BigInteger wasDown[2]; float shownLook = -2; std::unique_ptr<juce::FileChooser> chooser; int lastEnsemble = 0;
    learn::Links links { *this, proc.learned };
};
}
class BrioConEditor : public juce::AudioProcessorEditor {
public:
    explicit BrioConEditor(BrioConProcessor&); ~BrioConEditor() override { setLookAndFeel(nullptr); }
    void resized() override; void paint(juce::Graphics& g) override { g.fillAll(juce::Colours::black); }
    ui::Look look; ui::Panel panel;
private:
    BrioConProcessor& proc; juce::TooltipWindow tips { this, 700 };
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(BrioConEditor)
};
