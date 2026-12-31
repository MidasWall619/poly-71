#include "PluginEditor.h"
#include <BinaryData.h>

namespace ui {
using juce::Colour; using juce::Graphics; using juce::Justification; using juce::Point; using juce::Rectangle;
namespace {
juce::String U(const char* s) { return juce::String::fromUTF8(s); }
const Colour kMetal{0xff9d9ea1}, kDeck{0xff86878b}, kInk{0xff1d1c1b}, kGloss{0xff14161c}, kField{0xff77777a}, kCream{0xfff3eede}, kPrint{0xffeceae4}, kLampOn{0xffff3b1f};
juce::Font head(float h) { static const auto t = juce::Typeface::createSystemTypefaceFor(BinaryData::RussoOneRegular_ttf, BinaryData::RussoOneRegular_ttfSize); return juce::Font(juce::FontOptions(t).withHeight(h)); }
juce::Font body(float h, float track = .02f) { static const auto t = juce::Typeface::createSystemTypefaceFor(BinaryData::MontserratSemiBold_ttf, BinaryData::MontserratSemiBold_ttfSize); return juce::Font(juce::FontOptions(t).withHeight(h)).withExtraKerningFactor(track); }

// Geometry taken from figure 1 of the owner's manual: fx, fy are millimetre-like units on that (sideways) drawing.
constexpr float X(float fy) { return 330 + (1100 - fy) * 1.028f; }
constexpr float Y(float fx) { return 26 + (fx - 335) * 1.05f; }
const Rectangle<int> kPanel{330, 26, 1000, 350}, kStickPlate{0, 178, 312, 190}, kStickWell{122, 204, 162, 128}, kBoard{85, 418, 1230, 322};
constexpr float kArpX = X(712), kFieldX = X(577);
constexpr int kHole = 74;                                    // knob component size
struct KnobSpec { const char* id; float fx, fy; Name name; const char* tip; };
const KnobSpec kKnobs[9] = {
    {"tune", 480, 1045, {"НАСТРОЙКА", "TUNE"}, "Tuning, two semitones either way. Double-click for A = 440."},
    {"chorus", 480, 955, {"ХОР", "CHORUS"}, "Chorus depth. All the way down switches it off."},
    {"cutoff", 480, 863, {"ЧАСТОТА СРЕЗА", "CUTOFF"}, "Filter cutoff. As on the original, it only works on the brass and the string bass."},
    {"decay", 480, 763, {"ЗАТУХАНИЕ", "DECAY"}, "How long notes ring after you let go. As on the original, no effect on the brass and the string bass."},
    {"vib_rate", 585, 1045, {"ЧАСТОТА", "RATE"}, "Vibrato speed, 2 to 36 Hz."},
    {"vib_depth", 585, 955, {"ГЛУБИНА", "DEPTH"}, "Vibrato depth. The joystick and the mod wheel add more."},
    {"resonance", 585, 863, {"РЕЗОНАНС", "RESONANCE"}, "Filter resonance, for the brass and the string bass."},
    {"volume", 585, 763, {"ГРОМКОСТЬ", "VOLUME"}, "Volume."},
    {"arp_speed", 400, 645, {"", ""}, "Arpeggio or tremolo speed."}};
struct ArpSpec { const char* id; float fx; Name name; const char* tip; };
const ArpSpec kArp[5] = {
    {"arp_start", 466, {"ПУСК", "START"}, "Starts the arpeggio in MEMORY mode. In KEYS mode it always runs."},
    {"arp_keys", 510, {"ПАМ/КЛАВ", "MEM/KEYS"}, "Memory: the last four notes keep playing after you let go. Keys: only the keys you hold."},
    {"arp_tremolo", 554, {"АРП/ТРЕМ", "ARP/TREM"}, "Arpeggio plays the notes in the order you pressed them. Tremolo repeats them together."},
    {"arp_back", 598, {"", ""}, "Arpeggio direction: forward, or forward and back."},
    {"arp_double", 642, {"", ""}, "Each arpeggio note once or twice."}};
const Name kGroups[4] = {{"КЛАВИШНЫЕ", "KEYBOARDS"}, {"СТРУННЫЕ", "STRINGS"}, {"ДЕРЕВЯННЫЕ", "WOODWINDS"}, {"МЕДНЫЕ", "BRASS"}};
constexpr float kGroupFx[4] = {402, 449, 496, 543}, kRegFy[5] = {452, 389.5f, 326.5f, 263.5f, 201};
const Rectangle<float> kGrid{X(483), Y(378), X(170) - X(483), Y(569) - Y(378)};

void textAt(Graphics& g, const juce::String& s, float cx, float cy, float h, Colour c, float track = .04f, float width = 190) {
    g.setColour(c); g.setFont(body(h, track)); g.drawText(s, Rectangle<float>(width, h + 6).withCentre({cx, cy}), Justification::centred, false);
}
void metal(Graphics& g, Rectangle<float> r, Colour c, float grain, int seed) {   // satin paint with a fine metallic grain
    g.setGradientFill(juce::ColourGradient(c.brighter(.13f), r.getX(), r.getY(), c.darker(.10f), r.getRight() * .7f, r.getBottom(), false)); g.fillRect(r);
    juce::Random rnd(seed); const int n = (int)(r.getWidth() * r.getHeight() / 9);
    for (int i = 0; i < n; ++i) { g.setColour((rnd.nextBool() ? juce::Colours::white : juce::Colours::black).withAlpha(grain * rnd.nextFloat())); g.fillRect(r.getX() + rnd.nextFloat() * r.getWidth(), r.getY() + rnd.nextFloat() * r.getHeight(), 1.2f, 1.2f); }
}
void arrow(Graphics& g, Point<float> a, Point<float> b, float w, float headSize) { juce::Path p; p.addArrow({a, b}, w, headSize, headSize * 1.1f); g.fillPath(p); }
void note(Graphics& g, float x, float y, float s) { juce::Path p; p.addEllipse(-s * .42f, -s * .28f, s * .84f, s * .56f); g.fillPath(p, juce::AffineTransform::rotation(-.35f).translated(x, y)); g.fillRect(x + s * .28f, y - s * 1.75f, s * .16f, s * 1.75f); }
}

// ---- Controls -----------------------------------------------------------------------------------------------------------------
Look::Look() {
    setColour(juce::PopupMenu::backgroundColourId, Colour(0xff26262a)); setColour(juce::PopupMenu::textColourId, kPrint); setColour(juce::PopupMenu::highlightedBackgroundColourId, Colour(0xffa93220));
    setColour(juce::TooltipWindow::backgroundColourId, kCream); setColour(juce::TooltipWindow::textColourId, kInk); setColour(juce::TooltipWindow::outlineColourId, kInk);
    setColour(juce::BubbleComponent::backgroundColourId, kCream); setColour(juce::BubbleComponent::outlineColourId, kInk); setColour(juce::TextButton::buttonColourId, juce::Colours::transparentBlack);
    setColour(juce::TextButton::textColourOffId, kInk); setColour(juce::ComboBox::outlineColourId, kInk.withAlpha(.35f));
}
juce::Typeface::Ptr Look::getTypefaceForFont(const juce::Font& f) { return f.getTypefaceName() == juce::Font::getDefaultSansSerifFontName() ? body(12).getTypefacePtr() : LookAndFeel_V4::getTypefaceForFont(f); }
juce::Font Look::getTextButtonFont(juce::TextButton&, int) { return body(11.f, .05f); }
juce::Font Look::getPopupMenuFont() { return body(15.f); }

void Look::drawRotarySlider(Graphics& g, int x, int y, int w, int h, float pos, float a0, float a1, juce::Slider& s) {
    const auto r = Rectangle<int>(x, y, w, h).toFloat(); const float cx = r.getCentreX(), cy = r.getCentreY(), a = a0 + pos * (a1 - a0), hole = 30.f, skirt = 27.f, top = 21.f;
    g.setColour(Colour(0xff0e0d0d)); g.fillEllipse(cx - hole, cy - hole + 2, 2 * hole, 2 * hole);                                  // the dark hole in the panel
    g.setGradientFill(juce::ColourGradient(juce::Colours::black.withAlpha(.42f), cx + 6, cy + 10, juce::Colours::transparentBlack, cx + 6 + 35, cy + 10, true)); g.fillEllipse(cx - 30, cy - 26, 73, 73);
    constexpr int ribs = 64;                                                                                                          // knurled aluminium side
    for (int i = 0; i < ribs; ++i) {
        const float t = a + (float)i * juce::MathConstants<float>::twoPi / ribs, u = t + juce::MathConstants<float>::twoPi / ribs * .6f; juce::Path p;
        p.startNewSubPath(cx + std::sin(t) * top, cy - std::cos(t) * top); p.lineTo(cx + std::sin(t) * skirt, cy - std::cos(t) * skirt); p.lineTo(cx + std::sin(u) * skirt, cy - std::cos(u) * skirt); p.lineTo(cx + std::sin(u) * top, cy - std::cos(u) * top); p.closeSubPath();
        const float light = .5f + .5f * std::cos(t + .75f); g.setColour(Colour::greyLevel(.26f + .56f * light * light)); g.fillPath(p);
    }
    juce::ColourGradient face(Colour(0xfff4f3ef), cx - 14, cy - 18, Colour(0xff8f8e89), cx + 14, cy + 19, false); face.addColour(.45, Colour(0xffc9c7c1)); g.setGradientFill(face); g.fillEllipse(cx - top, cy - top, 2 * top, 2 * top);
    for (int i = 0; i < 9; ++i) { const float q = top - 2 - (float)i * 2.1f; g.setColour((i & 1 ? juce::Colours::white : juce::Colours::black).withAlpha(.055f)); g.drawEllipse(cx - q, cy - q, 2 * q, 2 * q, 1.f); }   // turned face
    g.setColour(juce::Colours::white.withAlpha(.75f)); g.drawEllipse(cx - top + .6f, cy - top + .6f, 2 * top - 1.2f, 2 * top - 1.2f, 1.1f);
    g.setColour(Colour(0xff1b1a1a)); g.drawLine(cx + std::sin(a) * 9, cy - std::cos(a) * 9, cx + std::sin(a) * (top - 1.5f), cy - std::cos(a) * (top - 1.5f), 3.2f);
    if (s.isMouseOverOrDragging() || s.hasKeyboardFocus(true)) { g.setColour(juce::Colours::white.withAlpha(.35f)); g.drawEllipse(cx - hole, cy - hole + 2, 2 * hole, 2 * hole, 1.4f); }
}
void Knob::attach(MaestroProcessor& p, const char* id) {
    setSliderStyle(RotaryHorizontalVerticalDrag); setTextBoxStyle(NoTextBox, false, 0, 0); setRotaryParameters(-2.5f, 2.5f, true); setTitle(p.apvts.getParameter(id)->getName(64));
    att = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(p.apvts, id, *this);
    setDoubleClickReturnValue(true, p.apvts.getParameter(id)->convertFrom0to1(p.apvts.getParameter(id)->getDefaultValue()));
}

void Key::paintButton(Graphics& g, bool over, bool down) {
    auto r = getLocalBounds().toFloat().reduced(3.f); 
    g.setColour(juce::Colours::black.withAlpha(.75f)); g.fillRoundedRectangle(r.expanded(1.5f), 2.5f);
    g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillRoundedRectangle(r.translated(2.5f, down ? 1.f : 3.5f), 2.f);
    if (down) r = r.translated(0, 1.5f);
    g.setColour(Colour(0xffb9b19c)); g.fillRoundedRectangle(r, 2.f);
    const auto t = r.withTrimmedBottom(down ? 2.f : 4.5f); const auto c = over ? juce::Colours::white : kCream;
    g.setGradientFill(juce::ColourGradient(c, 0, t.getY(), c.darker(.07f), 0, t.getBottom(), false)); g.fillRoundedRectangle(t, 2.f);
    g.setColour(juce::Colours::white); g.drawLine(t.getX() + 2, t.getY() + 1, t.getRight() - 2, t.getY() + 1, 1.2f);
    if (hasKeyboardFocus(true)) { g.setColour(kLampOn); g.drawRoundedRectangle(getLocalBounds().toFloat().reduced(1), 3.f, 1.2f); }
}
void Cell::paintButton(Graphics& g, bool over, bool) {
    const auto r = getLocalBounds().toFloat();
    if (over || lit) { g.setColour(juce::Colours::white.withAlpha(lit ? .20f : .09f)); g.fillRect(r); }
    g.setColour(lit ? juce::Colours::black : kInk); g.setFont(body(11.6f, .0f)); g.drawFittedText(text, getLocalBounds().reduced(3, 2), Justification::centred, 1, .8f);
    if (hasKeyboardFocus(true)) { g.setColour(kPrint); g.drawRect(r, 1.f); }
}
void Lamp::paint(Graphics& g) {
    const auto c = getLocalBounds().toFloat().getCentre(); const auto r = Rectangle<float>(8.5f, 8.5f).withCentre(c);
    if (on) { g.setGradientFill(juce::ColourGradient(kLampOn.withAlpha(.65f), c.x, c.y, kLampOn.withAlpha(0.f), c.x + 12, c.y, true)); g.fillEllipse(getLocalBounds().toFloat()); }
    g.setColour(juce::Colours::black.withAlpha(.8f)); g.fillEllipse(r.expanded(1.2f)); g.setColour(on ? kLampOn : Colour(0xff4a1712)); g.fillEllipse(r);
    g.setColour(juce::Colours::white.withAlpha(on ? .75f : .22f)); g.fillEllipse(r.withSizeKeepingCentre(3, 3).translated(-1.4f, -1.4f));
}

void Toggle::paintButton(Graphics& g, bool over, bool) {
    const auto r = getLocalBounds().toFloat(); const float cx = r.getCentreX(), cy = r.getCentreY(); const bool on = getToggleState();
    juce::Path nut; nut.addPolygon({cx, cy}, 6, 16.f, .26f); g.setColour(juce::Colours::black.withAlpha(.45f)); g.fillPath(nut, juce::AffineTransform::translation(1.5f, 3.f));
    g.setGradientFill(juce::ColourGradient(Colour(0xffe6e4da), cx - 14, cy - 14, Colour(0xff77776f), cx + 14, cy + 14, false)); g.fillPath(nut); g.setColour(juce::Colours::black.withAlpha(.6f)); g.strokePath(nut, juce::PathStrokeType(1.f));
    g.setColour(Colour(0xff1b1b1a)); g.fillEllipse(cx - 9, cy - 9, 18, 18);
    const float tip = on ? cy - 21.f : cy + 21.f; juce::Path bat; bat.addQuadrilateral(cx - 3.5f, cy, cx + 3.5f, cy, cx + 6.5f, tip, cx - 6.5f, tip); g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillPath(bat, juce::AffineTransform::translation(3.f, 3.f));
    g.setGradientFill(juce::ColourGradient(over ? juce::Colours::white : Colour(0xffeeece2), cx - 6, 0, Colour(0xff6c6c66), cx + 7, 0, false)); g.fillPath(bat); g.fillEllipse(cx - 6.5f, tip - 6.5f, 13, 13); g.setColour(juce::Colours::white.withAlpha(.7f)); g.fillEllipse(cx - 3.5f, tip - 4, 4, 4);
    if (hasKeyboardFocus(true)) { g.setColour(kLampOn); g.drawRoundedRectangle(r.reduced(1), 4.f, 1.f); }
}

// ---- Joystick: up and down for pitch, left for vibrato; it has no travel to the right -----------------------------------------------
void Stick::paint(Graphics& g) {
    const auto r = getLocalBounds().toFloat(); const auto w = r.reduced(15); juce::Path bevel;
    auto side = [&](Point<float> a, Point<float> b, Point<float> c, Point<float> d, Colour col) { juce::Path p; p.startNewSubPath(a); p.lineTo(b); p.lineTo(c); p.lineTo(d); p.closeSubPath(); g.setColour(col); g.fillPath(p); };
    side(r.getTopLeft(), r.getTopRight(), w.getTopRight(), w.getTopLeft(), Colour(0xff17130f)); side(r.getTopLeft(), w.getTopLeft(), w.getBottomLeft(), r.getBottomLeft(), Colour(0xff221d18));
    side(r.getBottomLeft(), w.getBottomLeft(), w.getBottomRight(), r.getBottomRight(), Colour(0xff4d443a)); side(r.getTopRight(), r.getBottomRight(), w.getBottomRight(), w.getTopRight(), Colour(0xff3a332c));
    g.setGradientFill(juce::ColourGradient(Colour(0xff2b2621), 0, w.getY(), Colour(0xff3a342d), 0, w.getBottom(), false)); g.fillRect(w);
    const Point<float> pivot(w.getRight() - 30, w.getCentreY());
    g.setColour(juce::Colours::black); g.fillRoundedRectangle(Rectangle<float>(w.getX() + 22, pivot.y - 3.5f, pivot.x - w.getX() - 12, 7), 3.5f);          // slot
    const Point<float> foot(pivot.x - vib * 62, pivot.y), tip = foot + Point<float>(4 - vib * 14, -8 - bend * 34);
    g.setColour(juce::Colours::black.withAlpha(.45f)); g.drawLine({foot, tip + Point<float>(14, 16)}, 11.f);
    juce::Path rod; rod.addLineSegment({foot, tip}, 11.f); g.setGradientFill(juce::ColourGradient(Colour(0xffe9e6dd), foot.x - 6, 0, Colour(0xff6d6a63), foot.x + 8, 0, false)); g.fillPath(rod); g.fillEllipse(foot.x - 5.5f, foot.y - 5.5f, 11, 11);
    g.setGradientFill(juce::ColourGradient(juce::Colours::white, tip.x - 4, tip.y - 5, Colour(0xff86827a), tip.x + 7, tip.y + 8, true)); g.fillEllipse(tip.x - 9, tip.y - 9, 18, 18);
    g.setColour(juce::Colours::black.withAlpha(.5f)); g.drawEllipse(tip.x - 9, tip.y - 9, 18, 18, 1.f);
}
void Stick::mouseDown(const juce::MouseEvent& e) {
    if (!e.mods.isPopupMenu()) return;
    juce::PopupMenu m; m.addSectionHeader("Pitch bend range"); const juce::StringArray n{"Original (3.3 semitones)", "2 semitones", "5 semitones", "7 semitones", "12 semitones"}; const int now = (int)proc.get("bend_range");
    for (int i = 0; i < n.size(); ++i) m.addItem(i + 1, n[i], true, i == now);
    juce::Component::SafePointer<Stick> safe(this); onMenu(m, [safe](int r) { if (safe && r > 0) safe->proc.setParam("bend_range", (float)(r - 1)); });
}
void Stick::mouseDrag(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; proc.uiBend = juce::jlimit(-1.f, 1.f, -(float)e.getDistanceFromDragStartY() / 45.f); proc.uiStick = juce::jlimit(0.f, 1.f, -(float)e.getDistanceFromDragStartX() / 80.f); show(proc.uiBend, proc.uiStick); }
void Stick::mouseUp(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; proc.uiBend = 0; proc.uiStick = 0; }

// ---- Keyboard: 36 keys, F to E ----------------------------------------------------------------------------------------------------------
Rectangle<float> Keyboard::area(int key) const {
    const float ww = (float)getWidth() / 21.f; int whites = 0; for (int i = 0; i < key; ++i) whites += !black(i);
    if (!black(key)) return {(float)whites * ww, 0, ww, (float)getHeight()};
    const int pc = (kLowKey + key) % 12; const float lean = pc == 1 || pc == 6 ? -.09f : pc == 3 || pc == 10 ? .09f : 0.f;
    return {((float)whites + lean - .29f) * ww, 0, ww * .58f, (float)getHeight() * .62f};
}
int Keyboard::keyAt(Point<float> p) const { for (int pass = 0; pass < 2; ++pass) for (int k = 0; k < kKeys; ++k) if (black(k) == (pass == 0) && area(k).contains(p)) return k; return -1; }
void Keyboard::press(int k) { if (k == down) return; if (down >= 0) proc.keys.noteOff(1, kLowKey + down, 0); down = k; if (k >= 0) proc.keys.noteOn(1, kLowKey + k, .8f); refresh(); }
void Keyboard::refresh() { bool change = false; for (int k = 0; k < kKeys; ++k) { bool on = false; for (int c = 1; c <= 16; ++c) on |= proc.keys.isNoteOn(c, kLowKey + k); change |= on != lit[(size_t)k]; lit[(size_t)k] = on; } if (change) repaint(); }
void Keyboard::paint(Graphics& g) {
    g.fillAll(Colour(0xff100e0d));
    for (int k = 0; k < kKeys; ++k) if (!black(k)) {
        auto r = area(k).reduced(1.f, 0); const bool d = lit[(size_t)k]; const float lip = d ? 7.f : 15.f;
        g.setGradientFill(juce::ColourGradient(Colour(0xffd8d3c4), 0, r.getBottom() - lip, Colour(0xff9b9584), 0, r.getBottom(), false)); g.fillRoundedRectangle(r, 3.f);
        const auto t = r.withTrimmedBottom(lip); g.setGradientFill(juce::ColourGradient(Colour(d ? 0xffd9d5c8 : 0xffe9e6dc), 0, 0, Colour(d ? 0xffe9e5d8 : 0xfffbf9f2), 0, t.getBottom(), false)); g.fillRoundedRectangle(t.withTrimmedTop(-4), 3.f);
        g.setColour(juce::Colours::black.withAlpha(.20f)); g.fillRect(r.getX(), 0.f, r.getWidth(), d ? 16.f : 9.f); g.setColour(juce::Colours::white); g.fillRect(t.getX() + 1, 9.f, 1.4f, t.getHeight() - 14);
    }
    for (int k = 0; k < kKeys; ++k) if (black(k)) {
        const auto r = area(k); const bool d = lit[(size_t)k]; const float front = d ? 9.f : 20.f;
        g.setColour(juce::Colours::black.withAlpha(.32f)); g.fillRoundedRectangle(r.translated(d ? 3.f : 7.f, d ? 2.f : 6.f), 4.f);
        g.setGradientFill(juce::ColourGradient(Colour(0xff050505), r.getX(), 0, Colour(0xff2d2c2e), r.getRight(), 0, false)); g.fillRoundedRectangle(r, 4.f);
        const auto t = r.reduced(4.5f, 0).withTrimmedBottom(front); g.setGradientFill(juce::ColourGradient(Colour(0xff1a1a1c), 0, 0, Colour(d ? 0xff2a2a2d : 0xff3d3d42), 0, t.getBottom(), false)); g.fillRoundedRectangle(t.withTrimmedTop(-5), 4.f);
        g.setColour(juce::Colours::white.withAlpha(.28f)); g.drawLine(t.getX() + 3, t.getBottom() - 1.5f, t.getRight() - 3, t.getBottom() - 1.5f, 1.6f); g.setColour(juce::Colours::white.withAlpha(.10f)); g.fillRect(t.getX() + 2.5f, 0.f, 2.f, t.getHeight() - 6);
    }
    g.setGradientFill(juce::ColourGradient(juce::Colours::black.withAlpha(.55f), 0, 0, juce::Colours::transparentBlack, 0, 16, false)); g.fillRect(0, 0, getWidth(), 16);
}

// ---- The mods unit: raw aluminium with embossed label tape, as if somebody at the factory radio club had added it ---------------------------
struct ModText { Name name, knob, tip; };
static const ModText kModText[ms::kMods] = {
    {{"ФИЛЬТР ДЛЯ ВСЕХ", "FILTER FOR ALL"}, {"ОГИБАЮЩАЯ", "ENVELOPE"}, {"Все тембры идут через фильтр медных. ОГИБАЮЩАЯ: как сильно нота открывает фильтр, 5 = как у медных.", "Sends every timbre through the brass filter, so CUTOFF and RESONANCE work on all of them. ENVELOPE is how far a note opens it; 5 is what the brass gets."}},
    {{"КРИК ФИЛЬТРА", "SCREAMING FILTER"}, {"КРИК", "SCREAM"}, {"Фильтр звенит и поёт сам. Слышно на медных и струнном басе, а с ФИЛЬТРОМ ДЛЯ ВСЕХ на любом тембре.", "The filter rings, then sings by itself; CUTOFF sets the note. Heard on the brass and string bass, or on anything with FILTER FOR ALL."}},
    {{"ВОЛЬНЫЕ ТАКТЫ", "LOOSE CLOCKS"}, {"РАЗБРОС", "DRIFT"}, {"У каждого голоса свой генератор, и он плывёт.", "Gives each voice its own drifting clock instead of the shared one."}},
    {{"БИТЫЙ ЦАП", "CRUSHED CONVERTER"}, {"ГРУБЕЕ", "CRUSH"}, {"Отключает разряды преобразователя. Кларнет, флейта и пикколо его не используют и не меняются.", "Drops bits from the converter that makes the saw. The clarinet, flute and piccolo don't use it, so they stay the same."}},
    {{"СУБОКТАВА", "SUB OCTAVE"}, {"УРОВЕНЬ", "LEVEL"}, {"Ещё один делитель в каждом голосе: октавой ниже.", "One more divider in each voice, an octave below the note."}},
    {{"ПЬЯНЫЙ ХОР", "CHORUS CLOCK BEND"}, {"МЕДЛЕННЕЕ", "SLOWER"}, {"Тормозит микросхему задержки. Сам включает хор, ручка ХОР задаёт качку.", "Slows the delay chip for a gritty, seasick chorus. It switches the chorus on; the CHORUS knob sets how far it sways."}},
    {{"СЛАБОЕ ПИТАНИЕ", "DYING POWER SUPPLY"}, {"ПРОСАДКА", "SAG"}, {"Чем больше нот, тем ниже садятся напряжение и строй.", "The more notes you hold, the further the voltage and the pitch droop."}},
    {{"ПЕРЕГРУЗ ВЫХОДА", "OUTPUT OVERDRIVE"}, {"УСИЛЕНИЕ", "GAIN"}, {"Выходной усилитель упирается в питание.", "Pushes the output amplifier into clipping. VOLUME comes after it."}}};
ModBox::ModBox(MaestroProcessor& p) : proc(p) {
    for (int i = 0; i < ms::kMods; ++i) {
        const auto c = cell(i); const juce::String id = kModInfo[i].id; auto& s = switches[(size_t)i]; auto& k = knobs[(size_t)i]; auto& l = lamps[(size_t)i];
        s.setBounds(c.getX() + 14, c.getY() + 56, 40, 64); s.setTitle(kModInfo[i].name); addAndMakeVisible(s); links.add(new juce::AudioProcessorValueTreeState::ButtonAttachment(p.apvts, id + "_on", s));
        k.attach(p, (id + "_a").toRawUTF8()); k.setBounds(Rectangle<int>(74, 74).withCentre({c.getX() + 100, c.getY() + 86})); addAndMakeVisible(k); addAndMakeVisible(l); l.setBounds(Rectangle<int>(26, 26).withCentre({c.getX() + 62, c.getY() + 50}));
    }
    addAndMakeVisible(stock); stock.setBounds(1238 - 34 - 104, 6, 104, 24); stock.onClick = [this] { for (auto& m : kModInfo) if (proc.get((juce::String(m.id) + "_on").toRawUTF8()) > .5f) proc.setParam(juce::String(m.id) + "_on", 0); };
}
void ModBox::refresh() { for (size_t i = 0; i < ms::kMods; ++i) lamps[i].set(proc.modOn[i]->load() > .5f); }
void ModBox::relabel() {
    const bool en = proc.english; for (size_t i = 0; i < ms::kMods; ++i) { const auto tip = U(en ? kModText[i].tip.en : kModText[i].tip.ru); switches[i].setTooltip(tip); knobs[i].setTooltip(tip); }
    stock.setButtonText(U(en ? "ALL OFF" : "ВСЁ ВЫКЛ.")); stock.setTooltip(U(en ? "Switches every mod off: the stock circuit, untouched." : "Выключает все доработки: заводская схема без изменений.")); repaint();
}
void ModBox::paint(Graphics& g) {
    const bool en = proc.english; auto T = [en](const Name& n) { return U(en ? n.en : n.ru); }; const auto r = getLocalBounds().toFloat();
    g.setGradientFill(juce::ColourGradient(Colour(0xffc9cac5), 0, 0, Colour(0xffa3a5a0), r.getRight(), r.getBottom(), false)); g.fillRect(r);
    juce::Random rnd(1986); for (int i = 0; i < 700; ++i) { g.setColour((rnd.nextBool() ? juce::Colours::white : juce::Colours::black).withAlpha(rnd.nextFloat() * .08f)); const float x = rnd.nextFloat() * r.getWidth(); g.drawHorizontalLine(rnd.nextInt(getHeight()), x, juce::jmin(r.getRight(), x + 40 + rnd.nextFloat() * 260)); }
    g.setColour(juce::Colours::white.withAlpha(.6f)); g.fillRect(0.f, 0.f, r.getWidth(), 1.5f); g.setColour(Colour(0xff5d5f59)); g.fillRect(r.withTrimmedTop(r.getHeight() - 3));
    auto screw = [&](float x, float y, float a) { g.setColour(juce::Colours::black.withAlpha(.4f)); g.fillEllipse(x - 5.5f, y - 4.5f, 12, 12); g.setColour(Colour(0xffd8d8d2)); g.fillEllipse(x - 5.5f, y - 5.5f, 11, 11); g.setColour(Colour(0xff3a3a38)); g.drawLine(x - 4 * std::cos(a), y - 4 * std::sin(a), x + 4 * std::cos(a), y + 4 * std::sin(a), 1.6f); };
    screw(18, 18, .5f); screw((float)getWidth() - 18, 18, 1.9f);
    auto tape = [&](Rectangle<int> t, const juce::String& s, float size, Colour c) { g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillRect(t.translated(1, 2)); g.setColour(c); g.fillRect(t); g.setColour(juce::Colours::white.withAlpha(.18f)); g.fillRect(t.withHeight(2)); g.setColour(Colour(0xfff6f2e6)); g.setFont(head(size)); g.drawFittedText(s, t.reduced(5, 0), Justification::centred, 1, .75f); };
    const Name title{"БЛОК ДОРАБОТОК", "MODIFICATIONS"}, on{"ВКЛ", "ON"}, off{"ВЫКЛ", "OFF"}; tape({34, 7, 190, 22}, T(title), 14.f, Colour(0xff9c2a1c));
    for (int i = 0; i < ms::kMods; ++i) {
        const auto c = cell(i); g.setColour(juce::Colours::black.withAlpha(.4f)); g.drawRect(c, 1); g.setColour(juce::Colours::white.withAlpha(.4f)); g.drawRect(c.translated(1, 1), 1);
        tape({c.getX() + 5, c.getY() + 6, c.getWidth() - 10, 21}, T(kModText[i].name), 11.5f, i % 3 == 0 ? Colour(0xff1f3f63) : i % 3 == 1 ? Colour(0xff1c1c1b) : Colour(0xff2c4a35));
        const float sx = (float)c.getX() + 34, kx = (float)c.getX() + 100, ky = (float)c.getY() + 86; textAt(g, T(on), sx, (float)c.getY() + 48, 9.2f, kInk, 0, 40); textAt(g, T(off), sx, (float)c.getY() + 132, 9.2f, kInk, 0, 40);
        g.setColour(kInk); for (int n = 0; n <= 10; ++n) { const float t = -2.5f + (float)n * .5f; g.fillEllipse(kx + std::sin(t) * 34 - 1.1f, ky + 1 - std::cos(t) * 34 - 1.1f, 2.2f, 2.2f); }
        textAt(g, T(kModText[i].knob), kx, (float)c.getY() + 132, 9.6f, kInk, .02f, 90);
    }
}

// ---- Case and printing --------------------------------------------------------------------------------------------------------------------
void Artwork::paint(Graphics& g) {
    const bool en = proc.english; auto T = [en](const Name& n) { return U(en ? n.en : n.ru); };
    metal(g, {0, 0, (float)kW, (float)kH}, kDeck, .055f, 11);
    g.setGradientFill(juce::ColourGradient(juce::Colours::white.withAlpha(.16f), 0, 378, juce::Colours::transparentWhite, 0, 398, false)); g.fillRect(0, 378, kW, 20);
    g.setGradientFill(juce::ColourGradient(juce::Colours::black.withAlpha(.0f), 0, 744, juce::Colours::black.withAlpha(.35f), 0, (float)kH, false)); g.fillRect(0, 744, kW, kH - 744);
    // keyboard well with the pale strip above the keys
    const auto kb = kBoard.toFloat(); g.setColour(juce::Colours::black.withAlpha(.55f)); g.fillRect(kb.expanded(4, 4));
    g.setGradientFill(juce::ColourGradient(Colour(0xffc4c4c0), 0, kb.getY() - 24, Colour(0xff94938e), 0, kb.getY() - 3, false)); g.fillRect(kb.getX() - 4, kb.getY() - 24, kb.getWidth() + 8, 21.f);
    g.setColour(juce::Colours::white.withAlpha(.3f)); g.drawLine(kb.getX() - 4, kb.getY() - 24, kb.getRight() + 4, kb.getY() - 24, 1.2f);

    // joystick plate
    const auto sp = kStickPlate.toFloat(); g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillRoundedRectangle(sp.translated(3, 4), 3.f);
    g.setGradientFill(juce::ColourGradient(Colour(0xff3b352f), 0, sp.getY(), Colour(0xff2a2521), 0, sp.getBottom(), false)); g.fillRoundedRectangle(sp.withTrimmedLeft(-6), 3.f); g.setColour(juce::Colours::white.withAlpha(.12f)); g.drawLine(0, sp.getY() + 1, sp.getRight(), sp.getY() + 1, 1.2f);
    { const float x = 96, m = (float)kStickWell.getCentreY(); g.setColour(kPrint); arrow(g, {x, m}, {x, m - 38}, 1.8f, 9.f); arrow(g, {x, m}, {x, m + 38}, 1.8f, 9.f); arrow(g, {x, m}, {x - 34, m}, 1.8f, 9.f);
      const Name up{"ЧАСТ. +", "PITCH +"}, dn{"ЧАСТ. –", "PITCH –"}, vb{"ВИБР.", "VIBR."}; textAt(g, T(up), 47, m - 47, 12.5f, kPrint); textAt(g, T(dn), 47, m + 47, 12.5f, kPrint); textAt(g, T(vb), 34, m, 12.5f, kPrint, .03f, 56); }

    // raised control panel
    const auto p = kPanel.toFloat(); g.setColour(juce::Colours::black.withAlpha(.28f)); g.fillRoundedRectangle(p.expanded(3, 2).translated(4, 9), 4.f); g.setColour(Colour(0xff64625d)); g.fillRoundedRectangle(p.expanded(4).withTrimmedBottom(-5), 4.f);
    metal(g, p, kMetal, .05f, 5); g.setColour(juce::Colours::white.withAlpha(.45f)); g.drawLine(p.getX(), p.getY() + .7f, p.getRight(), p.getY() + .7f, 1.4f); g.drawLine(p.getX() + .7f, p.getY(), p.getX() + .7f, p.getBottom(), 1.4f);
    for (float x : {kArpX}) { g.setColour(juce::Colours::black.withAlpha(.5f)); g.fillRect(x, p.getY(), 1.4f, p.getHeight()); g.setColour(juce::Colours::white.withAlpha(.35f)); g.fillRect(x + 1.4f, p.getY(), 1.f, p.getHeight()); }

    // black band with the name
    const Rectangle<float> band(p.getX() + 1, p.getY() + 5, kArpX - p.getX() - 5, 70); g.setGradientFill(juce::ColourGradient(Colour(0xff050506), 0, band.getY(), Colour(0xff1b1b1f), 0, band.getBottom(), false)); g.fillRect(band);
    g.setColour(kPrint.withAlpha(.85f)); g.fillRect(band.getX(), band.getY() + 23, band.getWidth() - 208, 1.3f);
    { const Name sub{"ЭЛЕКТРОМУЗЫКАЛЬНЫЙ СИНТЕЗАТОР", "ELECTRONIC MUSIC SYNTHESIZER"}; g.setFont(body(9.6f, .03f)); g.setColour(kPrint); g.drawText(T(sub), Rectangle<float>(band.getRight() - 202, band.getY() + 13, 190, 16), Justification::centredRight, false);
      juce::GlyphArrangement ga; ga.addLineOfText(head(37.f).withExtraKerningFactor(-.01f), U(en ? "DIRIZHOR" : "ДИРИЖЁР"), 0, 0); juce::Path w; ga.createPath(w); const auto b = w.getBounds(); w.applyTransform(juce::AffineTransform::translation(-b.getRight(), -b.getBottom()).sheared(-.28f, 0)); g.fillPath(w, juce::AffineTransform::translation(band.getRight() - 20, band.getBottom() - 9)); }

    // knob scales
    for (int i = 0; i < 9; ++i) {
        const auto& k = kKnobs[i]; const float cx = X(k.fy), cy = Y(k.fx); g.setColour(kInk); g.setFont(body(9.4f, 0));
        for (int n = 0; n <= 10; ++n) { const float t = -2.5f + (float)n * .5f, sx = std::sin(t), sy = -std::cos(t); g.fillEllipse(cx + sx * 34 - 1.1f, cy + 1 + sy * 34 - 1.1f, 2.2f, 2.2f);
            const bool say = i == 0 || i == 8 ? false : (n <= 3 || n >= 7); if (say) g.drawText(juce::String(n), Rectangle<float>(18, 12).withCentre({cx + sx * 41, cy + 1 + sy * 41}), Justification::centred, false); }
        if (i == 0) { g.setFont(body(15.f)); g.drawText(U("–"), Rectangle<float>(16, 16).withCentre({cx - 33, cy + 33}), Justification::centred, false); g.drawText("+", Rectangle<float>(16, 16).withCentre({cx + 33, cy + 33}), Justification::centred, false); }
        if (i < 8) textAt(g, T(k.name), cx, cy + 44, i == 2 ? 9.6f : 10.6f, kInk, .02f, 104);
    }
    { const Name gen{"ГЕНЕРАТОРЫ", "OSCILLATORS"}, vib{"ВИБРАТО", "VIBRATO"}, fil{"ФИЛЬТР", "FILTER"}, amp{"УСИЛИТЕЛЬ", "AMPLIFIER"}, ar{"АРПЕДЖИО/ТРЕМОЛО", "ARPEGGIO/TREMOLO"}, lo{"МИН.", "MIN"}, hi{"МАКС.", "MAX"}, spd{"ЧАСТ.", "SPEED"};
      const float mid = (X(1045) + X(955)) * .5f; textAt(g, T(gen), mid, Y(422), 11.4f, kInk, .1f); textAt(g, T(vib), mid, Y(533.5f), 10.6f, kInk, .1f, 78);
      auto frame = [&](float cx, const Name& n) { const float x0 = cx - 48, x1 = cx + 48, y0 = Y(422), y1 = Y(585) + 44, gap = 37; g.setColour(kInk); auto line = [&](float a, float b, float c, float d) { g.drawLine(a, b, c, d, 2.2f); };
          line(x0, y0, x0, y1); line(x1, y0, x1, y1); line(x0, y0, cx - gap, y0); line(cx + gap, y0, x1, y0); line(x0, y1, cx - gap, y1); line(cx + gap, y1, x1, y1); textAt(g, T(n), cx, y0, 10.8f, kInk, .02f, 82); };
      frame(X(863), fil); frame(X(763), amp);
      const float ax = X(645); textAt(g, T(ar), ax, p.getY() + 13, 10.f, kInk, .0f, 136); textAt(g, T(lo), ax - 44, Y(400) + 39, 9.2f, kInk, 0, 44); textAt(g, T(hi), ax + 44, Y(400) + 39, 9.2f, kInk, 0, 44); textAt(g, T(spd), ax, Y(400) + 39, 9.2f, kInk, 0, 44);
      for (int i = 0; i < 5; ++i) { const float y = Y(kArp[i].fx) - (i < 3 ? 18.f : i == 3 ? 20.f : 21.f); if (i < 3) textAt(g, T(kArp[i].name), ax, y, 9.8f, kInk, .02f, 90);
          g.setColour(kInk); if (i == 3) { arrow(g, {ax - 26, y}, {ax - 6, y}, 1.6f, 7); g.drawLine(ax - 2, y + 5, ax + 3, y - 5, 1.4f); arrow(g, {ax + 8, y - 3}, {ax + 28, y - 3}, 1.4f, 6); arrow(g, {ax + 28, y + 3}, {ax + 8, y + 3}, 1.4f, 6); }
          if (i == 4) { note(g, ax - 14, y + 4, 5.5f); g.drawLine(ax - 5, y + 5, ax, y - 6, 1.4f); note(g, ax + 9, y + 4, 5.5f); note(g, ax + 19, y + 4, 5.5f); g.fillRect(ax + 10.5f, y - 5.8f, 11.f, 2.3f); } } }

    // glossy timbre field
    const Rectangle<float> f(kFieldX, p.getY() + 1, p.getRight() - kFieldX - 1, p.getHeight() - 2); g.setGradientFill(juce::ColourGradient(Colour(0xff1b1e27), f.getX(), f.getY(), Colour(0xff0a0b0e), f.getRight(), f.getBottom(), false)); g.fillRect(f);
    { Graphics::ScopedSaveState s(g); g.reduceClipRegion(f.toNearestInt()); juce::Path sheen; sheen.addQuadrilateral(f.getX() + 200, f.getY(), f.getX() + 330, f.getY(), f.getX() + 130, f.getBottom(), f.getX(), f.getBottom()); g.setColour(juce::Colours::white.withAlpha(.028f)); g.fillPath(sheen); }
    g.setGradientFill(juce::ColourGradient(kField.brighter(.12f), kGrid.getX(), kGrid.getY(), kField.darker(.12f), kGrid.getRight(), kGrid.getBottom(), false)); g.fillRect(kGrid);
    g.setColour(kGloss); for (int i = 1; i < 5; ++i) g.fillRect(kGrid.getX() + kGrid.getWidth() * (float)i / 5 - 1, kGrid.getY(), 2.f, kGrid.getHeight()); for (int i = 1; i < 4; ++i) g.fillRect(kGrid.getX(), kGrid.getY() + kGrid.getHeight() * (float)i / 4 - 1, kGrid.getWidth(), 2.f);
    for (int i = 0; i < 4; ++i) textAt(g, T(kGroups[i]), X(540), Y(kGroupFx[i]) - 19, 9.6f, kPrint, .02f, 92);
    static const char* const feet[5] = {"32'", "16'", "8'", "4'", "2'"}; for (int i = 0; i < 5; ++i) textAt(g, feet[i], X(kRegFy[i]), Y(620) + 21, 12.5f, kPrint, 0, 40);
}

// ---- Panel ------------------------------------------------------------------------------------------------------------------------------------
Panel::Panel(MaestroProcessor& p) : proc(p), art(p), stick(p), keyboard(p), mods(p) {
    setSize(kW, kH); addAndMakeVisible(art); art.setBounds(getLocalBounds()); addAndMakeVisible(stick); stick.setBounds(kStickWell); addAndMakeVisible(keyboard); keyboard.setBounds(kBoard);
    stick.setTooltip("Up and down bends the pitch, left adds vibrato. Pitch wheel and mod wheel move it too. Right-click for the bend range.");
    auto centre = [](juce::Component& c, float x, float y, int w, int h) { c.setBounds(Rectangle<int>(w, h).withCentre({juce::roundToInt(x), juce::roundToInt(y)})); };
    for (size_t i = 0; i < 9; ++i) { auto& k = knobs[i]; addAndMakeVisible(k); k.attach(p, kKnobs[i].id); k.setTooltip(kKnobs[i].tip); k.setPopupDisplayEnabled(true, false, this); centre(k, X(kKnobs[i].fy), Y(kKnobs[i].fx), kHole, kHole); }
    for (size_t i = 0; i < 5; ++i) {
        auto& b = arpKeys[i]; addAndMakeVisible(b); b.setTooltip(kArp[i].tip); b.setTitle(p.apvts.getParameter(kArp[i].id)->getName(64)); centre(b, X(645), Y(kArp[i].fx), 58, 26); const juce::String id = kArp[i].id; b.onClick = [this, id] { proc.setParam(id, proc.get(id.toRawUTF8()) > .5f ? 0.f : 1.f); timerCallback(); };
        const float y = Y(kArp[i].fx); addAndMakeVisible(arpLamps[i]); centre(arpLamps[i], X(645) - 50, y, 26, 26); if (i > 0) { addAndMakeVisible(arpLamps[4 + i]); centre(arpLamps[4 + i], X(645) + 50, y, 26, 26); }
        auto& r = regKeys[i]; addAndMakeVisible(r); static const char* const f[5] = {"32", "16", "8", "4", "2"}; r.setTitle(juce::String("Register ") + f[i] + " foot"); r.setTooltip(juce::String(f[i]) + "' register: " + juce::String(12 * ((int)i - 1)) + " semitones from the written note"); centre(r, X(kRegFy[i]), Y(620), 54, 26); r.onClick = [this, i] { proc.setParam("reg", (float)i); timerCallback(); };
        addAndMakeVisible(regLamps[i]); centre(regLamps[i], X(kRegFy[i]), Y(590), 26, 26);
    }
    for (size_t i = 0; i < 4; ++i) { auto& b = groupKeys[i]; addAndMakeVisible(b); b.setTitle(kGroups[i].en); centre(b, X(540), Y(kGroupFx[i]), 58, 26); b.onClick = [this, i] { proc.setParam("group", (float)i); timerCallback(); }; addAndMakeVisible(groupLamps[i]); centre(groupLamps[i], X(498), Y(kGroupFx[i]), 26, 26); }
    for (size_t i = 0; i < 20; ++i) { auto& c = cells[i]; addAndMakeVisible(c); c.setTitle(kTimbres[i / 5][i % 5].en); const float w = kGrid.getWidth() / 5, h = kGrid.getHeight() / 4; c.setBounds(Rectangle<float>(kGrid.getX() + w * (float)(i % 5) + 1, kGrid.getY() + h * (float)(i / 5) + 1, w - 2, h - 2).toNearestInt()); c.onClick = [this, i] { proc.setCurrentProgram((int)i); timerCallback(); }; }
    addAndMakeVisible(language); language.setBounds(24, 26, 92, 26); language.setTooltip("Panel printing in Russian or English"); language.onClick = [this] { proc.english = !proc.english; relabel(); };
    addChildComponent(mods); for (auto& k : mods.knobs) k.setPopupDisplayEnabled(true, false, this);
    addAndMakeVisible(modsButton); modsButton.setBounds(24, 60, 92, 26); modsButton.onClick = [this] { proc.modsOpen = !proc.modsOpen; placeMods(); }; addAndMakeVisible(modsLamp); modsLamp.setBounds(120, 60, 26, 26);
    const auto id = [](const char* s, size_t i) { return s + juce::String((int)i); };
    for (size_t i = 0; i < 9; ++i) links.add(knobs[i], {kKnobs[i].id}); for (size_t i = 0; i < 5; ++i) { links.add(arpKeys[i], {kArp[i].id}); links.add(regKeys[i], {id("reg=", i), "reg"}); } for (size_t i = 0; i < 4; ++i) links.add(groupKeys[i], {id("group=", i), "group"}); for (size_t i = 0; i < 20; ++i) links.add(cells[i], {id("@timbre", i)});
    for (size_t i = 0; i < ms::kMods; ++i) { const juce::String m = kModInfo[i].id; links.add(mods.switches[i], {m + "_on"}); links.add(mods.knobs[i], {m + "_a"}); } links.add(mods.stock, {"@stock"}); links.add(language, {"!language"}); links.add(modsButton, {"!mods"});
    const juce::StringArray both{"@bend", "@vibrato", "bend_range"}; links.add(stick, [this, both] { return std::vector<learn::Spot>{{stick.getLocalBounds(), both}}; }, true); stick.onMenu = [this, both](juce::PopupMenu m, std::function<void(int)> f) { links.show(stick.getScreenBounds(), both, m, f); };
    placeMods(); relabel(); timerCallback(); startTimerHz(30);
}
void Panel::placeMods() {                                    // the box covers the back of the keys; what is left stays a whole, shorter keyboard
    const bool open = proc.modsOpen; keyboard.press(-1); mods.setVisible(open); mods.setBounds(kBoard.getX() - 4, kBoard.getY() - 24, kBoard.getWidth() + 8, 200);
    keyboard.setBounds(open ? kBoard.withTrimmedTop(182) : kBoard); modsButton.setToggleState(open, juce::dontSendNotification);
}
void Panel::relabel() { const bool en = proc.english; for (size_t i = 0; i < 20; ++i) { const auto& n = kTimbres[i / 5][i % 5]; cells[i].text = U(en ? n.en : n.ru); cells[i].repaint(); } for (size_t i = 0; i < 4; ++i) groupKeys[i].setTooltip(kGroups[i].en); language.setButtonText(en ? U("РУССКИЙ") : "ENGLISH"); modsButton.setButtonText(en ? "MODS" : U("ДОРАБОТКИ")); modsButton.setTooltip(U(en ? "Circuit mods. The lamp is lit while any of them is on." : "Доработки схемы. Лампа горит, пока включена хоть одна.")); mods.relabel(); art.repaint(); }
void Panel::timerCallback() {
    static const char* const ids[5] = {"arp_start", "arp_keys", "arp_tremolo", "arp_back", "arp_double"};
    for (size_t i = 0; i < 5; ++i) { const bool on = proc.get(ids[i]) > .5f; if (i == 0) arpLamps[0].set(on); else { arpLamps[i].set(!on); arpLamps[4 + i].set(on); } }
    const int g = (int)proc.get("group"), r = (int)proc.get("reg"); for (int i = 0; i < 4; ++i) groupLamps[(size_t)i].set(i == g); for (int i = 0; i < 5; ++i) regLamps[(size_t)i].set(i == r);
    for (int i = 0; i < 20; ++i) { auto& c = cells[(size_t)i]; const bool l = i == g * 5 + r; if (l != c.lit) { c.lit = l; c.repaint(); } }
    stick.show(proc.shownBend, proc.shownStick); keyboard.refresh(); mods.refresh(); modsLamp.set(proc.anyMod()); if (mods.isVisible() != proc.modsOpen) placeMods();
}
}

MaestroEditor::MaestroEditor(MaestroProcessor& p) : AudioProcessorEditor(p), panel(p), proc(p) {
    setLookAndFeel(&look); addAndMakeVisible(panel); setResizable(true, true); getConstrainer()->setFixedAspectRatio((double)ui::kW / ui::kH); setResizeLimits(ui::kW / 2, ui::kH / 2, ui::kW * 2, ui::kH * 2);
    const float s = proc.editorScale; setSize(juce::roundToInt(ui::kW * s * .86f), juce::roundToInt(ui::kH * s * .86f));
}
void MaestroEditor::resized() { const float s = (float)getWidth() / ui::kW; proc.editorScale = s / .86f; panel.setTransform(juce::AffineTransform::scale(s)); }
