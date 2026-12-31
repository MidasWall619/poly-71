#pragma once
#include "PluginProcessor.h"

namespace ui {
constexpr int kW = 1800, kH = 1112;
using juce::Rectangle; using juce::String; using Point2 = juce::Point<float>;

struct Look : juce::LookAndFeel_V4 { Look(); juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override; juce::Font getPopupMenuFont() override; };

struct Dial : learn::Slider {                                // the turned aluminium knobs
    void attach(BrioConProcessor&, const char* id); void paint(juce::Graphics&) override; std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> att;
};
struct Lamp : learn::Button {                                // square lit button: dark, ready, or on
    void paintButton(juce::Graphics&, bool, bool) override; void show(int l) { if (l != light) { light = l; repaint(); } }
    String id, caption, help; int light = 0, glyph = -1, tint = 0; bool diamond = false; bool hitTest(int x, int y) override;
};
struct Artwork : juce::Component { Artwork() { setInterceptsMouseClicks(false, false); setBufferedToImage(true); } void paint(juce::Graphics&) override; };
struct Leds : juce::Component { void paint(juce::Graphics&) override; float l = 0, r = 0; bool over = false; };
// The black joystick beside the upper keyboard, or the lever in its chrome plate beside the lower one.
struct Stick : juce::Component, juce::SettableTooltipClient {
    Stick(BrioConProcessor& p, bool isLever) : proc(p), lever(isLever) {} void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent& e) override { mouseDrag(e); } void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; BrioConProcessor& proc; bool lever;
};
struct Manual : juce::MidiKeyboardComponent {
    explicit Manual(juce::MidiKeyboardState& s) : MidiKeyboardComponent(s, horizontalKeyboard) {} void drawWhiteNote(int, juce::Graphics&, Rectangle<float>, bool, bool, juce::Colour, juce::Colour) override; void drawBlackNote(int, juce::Graphics&, Rectangle<float>, bool, bool, juce::Colour) override;
};
struct SplitBar : juce::Component, juce::SettableTooltipClient {       // a small white tick on the felt above a keyboard
    void paint(juce::Graphics&) override; void mouseEnter(const juce::MouseEvent&) override { repaint(); } void mouseExit(const juce::MouseEvent&) override { repaint(); } void mouseDown(const juce::MouseEvent& e) override { mouseDrag(e); } void mouseDrag(const juce::MouseEvent&) override; juce::MidiKeyboardComponent* keys = nullptr; int note = 60; std::function<void(int)> moved;
};

enum Page { Envelope, Routing, Voices, Parts, Setup, Playing, Service, Score, Boot, Orchestra, kPages };
struct Panel;
// 28 characters by 16 lines, as the original's
struct Screen : juce::Component {
    explicit Screen(Panel& p) : panel(p) {} void paint(juce::Graphics&) override;
    void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; void mouseDoubleClick(const juce::MouseEvent&) override; void mouseMove(const juce::MouseEvent&) override; void mouseExit(const juce::MouseEvent&) override; void mouseWheelMove(const juce::MouseEvent&, const juce::MouseWheelDetails&) override;
    std::vector<learn::Spot> spots() const; std::vector<const char*> rows() const;
    void text(juce::Graphics&, float col, float row, const String&, float bright = .92f, bool inverse = false) const; Point2 at(int point) const; void layout(); Point2 node(int osc) const; int nodeAt(Point2) const; int voiceAt(Point2) const; void slide(const juce::MouseEvent&); int entries() const; void turnPage(int by);
    struct Sign { int osc, kind; float x; };                 // kind 0 an oscillator, 1 plus, 2 the arrow of a modulator
    std::vector<Sign> formula() const; void drawEnvelope(juce::Graphics&); void drawRouting(juce::Graphics&); void drawParts(juce::Graphics&); void drawScore(juce::Graphics&); void drawOrchestra(juce::Graphics&); int partAt(Point2) const; float squeeze() const;
    Panel& panel; int page = Parts, held = -1, hover = -1, list = 0, kind = 0; bool moving = false; Point2 pull; std::array<float, ads::kPoints + 2> xs {}; float zoom = 1, scale = 1;      // envelope drawing, kept still while a point is held
};
enum Ask { AskVoice, AskOsc, AskPoint, AskCount, AskTrack, AskTempo, AskMeasure, AskTicks, AskBeats };

struct Panel : juce::Component, juce::Timer {
    explicit Panel(BrioConProcessor&); ~Panel() override { stopTimer(); }
    void timerCallback() override; void press(const String& id, bool shift); int light(const String& id) const; int state(const String& id) const; void digit(int); void answer(); void ask(Ask, const String& question); void say(const String&, int ticks = 90); void toggle(const char* mode); void open(int page); void loadFile(); void saveFile(bool whole); void deleteFile(); void diskMenu(); void print(); bool number(const String& id, int value); String typed() const; int sparkle(const String& id) const; void program(const String& id, bool shift); void sequence(int which); void alone(int part); void start();
    static juce::File disk(); String status() const; int numberOf(const ads::Slot&) const; double step() const { return juce::jmax(1. / 96, beats + ticks96 / 96.); }
    BrioConProcessor& proc; Artwork art; Screen screen { *this }; Leds leds; Stick stick, lever; std::array<Dial, 11> dials; std::array<Dial, 9> syn; std::vector<std::unique_ptr<Lamp>> lamps; Lamp drive; Manual lower, upper; SplitBar splitLower, splitUpper;
    bool knobs = true, intoPart = false, splitting = false, shiftSeen = false; std::unique_ptr<ads::Env> carried; std::unique_ptr<ads::Slot> clip; Ask question = AskVoice; String prompt, digits, note, echo; int hold = 0, version = -1, ticks = 0, area = -1, side = -1, booting = 0; bool asking = false; double watch = 0; bool watchRuns = false; juce::uint32 watchFrom = 0; std::vector<int> chord[2]; juce::BigInteger wasDown[2]; float shownLook = -2; std::unique_ptr<juce::FileChooser> chooser; int lastEnsemble = 0;
    double cursor = 0, copied = -1; int beats = 1, ticks96 = 0; std::vector<std::pair<int, int>> entry; juce::File doomed;       // MUSIC PROGRAMMER: where, how long, which keys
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
