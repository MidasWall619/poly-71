#pragma once
#include "PluginProcessor.h"

class Look : public juce::LookAndFeel_V4 {
public:
    Look();
    void drawRotarySlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider&) override;
    void drawButtonBackground(juce::Graphics&, juce::Button&, const juce::Colour&, bool, bool) override;
    juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override;
    juce::Font getComboBoxFont(juce::ComboBox&) override;
    juce::Font getPopupMenuFont() override;
    juce::Font getTextButtonFont(juce::TextButton&, int) override;
};

// The middle of the circle: a stone you drag towards the rings you want to hear.
class Stone : public juce::Component, public juce::SettableTooltipClient {
public:
    explicit Stone(NibelungProcessor&);
    void paint(juce::Graphics&) override;
    bool hitTest(int, int) override;
    void mouseDown(const juce::MouseEvent&) override;
    void mouseDrag(const juce::MouseEvent&) override;
    void mouseUp(const juce::MouseEvent&) override;
    void mouseDoubleClick(const juce::MouseEvent&) override;
    bool keyPressed(const juce::KeyPress&) override;
    void tick();
private:
    void put(juce::Point<float>, bool whole = false);
    NibelungProcessor& proc; float x = 0, y = 0, nx = 0, ny = 0; bool held = false; juce::ParameterAttachment ax, ay;
};

// The four rectifiers of a diode ring, drawn as in the patent. A click turns one round, the next click pulls it out, the next puts it back.
class Diodes : public juce::Component, public juce::SettableTooltipClient {
public:
    Diodes(NibelungProcessor&, int which);
    void paint(juce::Graphics&) override;
    void mouseDown(const juce::MouseEvent&) override;
    void mouseMove(const juce::MouseEvent&) override;
    void mouseExit(const juce::MouseEvent&) override { over = -1; repaint(); }
    std::vector<learn::Spot> spots() const;
private:
    juce::Point<float> middle(int) const; int near(juce::Point<float>) const;
    NibelungProcessor& proc; int ring, over = -1, way[4] {}; juce::OwnedArray<juce::ParameterAttachment> atts;
};

// The patch bay, lying over the whole panel: it takes the mouse at the sockets only.
class Cables : public juce::Component {
public:
    using Pt = juce::Point<float>;
    explicit Cables(NibelungProcessor&);
    std::array<Pt, nib::kSources> out {}; std::array<Pt, nib::kDests> in {};
    void sync(); void tick(); juce::String hint() const;
    void paint(juce::Graphics&) override; bool hitTest(int, int) override;
    void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; void mouseMove(const juce::MouseEvent&) override; void mouseExit(const juce::MouseEvent&) override;
private:
    struct Rope { int source = 0, dest = 0; std::vector<Pt> now, old; float link = 10; bool falling = false; int age = 0; juce::Rectangle<float> box; };
    Rope make(int, int, Pt, Pt) const; bool move(Rope&); void draw(juce::Graphics&, const Rope&, bool) const; void slack(Rope&, Pt, Pt) const;
    int outNear(Pt, float) const, inNear(Pt, float) const; void hover(Pt); void menu(int dest); void set(int dest, int source);
    NibelungProcessor& proc; std::vector<Rope> ropes; Rope hand; bool carrying = false, moved = false, heldIn = true, wasThere = false; Pt mouse, handAt; int overOut = -1, overIn = -1, version = -1;
};

class Panel : public juce::Component, private juce::Timer {
public:
    static constexpr int W = 1280, H = 812;
    explicit Panel(NibelungProcessor&);
    ~Panel() override;
    void paint(juce::Graphics&) override;
    void mouseDown(const juce::MouseEvent&) override;
    void mouseMove(const juce::MouseEvent&) override;
    void choose(int ring);
    Cables& bay() { return cables; }
    void tick() { timerCallback(); }                           // for tests
private:
    void timerCallback() override;
    void knob(int id, juce::Rectangle<int>, const juce::String& caption, const juce::String& tip, int ring = -1);
    void list(int id, juce::Rectangle<int>, const juce::String& tip, int ring = -1);
    void coin(juce::Graphics&, int);
    int coinAt(juce::Point<int>) const;
    struct Item { juce::Component* c; int id, ring; juce::String caption; };
    NibelungProcessor& proc; Look look; int chosen = 0, hovered = -1; std::vector<Item> items; float glow[nib::kRings] {}, lamps[4] {}; juce::String hintText; NibelungProcessor::Patch pulled {}; int pulledVersion = -1;
    juce::OwnedArray<juce::Component> owned; juce::OwnedArray<juce::AudioProcessorValueTreeState::SliderAttachment> sliders; juce::OwnedArray<juce::AudioProcessorValueTreeState::ComboBoxAttachment> lists; juce::OwnedArray<juce::AudioProcessorValueTreeState::ButtonAttachment> buttons;
    learn::ComboBox presetBox; learn::TextButton back { "<" }, next { ">" }, pull { "PULL CABLES" }, bypass { "BYPASS" }, filter { "FILTER" };
    Stone stone; Diodes diodes1, diodes2; Cables cables;
    learn::Links links { *this, proc.learned };
};

class NibelungEditor : public juce::AudioProcessorEditor {
public:
    explicit NibelungEditor(NibelungProcessor&);
    void resized() override { panel.setTransform(juce::AffineTransform::scale((float) getWidth() / (float) Panel::W)); }
    Panel panel;
private:
    juce::TooltipWindow tips { this, 600 };
};
