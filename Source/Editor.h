#pragma once
#include "Processor.h"

juce::Font goo(float size);  // display lettering
juce::Font words(float size);

class SlimeLook : public juce::LookAndFeel_V4 {
public:
    SlimeLook();
    void drawRotarySlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider&) override;
    void drawLinearSlider(juce::Graphics&, int, int, int, int, float, float, float, juce::Slider::SliderStyle, juce::Slider&) override;
    int getSliderThumbRadius(juce::Slider&) override { return 10; }
    void drawButtonBackground(juce::Graphics&, juce::Button&, const juce::Colour&, bool, bool) override;
    void drawButtonText(juce::Graphics&, juce::TextButton&, bool, bool) override;
    void drawComboBox(juce::Graphics&, int, int, bool, int, int, int, int, juce::ComboBox&) override;
    void positionComboBoxText(juce::ComboBox&, juce::Label&) override;
    void drawComboBoxTextWhenNothingSelected(juce::Graphics&, juce::ComboBox&, juce::Label&) override;
    juce::Font getComboBoxFont(juce::ComboBox&) override { return words(15); }
    juce::Font getPopupMenuFont() override { return words(16); }
};

struct Creature : juce::Component { // the slime
    explicit Creature(GlorpProcessor& p) : proc(p) { setInterceptsMouseClicks(false, false); }
    void paint(juce::Graphics&) override; void step();
    GlorpProcessor& proc; float lv = 0, mo = 0, t = 0, look = 1, burst = 0, chomp = 0; juce::Random rnd;
};
struct LaneView : juce::Component {
    explicit LaneView(GlorpProcessor& p) : proc(p) { setWantsKeyboardFocus(true); setTitle("Lane editor"); }
    void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; bool keyPressed(const juce::KeyPress&) override;
    void put(juce::Point<float>); void turn(int); float* data() { return tab == 4 ? proc.pat.wob : proc.pat.lane[tab]; }
    GlorpProcessor& proc; int tab = 0, cur = 0, last = -1; float lastV = 0; bool drawing = false; std::function<void()> onEdit;
};
struct BarView : juce::Component {
    explicit BarView(GlorpProcessor& p) : proc(p) { setWantsKeyboardFocus(true); setTitle("Organ drawbars"); }
    void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; bool keyPressed(const juce::KeyPress&) override;
    GlorpProcessor& proc; int bank = 0, cur = 0; std::function<void()> onEdit; bool dirty = false;
};
struct FoodView : juce::Component {
    explicit FoodView(GlorpProcessor& p) : proc(p) { setInterceptsMouseClicks(false, false); }
    void paint(juce::Graphics&) override; GlorpProcessor& proc;
};
struct KeyView : juce::Component {
    explicit KeyView(GlorpProcessor& p) : proc(p) {}
    void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent& e) override { mouseDown(e); } void mouseUp(const juce::MouseEvent&) override;
    int hit(juce::Point<float>) const; juce::Rectangle<float> area(int) const; static bool black(int n) { n %= 12; return n == 1 || n == 3 || n == 6 || n == 8 || n == 10; }
    ~KeyView() override { if (held >= 0) proc.keys.noteOff(1, held, 0); }
    GlorpProcessor& proc; int held = -1; static constexpr int LO = 24, HI = 60; // C1 to C4
};

class Face : public juce::Component, public juce::FileDragAndDropTarget, private juce::Timer {
public:
    explicit Face(GlorpProcessor&); ~Face() override;
    void paint(juce::Graphics&) override; void resized() override;
    bool isInterestedInFileDrag(const juce::StringArray&) override { return true; } void filesDropped(const juce::StringArray&, int, int) override;
    static constexpr int W = 1000, H = 800;
private:
    void timerCallback() override; void setTab(int); void refresh(); void mine(); void eat(const juce::File&);
    using APVTS = juce::AudioProcessorValueTreeState;
    GlorpProcessor& proc; SlimeLook look; Creature pet; LaneView lane; BarView bars; FoodView food; KeyView keyb;
    juce::ComboBox preset, chew, into; juce::TextButton splat { "Splat!" }, feed { "Feed it!" }; juce::TextButton tabs[5], banks[4];
    struct Ctl { juce::String id, name; std::unique_ptr<juce::Component> c; std::unique_ptr<APVTS::SliderAttachment> s; std::unique_ptr<APVTS::ComboBoxAttachment> b; int tab = -1; juce::Rectangle<int> r; };
    std::vector<Ctl> ctls; void add(const char* id, const char* name, juce::Rectangle<int>, int tab = -1);
    juce::Slider big[4]; std::unique_ptr<APVTS::SliderAttachment> bigA[4]; std::unique_ptr<juce::FileChooser> chooser; juce::String foodText; int seenPat = -1, seenFood = -1;
};
class GlorpEditor : public juce::AudioProcessorEditor {
public:
    explicit GlorpEditor(GlorpProcessor&); void resized() override; void paint(juce::Graphics& g) override { g.fillAll(juce::Colour(0xff6a2be0)); }
private: Face face;
};
