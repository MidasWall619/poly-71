#pragma once
#include "PluginProcessor.h"

namespace ui {
using Pt = juce::Point<float>;
constexpr int kW = 1600, kH = 930;
// The matrix
constexpr float kPitch = 25, kHoleX = 990, kHoleY = 150;
inline Pt hole(int row, int col) { return { kHoleX + (float) col * kPitch, kHoleY + (float) row * kPitch }; }
inline Pt bowl(int kind) { return { 1430.f + 58.f * (float) (kind - 1), 134 }; }
inline Pt plugAt(int p) { return { 50.f + 55.4f * (float) p, 752 }; }
inline Pt socketAt(int s) { return { 104.f + 140.f * (float) s, 862 }; }

struct Look : juce::LookAndFeel_V4 { Look(); juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override; juce::Font getPopupMenuFont() override; };

struct Knob : learn::Slider {
    enum Style { Vernier, Cap, Small };
    void bind(DeodarProcessor&, int index, Style, juce::Colour); void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; void mouseEnter(const juce::MouseEvent&) override; void mouseExit(const juce::MouseEvent&) override; void mouseDoubleClick(const juce::MouseEvent&) override; bool hitTest(int, int) override;
    int index = 0; Style style = Cap; juce::Colour colour; std::function<void(int)> onHover; std::function<void()> onReset; std::unique_ptr<juce::AudioProcessorValueTreeState::SliderAttachment> att;
};
struct Push : learn::Button { void paintButton(juce::Graphics&, bool, bool) override; void mouseEnter(const juce::MouseEvent& e) override { juce::Button::mouseEnter(e); if (onHover) onHover(hint); } void mouseExit(const juce::MouseEvent& e) override { juce::Button::mouseExit(e); if (onHover) onHover({}); } juce::String caption, hint; bool lit = false, list = false; std::function<void(const juce::String&)> onHover; };
struct Backdrop : juce::Component { Backdrop() { setInterceptsMouseClicks(false, false); setBufferedToImage(true); } void paint(juce::Graphics&) override; };
struct Meter : juce::Component { void paint(juce::Graphics&) override; void set(float target); void mouseDown(const juce::MouseEvent&) override { if (onFlip) onFlip(); } float at = 0, speed = 0, drawn = 9; bool signal = false; std::function<void()> onFlip; };
struct Stick : juce::Component {                                // stays where you leave it; hold Shift and it springs back
    explicit Stick(DeodarProcessor& p) : proc(p) {} void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; void mouseDoubleClick(const juce::MouseEvent&) override; void mouseEnter(const juce::MouseEvent&) override { if (onHover) onHover(true); } void mouseExit(const juce::MouseEvent&) override { if (onHover) onHover(false); }
    void tick(); void move(Pt); DeodarProcessor& proc; Pt start, shown { 9, 9 }; bool held = false, spring = false; std::function<void(bool)> onHover;
};
struct Button : juce::Component { void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent& e) override { if (!e.mods.isPopupMenu()) press(true); } void mouseUp(const juce::MouseEvent& e) override { if (!e.mods.isPopupMenu()) press(false); } void press(bool d) { down = d; if (onPress) onPress(d); repaint(); } bool down = false, lamp = false; std::function<void(bool)> onPress; };

// Everything you can pick up: pins and cables. It lies over the whole panel, but only takes the mouse where there is something to grab.
struct Bench : juce::Component {
    explicit Bench(DeodarProcessor&);
    struct Rope { int plug = -1, socket = -1; std::vector<Pt> now, old; float link = 0; bool falling = false; int age = 0; juce::Rectangle<float> box; };
    struct Loose { Pt at, speed; int kind; float lift, tilt, spin; int age; };
    void paint(juce::Graphics&) override; bool hitTest(int, int) override;
    void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; void mouseMove(const juce::MouseEvent&) override; void mouseExit(const juce::MouseEvent&) override;
    void tick(); void sync();
    static bool holeAt(Pt, int& row, int& col, float reach); static int bowlAt(Pt), plugNear(Pt, float), socketNear(Pt, float);
    juce::String text() const;                                   // what is under the hand
    DeodarProcessor& proc; Board shown; int version = -1; std::function<void(juce::Rectangle<int>, const juce::String&, juce::PopupMenu, std::function<void(int)>)> onMenu;
private:
    enum Carry { Nothing, PinInHand, CableInHand }; void hover(Pt); void aim(Pt); void setPin(int row, int col, int kind, bool step); void toss(Pt, int kind, Pt speed); void menu(int row, int col); Rope makeRope(int plug, int socket, Pt a, Pt b) const; bool moveRope(Rope&); void drawRope(juce::Graphics&, const Rope&, bool inHand) const;
    Pt endOf(const Rope& r, int end) const { return end ? socketAt(r.socket) : plugAt(r.plug); }
    Carry carry = Nothing; int kind = vcs::White, fromRow = -1, fromCol = -1, heldEnd = 0; bool moved = false; Pt mouse, handAt, handWas; float tilt = 0, tiltSpeed = 0, lift = 0; int row = -1, col = -1, overBowl = 0, overPlug = -1, overSocket = -1;
    std::array<std::array<float, 16>, 16> seat {}; std::vector<Rope> ropes; Rope hand; std::vector<Loose> loose; juce::Rectangle<float> dirty;
};

struct Panel : juce::Component, juce::Timer {
    explicit Panel(DeodarProcessor&); ~Panel() override { stopTimer(); }
    void timerCallback() override; void paintOverChildren(juce::Graphics&) override; void list(); void say(const juce::String& s) { note = s; hold = 200; } juce::String knobText(int) const, line() const;
    DeodarProcessor& proc; Backdrop back; std::vector<std::unique_ptr<Knob>> knobs; Meter meter; Stick stick; Button attack; Push preset, previous, next, tune, undo, clear, quality; juce::MidiKeyboardComponent keyboard; Bench bench;
    juce::String note, hovered, shownLine; int knob = -1, hold = 0, beat = 0; bool onStick = false;
    learn::Links links { *this, proc.learned };
};
}
class DeodarEditor : public juce::AudioProcessorEditor {
public:
    explicit DeodarEditor(DeodarProcessor&); ~DeodarEditor() override { setLookAndFeel(nullptr); }
    void resized() override; void paint(juce::Graphics& g) override { g.fillAll(juce::Colour(0xff2a1a10)); }
    ui::Look look; ui::Panel panel;
private:
    DeodarProcessor& proc;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(DeodarEditor)
};
