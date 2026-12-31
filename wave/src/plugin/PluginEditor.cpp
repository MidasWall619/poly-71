#include "PluginEditor.h"
#include "Dots.h"
#include <BinaryData.h>
using namespace wave;

namespace ui {
using juce::Colour; using juce::Graphics; using juce::Justification; using juce::Rectangle; using juce::String;
namespace {
const Colour kBlue { 0xff1f3f9e }, kPrint { 0xfff2f3f7 }, kCase { 0xff131417 }, kKey { 0xffd9dbe0 }, kLit { 0xffff5a36 }, kLcd { 0xff9fb07a }, kInk { 0xff141b10 }, kGlow { 0xff63e0ff };
juce::Font body(float h, float track = .02f) { static const auto t = juce::Typeface::createSystemTypefaceFor(BinaryData::MontserratSemiBold_ttf, BinaryData::MontserratSemiBold_ttfSize); return juce::Font(juce::FontOptions(t).withHeight(h)).withExtraKerningFactor(track); }
void textAt(Graphics& g, const String& s, float cx, float cy, float h, Colour c, float track = .04f) { g.setColour(c); g.setFont(body(h, track)); g.drawText(s, Rectangle<float>(300, h + 6).withCentre({ cx, cy }), Justification::centred, false); }

// The analog half: where each knob sits. Rows and columns of a grid, with a section name printed above.
struct Place { int param; bool shared; const char* label; float x, y; };
constexpr float kX0 = 66, kDX = 86, kY0 = 88, kDY = 122;
const Place kPlaces[24] = {
    { LfoDelay, false, "DELAY", 0, 0 }, { LfoShape, false, "WAVESHAPE", 1, 0 }, { LfoRate, false, "RATE", 2, 0 }, { ModDepth, false, "MOD", 3, 0 }, { A3, false, "ATTACK", 4.25f, 0 }, { D3, false, "DECAY", 5.25f, 0 }, { Att3, false, "ATT", 6.25f, 0 },
    { A1, false, "ATTACK", 0, 1 }, { D1, false, "DECAY", 1, 1 }, { S1, false, "SUSTAIN", 2, 1 }, { R1, false, "RELEASE", 3, 1 }, { Cutoff, false, "VCF CUTOFF", 4.25f, 1 }, { Emphasis, false, "VCF EMPHASIS", 5.25f, 1 }, { Env1Vcf, false, "ENV 1 VCF", 6.25f, 1 },
    { A2, false, "ATTACK", 0, 2 }, { D2, false, "DECAY", 1, 2 }, { S2, false, "SUSTAIN", 2, 2 }, { R2, false, "RELEASE", 3, 2 }, { WavesOsc, false, "WAVES-OSC", 4.25f, 2 }, { WavesSub, false, "WAVES-SUB", 5.25f, 2 }, { Env1Waves, false, "ENV 1 WAVES", 6.25f, 2 }, { Env2Loud, false, "ENV 2 LOUDN", 7.5f, 2 },
    { Basis, true, "BASIS", 7.5f, 0 }, { Volume, true, "VOLUME", 7.5f, 1 } };
const Rectangle<float> kLcdBox { 772, 44, 684, 158 }, kScreenBox { 1176, 216, 280, 212 };
const char* const kKeyb[9] = { "8 VOICES", "4 VOICES X 2", "2 VOICES X 4", "1 VOICE X 8", "SPLIT 4 / 4", "SPLIT 4 / MONO", "SPLIT 6 / MONO", "SPLIT MONO / 6", "SPLIT MONO/MONO" };
String two(int v) { return String(v).paddedLeft('0', 2); }
String keyName(int n) { return juce::MidiMessage::getMidiNoteName(n, true, true, 3); }
}
Look::Look() {
    setColour(juce::PopupMenu::backgroundColourId, Colour(0xff1a1b20)); setColour(juce::PopupMenu::textColourId, kPrint); setColour(juce::PopupMenu::highlightedBackgroundColourId, kBlue); setColour(juce::PopupMenu::headerTextColourId, kGlow);
    setColour(juce::TooltipWindow::backgroundColourId, kKey); setColour(juce::TooltipWindow::textColourId, kCase); setColour(juce::TooltipWindow::outlineColourId, kCase);
}
juce::Typeface::Ptr Look::getTypefaceForFont(const juce::Font& f) { return f.getTypefaceName() == juce::Font::getDefaultSansSerifFontName() ? body(12).getTypefacePtr() : LookAndFeel_V4::getTypefaceForFont(f); }
juce::Font Look::getPopupMenuFont() { return body(15); }

// ---- knob ----
Knob::Knob() { setSliderStyle(RotaryHorizontalVerticalDrag); setTextBoxStyle(NoTextBox, false, 0, 0); setMouseDragSensitivity(220); setRotaryParameters(-2.4f, 2.4f, true); }
void Knob::bind(BrandungProcessor& p, const String& i) { id = i; att.reset(); att = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(p.apvts, id, *this); setTitle(p.apvts.getParameter(id)->getName(64)); setDoubleClickReturnValue(false, 0); repaint(); }
void Knob::mouseEnter(const juce::MouseEvent& e) { Slider::mouseEnter(e); if (onTouch) onTouch(id); repaint(); }
void Knob::mouseExit(const juce::MouseEvent& e) { Slider::mouseExit(e); if (onTouch) onTouch({}); repaint(); }
void Knob::mouseDoubleClick(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; if (onReset) onReset(); }
void Knob::paint(Graphics& g) {
    const auto c = getLocalBounds().toFloat().getCentre(); const float r = 21, a = -2.4f + 4.8f * (float) valueToProportionOfLength(getValue());
    for (int i = 0; i <= 10; ++i) { const float t = -2.4f + .48f * (float) i; g.setColour(kPrint.withAlpha(i % 5 ? .55f : .95f)); g.drawLine({ c.getPointOnCircumference(r + 4, t), c.getPointOnCircumference(r + (i % 5 ? 7.f : 9.f), t) }, 1.3f); }
    g.setColour(juce::Colours::black.withAlpha(.4f)); g.fillEllipse(Rectangle<float>(2 * r, 2 * r).withCentre(c.translated(2, 4)));
    juce::Path skirt; for (int i = 0; i < 48; ++i) { const auto p = c.getPointOnCircumference(r - (i % 2 ? 1.4f : 0.f), (float) i * juce::MathConstants<float>::twoPi / 48); i ? skirt.lineTo(p) : skirt.startNewSubPath(p); } skirt.closeSubPath();
    g.setGradientFill(juce::ColourGradient(Colour(0xff3c3e44), c.x - r, c.y - r, Colour(0xff0e0f11), c.x + r, c.y + r, false)); g.fillPath(skirt);
    const auto cap = Rectangle<float>(2 * r - 12, 2 * r - 12).withCentre(c); const bool hot = isMouseOverOrDragging(); g.setGradientFill(juce::ColourGradient(Colour(hot ? 0xff64676f : 0xff505258), cap.getX(), cap.getY(), Colour(0xff25262a), cap.getRight(), cap.getBottom(), false)); g.fillEllipse(cap);
    g.setColour(juce::Colours::white); g.drawLine({ c.getPointOnCircumference(6, a), c.getPointOnCircumference(r - 1, a) }, 3.f); if (hasKeyboardFocus(true)) { g.setColour(kGlow); g.drawEllipse(cap.expanded(8), 1.2f); }
}
void Push::paintButton(Graphics& g, bool over, bool down) {
    auto r = getLocalBounds().toFloat().reduced(1); g.setColour(juce::Colours::black.withAlpha(.65f)); g.fillRoundedRectangle(r, 4); auto k = r.reduced(1.5f); if (down) k = k.translated(0, 1.5f); const auto c = over ? juce::Colours::white : kKey;
    g.setGradientFill(juce::ColourGradient(c, 0, k.getY(), c.darker(.2f), 0, k.getBottom(), false)); g.fillRoundedRectangle(k.withTrimmedBottom(down ? 1.f : 3.f), 3); auto t = k.withTrimmedBottom(3);
    if (hasLamp) { const auto l = t.removeFromTop(13).withSizeKeepingCentre(22, 5).translated(0, 1); if (lamp) { g.setColour(kLit.withAlpha(.35f)); g.fillRoundedRectangle(l.expanded(3), 4); } g.setColour(lamp ? kLit : Colour(0xff6d5a55)); g.fillRoundedRectangle(l, 2); }
    g.setColour(kCase); g.setFont(body(caption.length() < 3 ? 17.f : 11.f, .02f)); g.drawFittedText(caption, t.reduced(3, 0).toNearestInt(), Justification::centred, 2, .8f); if (hasKeyboardFocus(true)) { g.setColour(kLit); g.drawRoundedRectangle(r, 4, 1.5f); }
}

// ---- display ----
Rectangle<float> Display::area(int row, int col, int width) const { const auto s = getLocalBounds().toFloat().reduced(16, 12); const float cw = s.getWidth() / 40, lh = s.getHeight() / 4; return { s.getX() + (float) col * cw, s.getY() + (float) row * lh, (float) width * cw, lh }; }
void Display::paint(Graphics& g) {
    const auto r = getLocalBounds().toFloat(); g.setColour(juce::Colours::black); g.fillRoundedRectangle(r, 5); const auto s = r.reduced(7); g.setGradientFill(juce::ColourGradient(kLcd.brighter(.2f), 0, s.getY(), kLcd.darker(.1f), 0, s.getBottom(), false)); g.fillRoundedRectangle(s, 2);
    if (juce::isPositiveAndBelow(chosen, (int) cells.size())) { const auto& c = cells[(size_t) chosen]; g.setColour(kInk.withAlpha(.9f)); g.fillRect(area(c.row, c.col, c.width).reduced(0, 1.5f).withTrimmedRight(4)); }
    for (int row = 0; row < 4; ++row) { const auto t = line[(size_t) row].toUpperCase(); for (int c = 0; c < 40; ++c) {
        const auto a = area(row, c, 1); bool inv = false; if (juce::isPositiveAndBelow(chosen, (int) cells.size())) { const auto& k = cells[(size_t) chosen]; inv = k.row == row && c >= k.col && c < k.col + k.width; }
        const int ch = c < t.length() ? (int) t[c] - 32 : 0; const auto* d = kDots[ch >= 0 && ch < 64 ? ch : 0]; const float dx = a.getWidth() / 6.3f, dy = a.getHeight() / 9.2f; const auto ink = inv ? kLcd.brighter(.35f) : kInk;
        for (int i = 0; i < 5; ++i) for (int j = 0; j < 7; ++j) { const bool on = d[i] >> j & 1; if (!on && inv) continue; g.setColour(ink.withAlpha(on ? .94f : .04f)); g.fillRect(a.getX() + 1 + (float) i * dx, a.getY() + dy * 1.1f + (float) j * dy, dx * .9f, dy * .9f); } } }
}
int Display::find(juce::Point<float> p) const { for (int i = 0; i < (int) cells.size(); ++i) { const auto& c = cells[(size_t) i]; if (area(c.row, c.col, c.width).contains(p)) return i; } return -1; }
void Display::mouseDown(const juce::MouseEvent& e) { start = 0; const int c = find(e.position); if (c >= 0) onPick(c); else if (area(0, 0, 40).contains(e.position) && !e.mods.isPopupMenu()) onTitle(); if (c >= 0 && e.mods.isPopupMenu()) onList(c); }
void Display::mouseDrag(const juce::MouseEvent& e) { if (chosen < 0 || e.mods.isPopupMenu() || find(e.mouseDownPosition) != chosen) return; const int n = -e.getDistanceFromDragStartY() / 9; if (n != start) { onStep(chosen, n - start); start = n; } }
void Display::mouseUp(const juce::MouseEvent&) {}
void Display::mouseDoubleClick(const juce::MouseEvent& e) { const int c = find(e.position); if (c >= 0 && !e.mods.isPopupMenu()) onList(c); }
void Display::mouseWheelMove(const juce::MouseEvent& e, const juce::MouseWheelDetails& d) { const int c = find(e.position); if (c < 0) return; wheel += (d.isReversed ? -d.deltaY : d.deltaY) * 6; const int n = (int) wheel; if (n) { wheel -= (float) n; onPick(c); onStep(c, n); } }

void Screen::paint(Graphics& g) {
    const auto r = getLocalBounds().toFloat(); g.setColour(juce::Colours::black); g.fillRoundedRectangle(r, 8); g.setGradientFill(juce::ColourGradient(Colour(0xff08222e), r.getCentreX(), r.getCentreY(), Colour(0xff020a0f), r.getX(), r.getY(), true)); g.fillRoundedRectangle(r.reduced(5), 6); if (!set_) return;
    const auto& t = set_->table[(size_t) table]; const auto b = r.reduced(16, 14).withTrimmedTop(18);
    for (int p = 63; p >= 0; --p) {                          // far waves first, each hiding what is behind it
        const bool lit = p == at[0] || p == at[1]; if (p % 3 && !lit) continue; const float d = (float) p / 63, x0 = b.getX() + d * 52, y0 = b.getBottom() - 22 - d * (b.getHeight() - 46), w = b.getWidth() - 52; juce::Path q; for (int i = 0; i < 128; ++i) { const juce::Point<float> v { x0 + w * (float) i / 127, y0 - (float) t[(size_t) p][(size_t) i] * .16f }; i ? q.lineTo(v) : q.startNewSubPath(v); }
        g.setColour(lit ? (p == at[0] ? juce::Colours::white : kLit) : kGlow.withAlpha(.72f - .5f * d)); g.strokePath(q, juce::PathStrokeType(lit ? 2.2f : 1.f));
    }
    g.setColour(kGlow); g.setFont(body(11, .08f)); g.drawText("TABLE " + two(table) + "  " + String(set_->name[(size_t) table]), r.reduced(16, 10).removeFromTop(16), Justification::centredLeft); if (at[0] >= 0) g.drawText("WAVE " + two(at[0]), r.reduced(16, 10).removeFromTop(16), Justification::centredRight);
}
void Artwork::paint(Graphics& g) {
    g.setColour(kCase); g.fillRect(0, 0, kW, 482); const auto face = Rectangle<float>(10, 10, (float) kW - 20, 462); g.setGradientFill(juce::ColourGradient(kBlue.brighter(.1f), 0, 10, kBlue.darker(.22f), 0, 472, false)); g.fillRoundedRectangle(face, 5); g.setColour(juce::Colours::white.withAlpha(.25f)); g.drawRoundedRectangle(face.reduced(.7f), 5, 1);
    const auto group = [&](const char* name, float c0, float c1, float row) { const float x0 = kX0 + c0 * kDX - 38, x1 = kX0 + c1 * kDX + 38, y = kY0 + row * kDY - 45; g.setColour(kPrint.withAlpha(.9f)); const float w = body(11.5f, .12f).getHeight() * (float) juce::String(name).length() * .74f + 14; const float m = (x0 + x1) / 2; g.fillRect(x0, y, juce::jmax(0.f, m - w / 2 - x0), 1.4f); g.fillRect(m + w / 2, y, juce::jmax(0.f, x1 - m - w / 2), 1.4f); textAt(g, name, m, y, 11.5f, kPrint, .12f); };
    group("LFO", 0, 3, 0); group("ENV 3", 4.25f, 6.25f, 0); group("ADSR 1   FILTER / WAVES", 0, 3, 1); group("FILTER", 4.25f, 6.25f, 1); group("ADSR 2   LOUDNESS", 0, 3, 2); group("WAVES", 4.25f, 6.25f, 2); group("OUTPUT", 7.5f, 7.5f, 0);
    for (auto& p : kPlaces) textAt(g, p.label, kX0 + p.x * kDX, kY0 + p.y * kDY + 42, 10, kPrint, .01f);
    g.setColour(kPrint); g.setFont(body(38, .1f)); g.drawText("brandung", 34, 420, 320, 44, Justification::centredLeft); g.setFont(body(11, .14f)); g.drawText("8 VOICE WAVETABLE SYNTHESIZER", 290, 438, 340, 14, Justification::centredLeft);
    g.setColour(kPrint.withAlpha(.5f)); g.fillRect(756.f, 30.f, 1.2f, 424.f); textAt(g, "ANALOG CONTROL", 392, 25, 9.5f, kPrint.withAlpha(.75f), .2f); textAt(g, "DIGITAL CONTROL", 1114, 25, 9.5f, kPrint.withAlpha(.75f), .2f);
}

// ---- panel ----
Panel::Panel(BrandungProcessor& p) : proc(p), keyboard(p.keys, juce::MidiKeyboardComponent::horizontalKeyboard) {
    addAndMakeVisible(art); art.setBounds(0, 0, kW, kH);
    for (size_t i = 0; i < 24; ++i) { auto& k = knobs[i]; addAndMakeVisible(k); k.setBounds(Rectangle<float>(66, 66).withCentre({ kX0 + kPlaces[i].x * kDX, kY0 + kPlaces[i].y * kDY }).toNearestInt()); k.onTouch = [this](const String& s) { touched = s; if (s.isNotEmpty()) hold = 0; };
        k.onReset = [this, i] { auto& q = kPlaces[i]; const auto& prog = proc.at(proc.chosen()); proc.set(knobs[i].id, q.shared ? sharedDefs()[(size_t) q.param].start : prog.g[(size_t) group][(size_t) q.param]); }; }
    addAndMakeVisible(display); display.setBounds(kLcdBox.toNearestInt()); display.onPick = [this](int c) { choose(c); }; display.onStep = [this](int c, int n) { step(c, n); }; display.onList = [this](int c) { list(c); }; display.onTitle = [this] { programs(); }; display.setMouseCursor(juce::MouseCursor::PointingHandCursor);
    addAndMakeVisible(screen); screen.setBounds(kScreenBox.toNearestInt()); screen.setTooltip("The chosen wavetable, front to back. White: the main oscillator's wave now. Orange: the sub oscillator's.");
    auto button = [this](Push& b, const char* c, Rectangle<int> r, const char* tip, std::function<void()> f, bool lamp = false) { addAndMakeVisible(b); b.caption = c; b.setTitle(c); b.setBounds(r); b.setTooltip(tip); b.hasLamp = lamp; b.onClick = std::move(f); };
    static const char *names[3] = { "PROGRAM", "DIGITAL", "TUNING" }, *what[3] = { "Program, wavetable and keyboard mode", "Where keys, wheels, touch and velocity go", "Detune, semitones and pitch modulation" };
    for (int i = 0; i < 3; ++i) button(pages[(size_t) i], names[i], { 772, 218 + i * 52, 92, 46 }, what[i], [this, i] { setPage(i); }, true);
    for (int i = 0; i < 2; ++i) button(groups[(size_t) i], i ? "GROUP B" : "GROUP A", { 870, 218 + i * 52, 92, 46 }, "The knobs and the display edit this group. In keyboard mode 0 it is also the one that plays.", [this, i] { setGroup(i); }, true);
    button(copy, "COPY TO OTHER GROUP", { 870, 322, 92, 46 }, "Copy this group's settings to the other group", [this] { proc.copyGroup(group); message(group ? "GROUP B COPIED TO A" : "GROUP A COPIED TO B"); });
    for (int i = 0; i < 12; ++i) { static const char* c[12] = { "1", "2", "3", "4", "5", "6", "7", "8", "9", "-", "0", "+" }; button(pad[(size_t) i], c[i], { 976 + i % 3 * 63, 218 + i / 3 * 52, 58, 46 }, i == 9 ? "One less" : i == 11 ? "One more" : "Type a value for the marked setting", [this, i] { if (i == 9) step(display.chosen, -1); else if (i == 11) step(display.chosen, 1); else digit(i == 10 ? 0 : i + 1); }); }
    button(back, "< PROG", { 772, 374, 92, 46 }, "Previous program", [this] { proc.choose((proc.chosen() + proc.total() - 1) % proc.total()); }); button(next, "PROG >", { 870, 374, 92, 46 }, "Next program", [this] { proc.choose((proc.chosen() + 1) % proc.total()); });
    button(load, "LOAD PPG PROGRAMS OR WAVES", { 1176, 434, 280, 28 }, "PPG Wave 2.2 and 2.3 programs, your own wavetable, or the wave chips of your own instrument", [this] { waves(); });
    addAndMakeVisible(keyboard); keyboard.setAvailableRange(24, 108); keyboard.setKeyWidth((float) kW / 50); keyboard.setBounds(0, 484, kW, 116); keyboard.setScrollButtonsVisible(false); keyboard.setColour(juce::MidiKeyboardComponent::keyDownOverlayColourId, kBlue.withAlpha(.55f));
    for (auto& k : knobs) links.add(k, [&k] { return std::vector<learn::Spot> { { k.getLocalBounds(), { k.id } } }; });
    links.resetFor = [this](const String& id) -> std::function<void()> { for (auto& k : knobs) if (k.id == id) return k.onReset; return {}; };
    links.add(display, [this] { std::vector<learn::Spot> v; for (auto& c : display.cells) v.push_back({ display.area(c.row, c.col, c.width).toNearestInt(), { c.id } }); return v; }, true);
    for (size_t i = 0; i < 3; ++i) links.add(pages[i], { "!page" + String((int) i) }); for (size_t i = 0; i < 2; ++i) links.add(groups[i], { "!group" + String((int) i) }); for (size_t i = 0; i < 12; ++i) links.add(pad[i], { "!key" + String((int) i) });
    links.add(copy, { "!copy" }); links.add(back, { "@back", "@sound" }); links.add(next, { "@next", "@sound" }); links.add(load, { "!load" });
    setGroup(proc.get("keyb") == 0 ? proc.get("sound") : 0); setPage(Programs); timerCallback(); startTimerHz(30);
}
void Panel::setGroup(int g) { group = g; if (proc.get("keyb") == 0 && proc.get("sound") != g) proc.set("sound", g); for (size_t i = 0; i < 24; ++i) knobs[i].bind(proc, kPlaces[i].shared ? proc.sharedId(kPlaces[i].param) : proc.groupId(group, kPlaces[i].param)); const int c = display.chosen; setPage(page); display.chosen = c; }
void Panel::setPage(int n) {
    page = n; std::vector<Cell> c; const auto sh = [](int i) { return BrandungProcessor::sharedId(i); }; const auto gr = [this](int i) { return BrandungProcessor::groupId(group, i); };
    if (page == Programs) c = { { sh(TableNo), 1, 0, 23 }, { sh(Split), 1, 24, 16 }, { sh(Keyb), 2, 0, 23 }, { sh(Speed), 2, 24, 16 } };
    else if (page == Digital) for (int i = 0; i < 16; ++i) c.push_back({ gr(UW + i), 1 + i / 8, i % 8 * 5, 5 });
    else { for (int i = 0; i < 5; ++i) c.push_back({ gr(Detu + i), 1, i * 5, 5 }); c.push_back({ sh(Tune), 1, 26, 10 }); for (int i = 0; i < 8; ++i) c.push_back({ sh(Sem1 + i), 2, i * 5, 5 }); }
    display.cells = c; display.chosen = 0; typing = 0; for (int i = 0; i < 3; ++i) pages[(size_t) i].set(i == page); for (int i = 0; i < 2; ++i) groups[(size_t) i].set(i == group); display.repaint();
}
void Panel::choose(int c) { display.chosen = c; typing = 0; hold = 0; display.repaint(); }
void Panel::put(int c, int v) { const auto r = param(c).getNormalisableRange(); proc.set(display.cells[(size_t) c].id, juce::jlimit((int) r.start, (int) r.end, v)); hold = 0; }
void Panel::step(int c, int by) { if (c >= 0) put(c, proc.get(display.cells[(size_t) c].id) + by); }
void Panel::digit(int d) { const int c = display.chosen; if (c < 0) return; const int top = (int) param(c).getNormalisableRange().end, places = top > 99 ? 3 : top > 9 ? 2 : 1; typed = typing > 0 ? typed * 10 + d : d; if (typed >= (places == 3 ? 1000 : places == 2 ? 100 : 10)) typed = d; typing = 60; if (places < 3 || typed > 99) put(c, typed); }
void Panel::list(int c) {
    auto& q = param(c); const auto r = q.getNormalisableRange(); const auto id = display.cells[(size_t) c].id; const auto box = display.localAreaToGlobal(display.area(display.cells[(size_t) c].row, display.cells[(size_t) c].col, 5).toNearestInt()); if (r.end - r.start > 40) { links.show(box, { id }); return; } juce::PopupMenu m; m.addSectionHeader(q.getName(40)); const auto t = proc.tables();
    for (int i = (int) r.start; i <= (int) r.end; ++i) m.addItem(i + 1, id == "table" ? two(i) + "  " + String(t->name[(size_t) i]) : id == "keyb" ? String(i) + "  " + kKeyb[i] : String(i), true, i == proc.get(id)); links.show(box, { id }, m, [this, id](int v) { if (v > 0) proc.set(id, v - 1); });
}
void Panel::programs() { juce::PopupMenu m; const int now = proc.chosen(); auto all = banks(); if (proc.total() > proc.getNumPrograms()) all.push_back({ "Your PPG file", proc.getNumPrograms(), proc.total() - proc.getNumPrograms() }); for (auto& b : all) { juce::PopupMenu s; for (int i = b.first; i < b.first + b.count; ++i) (b.count > 1 ? s : m).addItem(i + 1, two(i) + "  " + String(proc.at(i).name), true, i == now); if (b.count > 1) { m.addSubMenu(String(b.name) + "  (" + String(b.count) + ")", s, true, nullptr, now >= b.first && now < b.first + b.count); } } m.showMenuAsync(juce::PopupMenu::Options().withTargetComponent(display).withMaximumNumColumns(2), [this](int r) { if (r > 0) proc.choose(r - 1); }); }
void Panel::waves() {
    juce::PopupMenu m; m.addItem(3, "PPG Wave 2.2 or 2.3 programs: SysEx (.syx), memory image (.bin) or cassette recording (.wav)"); m.addSeparator(); m.addItem(1, "A recording or wavetable file, into table 31"); m.addItem(2, "Wave chips of your own PPG Wave (.bin), into tables 0 to 27 and 30");
    m.showMenuAsync(juce::PopupMenu::Options().withTargetComponent(load), [this](int r) { if (r < 1) return; chooser = std::make_unique<juce::FileChooser>(r == 1 ? "Choose a recording" : r == 2 ? "Choose a chip image" : "Choose PPG Wave programs", juce::File(), r == 1 ? "*.wav;*.aif;*.aiff;*.flac" : r == 2 ? "*.bin;*.rom" : "*.syx;*.bin;*.wav;*.aif;*.aiff;*.flac"); chooser->launchAsync(juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [this, r](const juce::FileChooser& f) { if (f.getResult() == juce::File()) return; const auto e = r == 1 ? proc.loadRecording(f.getResult()) : r == 2 ? proc.loadChips(f.getResult()) : proc.loadPrograms(f.getResult()); message(e.isNotEmpty() ? e : r == 3 ? String(proc.total() - proc.getNumPrograms()) + " PPG PROGRAMS, NOW IN THE LIST" : String("WAVES LOADED")); }); });
}
String Panel::cellText(const Cell& c) const {
    const int v = proc.get(c.id); if (c.id == "table") return "WAVETB " + two(v) + " " + String(proc.tables()->name[(size_t) v]); if (c.id == "keyb") return "KEYB " + String(v) + " " + kKeyb[v]; if (c.id == "split") return "SPLIT " + keyName(v); if (c.id == "speed") return String("CPU ") + (v == 0 ? "ORIGINAL" : v == 1 ? "4 X" : "32 X"); if (c.id == "tune") return "TTUNE " + String(v);
    if (c.id.startsWith("sem")) return c.id.getLastCharacters(1) + ":" + two(v); return c.id.substring(2, 4).toUpperCase() + String(v);
}
String Panel::explain(const String& id) const {
    const int v = proc.get(id); const auto k = id.substring(2); const auto pick = [v](std::initializer_list<const char*> l) { return String(*(l.begin() + juce::jlimit(0, (int) l.size() - 1, v))); }; const auto onOff = [v](const char* s) { return String(s) + (v ? ": ON" : ": OFF"); };
    if (id == "table") return "WAVETABLE. RIGHT-CLICK FOR THE LIST"; if (id == "keyb") return pick({ "ONE VOICE A NOTE, GROUP A OR B", "TWO VOICES A NOTE, ONE FROM EACH GROUP", "FOUR VOICES A NOTE", "ALL EIGHT VOICES ON ONE NOTE", "RIGHT: 4 VOICES A. LEFT: 4 VOICES B", "RIGHT: MONO A. LEFT: 4 VOICES B", "RIGHT: MONO A. LEFT: 6 VOICES B", "RIGHT: 6 VOICES A. LEFT: MONO B", "RIGHT: MONO A. LEFT: MONO B" });
    if (id == "split") return "LOWEST KEY OF THE RIGHT HALF"; if (id == "speed") return pick({ "38 MS STEPS IN ENVELOPES AND LFO", "FOUR TIMES FASTER THAN THE ORIGINAL", "SMOOTH ENVELOPES AND LFO" }); if (id == "tune") return "A3 IN HERTZ"; if (id.startsWith("sem")) return "VOICE " + id.getLastCharacters(1) + ": " + (v - 24 > 0 ? "+" : "") + String(v - 24) + " SEMITONES FROM 8 FOOT"; if (id == "volume") return "MASTER VOLUME " + String(v); if (id == "basis") return "STEREO BASIS " + String(v);
    if (k == "uw") return v ? "PLAYS THE UPPER WAVES" : "PLAYS THE CHOSEN WAVETABLE"; if (k == "sw") return pick({ "SUB WAVE FOLLOWS OSC PLUS WAVES-SUB", "SUB WAVE SET BY WAVES-SUB ALONE", "SUB WAVE MOVED BY ENV 3", "SUB OSCILLATOR OFF" }); if (k == "kw") return v ? "WAVE FALLS AS YOU PLAY HIGHER, " + String(v * 25) + "%" : String("KEYBOARD DOES NOT CHANGE THE WAVE"); if (k == "kf") return v ? "FILTER FOLLOWS KEYBOARD, " + String(v < 4 ? v * 100 / 3 : 25 + v * 25) + "%" : String("FILTER DOES NOT FOLLOW KEYBOARD"); if (k == "kl") return v == 4 ? "ALL KEYS EQUALLY LOUD" : v < 4 ? "HIGH KEYS LOUDER" : "LOW KEYS LOUDER";
    if (k == "mw") return onOff("LFO MOVES THE WAVE"); if (k == "mf") return onOff("LFO MOVES THE FILTER"); if (k == "ml") return onOff("LFO MOVES THE LOUDNESS"); if (k == "bd") return "BENDER: " + pick({ "OFF", "PITCH", "FILTER", "WAVES", "SUB PITCH", "PITCH AND FILTER", "PITCH AND WAVES", "FILTER AND WAVES" }); if (k == "bi") return "BENDER RANGE " + pick({ "2", "4", "7", "12" }) + " SEMITONES"; if (k == "tw") return onOff("TOUCH MOVES THE WAVE"); if (k == "tf") return onOff("TOUCH OPENS THE FILTER"); if (k == "tl") return onOff("TOUCH MAKES IT LOUDER"); if (k == "tm") return onOff("TOUCH BRINGS IN THE MODULATION"); if (k == "vf") return onOff("VELOCITY TO FILTER ENVELOPE"); if (k == "vl") return onOff("VELOCITY TO LOUDNESS");
    if (k == "detu") return "SUB DETUNE " + pick({ "OFF", "3 CENTS", "6 CENTS", "12 CENTS", "24 CENTS", "UP A FIFTH", "UP AN OCTAVE", "UP TWO OCTAVES" }); if (k == "mo") return onOff("LFO TO OSC PITCH"); if (k == "ms") return onOff("LFO TO SUB PITCH"); if (k == "eo") return onOff("ENV 3 TO OSC PITCH"); if (k == "es") return onOff("ENV 3 TO SUB PITCH");
    if (k == "att3") return "ENV 3 ATTENUATION " + two(v) + "   PITCH " + (v < 32 ? "DOWN" : v > 32 ? "UP" : "OFF"); auto* p = proc.apvts.getParameter(id); return p ? p->getName(60).substring(2) + " " + two(v) : String();
}
void Panel::timerCallback() {
    if (typing > 0) --typing; if (hold > 0 && --hold == 0) note = {}; std::array<String, 4> l; const auto pad40 = [](String s, int n) { return s.substring(0, n).paddedRight(' ', n); };
    l[0] = pad40("PROG " + two(proc.chosen()) + " " + String(proc.at(proc.chosen()).name) + (proc.edited() ? " *" : ""), 32) + "GROUP " + (group ? "B " : "A ");
    for (auto& c : display.cells) { auto& s = l[(size_t) c.row]; s = s.paddedRight(' ', c.col).substring(0, c.col) + pad40(cellText(c), c.width); }
    l[3] = hold > 0 ? note : touched.isNotEmpty() ? explain(touched) : display.chosen >= 0 ? explain(display.cells[(size_t) display.chosen].id) : String(); display.show(l, display.chosen); screen.set(proc.tables(), proc.get("table"), proc.voicesOn > 0 ? proc.places[0].load() : -1, proc.voicesOn > 0 ? proc.places[1].load() : -1);
    if (proc.get("keyb") == 0 && proc.get("sound") != group) setGroup(proc.get("sound"));
}
}
BrandungEditor::BrandungEditor(BrandungProcessor& p) : AudioProcessorEditor(p), panel(p), proc(p) {
    setLookAndFeel(&look); addAndMakeVisible(panel); panel.setBounds(0, 0, ui::kW, ui::kH); const float s = proc.editorScale * .86f; setResizable(true, true); getConstrainer()->setFixedAspectRatio((double) ui::kW / ui::kH); setResizeLimits(ui::kW / 2, ui::kH / 2, ui::kW * 2, ui::kH * 2); setSize(juce::roundToInt(ui::kW * s), juce::roundToInt(ui::kH * s));
}
void BrandungEditor::resized() { const float s = (float) getWidth() / ui::kW; proc.editorScale = s / .86f; panel.setTransform(juce::AffineTransform::scale(s)); }
