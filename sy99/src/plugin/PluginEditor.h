#pragma once
#include "PluginProcessor.h"

namespace ui {
constexpr int kW = 1480, kH = 832, kPageY = 128, kPageH = 612;
enum Room { Common, Operators, Elements, Filters, Samples, Effects, Drums, ImageSynth, kRooms };
namespace col { const juce::Colour black { 0xff0d0e10 }, panel { 0xff17191c }, edge { 0xff2b2e33 }, print { 0xffc9ced3 }, dim { 0xff7f868e }, teal { 0xff46b7ae }, gold { 0xffe6d36a }, red { 0xffd8463a }, lcd { 0xff9fc6c4 }, ink { 0xff12262b }, slate { 0xff2c4254 }; }
juce::Font font(float h, bool wide = false);

struct Look : juce::LookAndFeel_V4 { Look(); juce::Typeface::Ptr getTypefaceForFont(const juce::Font&) override; juce::Font getPopupMenuFont() override; void drawPopupMenuBackgroundWithOptions(juce::Graphics&, int, int, const juce::PopupMenu::Options&) override; };

// Many faders in one component. A cell holds the number of its fader; the bank draws them, moves them and lists their choices.
struct Cell { int id; juce::Rectangle<int> r; bool named = false; int shown = -99999; juce::uint8 tint = 0; };
struct Bank : juce::Component {
    explicit Bank(KagamiProcessor& p) : proc(p) { setWantsKeyboardFocus(false); }
    void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; void mouseDoubleClick(const juce::MouseEvent&) override; void mouseWheelMove(const juce::MouseEvent&, const juce::MouseWheelDetails&) override; void mouseMove(const juce::MouseEvent&) override; void mouseExit(const juce::MouseEvent&) override;
    void refresh(bool all = false); void clear() { cells.clear(); heads.clear(); active = -1; } int find(juce::Point<int>) const; void menu(int cell);
    void add(int id, int x, int y, int w, int h, bool named, int tint = 0) { cells.push_back({ id, { x, y, w, h }, named, -99999, (juce::uint8) tint }); }
    struct Head { juce::Rectangle<int> r; juce::String text; int kind; }; void head(int x, int y, int w, int h, const juce::String& t, int kind = 0) { heads.push_back({ { x, y, w, h }, t, kind }); }
    KagamiProcessor& proc; std::vector<Cell> cells; std::vector<Head> heads; int active = -1, hover = -1, from = 0; float wheel = 0; bool moved = false; std::function<void(int)> onTouch; std::function<void(juce::Graphics&)> under;
};
struct Push : juce::Button { Push() : juce::Button({}) {} Push(const juce::String& t) : juce::Button({}), caption(t) {} void paintButton(juce::Graphics&, bool, bool) override; juce::String caption; bool lamp = false; int style = 0; void set(bool l) { if (l != lamp) { lamp = l; repaint(); } } };       // style 0 panel key, 1 gold text
struct Display : juce::Component, juce::SettableTooltipClient { explicit Display(KagamiProcessor& p) : proc(p) {} void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; KagamiProcessor& proc; juce::String line, value; std::function<void()> onList; };
struct Wheel : juce::Component, juce::SettableTooltipClient { Wheel(KagamiProcessor& p, bool b) : proc(p), bend(b) {} void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent& e) override { mouseDrag(e); } void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; KagamiProcessor& proc; bool bend; };

// The picture itself, the brushes and the moving scan.
struct Canvas : juce::Component {
    explicit Canvas(KagamiProcessor& p) : proc(p) {} void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; void mouseUp(const juce::MouseEvent&) override; void mouseMove(const juce::MouseEvent&) override; void mouseExit(const juce::MouseEvent&) override { where = {}; }
    void render(); juce::Point<float> toPicture(juce::Point<float>) const; void publish(); void undo(); void remember();
    KagamiProcessor& proc; kg::BrushSet brush; int side = 0, view = 0; bool drawPath = false, cloneSet = false; std::shared_ptr<kg::Picture> work; std::vector<kg::PicturePtr> back; std::vector<kg::PathPoint> path; juce::Image shown { juce::Image::RGB, 256, 128, true }; juce::Point<float> last, clone; kg::make::Rng rnd { 991 }; juce::String where;
};
struct Strip : juce::Component { explicit Strip(KagamiProcessor& p) : proc(p) {} void paint(juce::Graphics&) override; KagamiProcessor& proc; };
struct Tools : juce::Component { explicit Tools(Canvas& c) : canvas(c) {} void paint(juce::Graphics&) override; void mouseDown(const juce::MouseEvent&) override; void mouseDrag(const juce::MouseEvent&) override; Canvas& canvas; std::function<void()> onChange; };
struct ImageRoom : juce::Component {
    explicit ImageRoom(KagamiProcessor&); void paint(juce::Graphics&) override; void resized() override; void tick(); void browse(int side); void pictures(int side); KagamiProcessor& proc; Canvas canvas; Strip strip; Tools tools; Bank bank; std::array<Push, kg::kFilters> filters; Push picA, picB, swap, view, load, save, undo, clear, pathKey, grow, grow2, again; std::function<void(const juce::String&)> say; std::unique_ptr<juce::FileChooser> chooser; int lastChange = -1;
};

struct Keys : juce::MidiKeyboardComponent { using MidiKeyboardComponent::MidiKeyboardComponent; void drawBlackNote(int, juce::Graphics& g, juce::Rectangle<float> r, bool down, bool over, juce::Colour) override { g.setColour(juce::Colour(0xff0a0b0c)); g.fillRect(r); g.setGradientFill({ down ? col::teal.darker(.3f) : juce::Colour(over ? 0xff3c4046 : 0xff2b2e32), 0, r.getY(), juce::Colour(down ? 0xff1c4a46 : 0xff17191b), 0, r.getBottom(), false }); g.fillRect(r.reduced(2, 0).withTrimmedBottom(5)); } };
struct Panel : juce::Component, juce::FileDragAndDropTarget, juce::Timer {
    explicit Panel(KagamiProcessor&); ~Panel() override { stopTimer(); }
    void paint(juce::Graphics&) override; void timerCallback() override; void show(int room); void layout(); void voices(); void message(const juce::String& m) { note = m; hold = 80; } void touch(int id); bool isInterestedInFileDrag(const juce::StringArray&) override { return true; } void filesDropped(const juce::StringArray&, int, int) override; void browse(); void drawOperators(juce::Graphics&);
    KagamiProcessor& proc; Bank bank, own; Display display; ImageRoom image; std::array<Push, kRooms> rooms; std::array<Push, 4> elements; Push back, next, load, save, clearWaves; Wheel bendWheel, modWheel; Keys keyboard; int room = 0, hold = 0, seenElement = 0, lastChange = -1; juce::String note; std::unique_ptr<juce::FileChooser> chooser;
};
}
class KagamiEditor : public juce::AudioProcessorEditor {
public:
    explicit KagamiEditor(KagamiProcessor&); ~KagamiEditor() override { setLookAndFeel(nullptr); }
    void resized() override; void paint(juce::Graphics& g) override { g.fillAll(ui::col::black); }
    ui::Look look; ui::Panel panel;
private:
    KagamiProcessor& proc; juce::TooltipWindow tips { this, 900 };
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(KagamiEditor)
};
