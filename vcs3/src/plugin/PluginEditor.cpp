#include "PluginEditor.h"
#include <BinaryData.h>
using namespace vcs;

namespace ui {
using juce::Colour; using juce::Graphics; using juce::Justification; using juce::Rectangle; using juce::String; using juce::Path; using juce::ColourGradient; using juce::AffineTransform;
namespace {
const Colour kPlate { 0xff39434d }, kPrint { 0xffeef0ee }, kWood { 0xff8b5a34 }, kBlack { 0xff101214 }, kRed { 0xffc93a2e }, kBlue { 0xff2f62b5 }, kGreen { 0xff3c9a58 }, kYellow { 0xffe3b233 }, kWhite { 0xffe9e7df }, kGrey { 0xff9aa0a6 };
const Rectangle<float> kUpright { 16, 62, 828, 608 }, kDesk { 856, 62, 728, 608 }, kSocketPlate { 16, 684, 456, 232 }, kKeys { 484, 684, 1100, 232 }, kReadout { 520, 10, 546, 34 };
juce::Font body(float h, float track = .02f) { static const auto t = juce::Typeface::createSystemTypefaceFor(BinaryData::MontserratSemiBold_ttf, BinaryData::MontserratSemiBold_ttfSize); return juce::Font(juce::FontOptions(t).withHeight(h)).withExtraKerningFactor(track); }
void textAt(Graphics& g, const String& s, float cx, float cy, float h, Colour c, float track = .03f, Justification j = Justification::centred) { g.setColour(c); g.setFont(body(h, track)); Rectangle<float> r(400, h + 6); g.drawText(s, j == Justification::centred ? r.withCentre({ cx, cy }) : j == Justification::centredRight ? r.withPosition(cx - 400, cy - (h + 6) / 2) : r.withPosition(cx, cy - (h + 6) / 2), j, false); }
Rectangle<float> around(Pt p, float r) { return Rectangle<float>(2 * r, 2 * r).withCentre(p); }
Pt swing(float angle, float r) { return { std::sin(angle) * r, -std::cos(angle) * r }; }
constexpr float kTurn = 2.618f;                                  // knobs run from -150 to 150 degrees

Colour pinColour(int k) { return k == Red ? Colour(0xffd8362a) : k == Green ? Colour(0xff39a35c) : Colour(0xfff2f0e8); }
const char* const kPinName[4] = { "", "White pin (2.7k, 5 %)", "Red pin (2.7k, 1 %, for tuning)", "Green pin (68k, a weaker connection)" };
Colour plugColour(int p) { static const Colour c[kPlugs] { Colour(0xffd9a52b), Colour(0xffd9a52b).darker(.25f), Colour(0xffcf3f31), Colour(0xff2f6fc0), Colour(0xff3c9a58), Colour(0xffe8e4d8), Colour(0xff8a4fb0), Colour(0xffe0702a) }; return c[p]; }
const char* const kRows[16] = { "Oscillator 1 sine", "Oscillator 1 ramp", "Oscillator 2 square", "Oscillator 2 ramp", "Oscillator 3 square", "Oscillator 3 ramp", "Noise", "Input channel 1", "Input channel 2", "Filter", "Trapezoid", "Envelope signal", "Ring modulator", "Reverberation", "Stick left-right", "Stick up-down" };
const char* const kCols[16] = { "Meter", "Output channel 1", "Output channel 2", "Envelope shaper", "Ring modulator A", "Ring modulator B", "Reverberation", "Filter", "Oscillator 1 frequency", "Oscillator 2 frequency", "Oscillator 3 frequency", "Decay time", "Reverberation mix", "Filter frequency", "Output 1 level", "Output 2 level" };
const char* const kPlugName[kPlugs] = { "Host left", "Host right", "Keyboard pitch", "Keyboard touch", "Keyboard sound", "Keyboard contact", "Output 1", "Output 2" };
const char* const kSocketName[kSockets] = { "Input channel 1", "Input channel 2", "Attack contact" };

// Which knob stands where
struct Place { int knob; float x, y; Knob::Style style; Colour colour; };
constexpr float R0 = 154, RD = 152, B0 = 619, K0 = 806;
const std::vector<Place>& places() {
    static const std::vector<Place> p {
        { O1Freq, 71, R0 + 6, Knob::Vernier, kBlack }, { O1Shape, 170, R0, Knob::Cap, kBlue }, { O1Sine, 283, R0, Knob::Cap, kWhite }, { O1Ramp, 377, R0, Knob::Cap, kWhite },
        { O2Freq, 71, R0 + RD + 6, Knob::Vernier, kBlack }, { O2Shape, 170, R0 + RD, Knob::Cap, kBlue }, { O2Square, 283, R0 + RD, Knob::Cap, kWhite }, { O2Ramp, 377, R0 + RD, Knob::Cap, kWhite },
        { O3Freq, 71, R0 + 2 * RD + 6, Knob::Vernier, kBlack }, { O3Shape, 170, R0 + 2 * RD, Knob::Cap, kBlue }, { O3Square, 283, R0 + 2 * RD, Knob::Cap, kWhite }, { O3Ramp, 377, R0 + 2 * RD, Knob::Cap, kWhite },
        { NoiseColour, 71, R0 + 3 * RD, Knob::Cap, kGreen }, { NoiseLevel, 163, R0 + 3 * RD, Knob::Cap, kWhite }, { In1, 283, R0 + 3 * RD, Knob::Cap, kWhite }, { In2, 377, R0 + 3 * RD, Knob::Cap, kWhite },
        { RingLevel, 493, R0, Knob::Cap, kWhite }, { FFreq, 610, R0, Knob::Cap, kRed }, { FResponse, 702, R0, Knob::Cap, kYellow }, { FLevel, 794, R0, Knob::Cap, kWhite },
        { Attack, 493, R0 + RD, Knob::Cap, kRed }, { On, 585, R0 + RD, Knob::Cap, kYellow }, { Decay, 702, R0 + RD, Knob::Cap, kBlue }, { Off, 794, R0 + RD, Knob::Cap, kGreen },
        { RevMix, 493, R0 + 2 * RD, Knob::Cap, kGreen }, { RevLevel, 585, R0 + 2 * RD, Knob::Cap, kWhite }, { TrapLevel, 702, R0 + 2 * RD, Knob::Cap, kWhite }, { SignalLevel, 794, R0 + 2 * RD, Knob::Cap, kWhite },
        { Tone1, 493, R0 + 3 * RD, Knob::Cap, kGreen }, { Tone2, 585, R0 + 3 * RD, Knob::Cap, kGreen },
        { Level1, 908, B0, Knob::Cap, kWhite }, { Pan1, 1000, B0, Knob::Cap, kGrey }, { Pan2, 1104, B0, Knob::Cap, kGrey }, { Level2, 1196, B0, Knob::Cap, kWhite }, { RangeX, 1304, B0, Knob::Cap, kYellow }, { RangeY, 1396, B0, Knob::Cap, kYellow },
        { KeyTune, 534, K0, Knob::Cap, kGrey }, { KeyFreq, 626, K0, Knob::Cap, kGrey }, { KeyLevel, 718, K0, Knob::Cap, kWhite }, { KeyRange, 810, K0, Knob::Cap, kYellow },
        { Volume, 1322, 20, Knob::Small, kWhite }, { Drift, 1390, 20, Knob::Small, kGrey }, { PinSpread, 1458, 20, Knob::Small, kGrey } };
    return p;
}
const char* knobLabel(int k) {
    switch (k) { case O1Freq: case O2Freq: case O3Freq: case FFreq: case KeyFreq: return "FREQUENCY"; case O1Shape: case O2Shape: case O3Shape: return "SHAPE"; case NoiseColour: return "COLOUR"; case NoiseLevel: case RingLevel: case FLevel: case RevLevel: case KeyLevel: return "LEVEL"; case In1: case Tone1: return "CHANNEL 1"; case In2: case Tone2: return "CHANNEL 2";
        case FResponse: return "RESPONSE"; case Attack: return "ATTACK"; case On: return "ON"; case Decay: return "DECAY"; case Off: return "OFF"; case RevMix: return "MIX"; case TrapLevel: return "TRAPEZOID"; case SignalLevel: return "SIGNAL"; case Level1: return "LEVEL 1"; case Level2: return "LEVEL 2"; case Pan1: return "PAN 1"; case Pan2: return "PAN 2"; case RangeX: return "RANGE X"; case RangeY: return "RANGE Y"; case KeyTune: return "TUNING"; case KeyRange: return "DYNAMICS"; case Volume: return "VOLUME"; case Drift: return "DRIFT"; case PinSpread: return "PIN SPREAD"; default: return ""; }
}
enum Wave { wSine, wRamp, wSquare, wTri };
void wave(Graphics& g, Wave w, float cx, float cy, float s, Colour c) { Path p; const float a = s, b = s * .55f; p.startNewSubPath(cx - a, cy); if (w == wSine) { for (int i = 1; i <= 24; ++i) p.lineTo(cx - a + 2 * a * (float) i / 24, cy - b * std::sin((float) i / 24 * 6.2832f)); } else if (w == wRamp) { p.clear(); p.startNewSubPath(cx - a, cy + b); p.lineTo(cx - a, cy - b); p.lineTo(cx + a, cy + b); p.lineTo(cx + a, cy - b); } else if (w == wSquare) { p.lineTo(cx - a, cy - b); p.lineTo(cx, cy - b); p.lineTo(cx, cy + b); p.lineTo(cx + a, cy + b); p.lineTo(cx + a, cy); } else { p.lineTo(cx - a / 2, cy - b); p.lineTo(cx + a / 2, cy + b); p.lineTo(cx + a, cy); } g.setColour(c); g.strokePath(p, juce::PathStrokeType(1.5f)); }
void screw(Graphics& g, Pt p, float turn) { g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillEllipse(around(p + Pt(.8f, 1.4f), 5.6f)); g.setGradientFill(ColourGradient(Colour(0xffd5d8da), p.x - 3, p.y - 4, Colour(0xff70767b), p.x + 3, p.y + 5, false)); g.fillEllipse(around(p, 5)); g.setColour(Colour(0xff33383c)); g.drawLine({ p + swing(turn, 4), p - swing(turn, 4) }, 1.4f); }
void plate(Graphics& g, Rectangle<float> r, juce::Random& rnd) {
    g.setColour(juce::Colours::black.withAlpha(.45f)); g.fillRoundedRectangle(r.expanded(2).translated(0, 2), 5); g.setGradientFill(ColourGradient(kPlate.brighter(.12f), r.getX(), r.getY(), kPlate.darker(.22f), r.getRight(), r.getBottom(), false)); g.fillRoundedRectangle(r, 3);
    for (float y = r.getY() + 2; y < r.getBottom() - 1; y += 1.1f) { g.setColour((rnd.nextBool() ? juce::Colours::white : juce::Colours::black).withAlpha(rnd.nextFloat() * .035f)); g.drawHorizontalLine((int) y, r.getX() + 1, r.getRight() - 1); }
    g.setColour(juce::Colours::white.withAlpha(.2f)); g.drawRoundedRectangle(r.reduced(.6f), 3, 1);
}
void pin(Graphics& g, Pt at, int kind, float lift, float tilt, float alpha = 1) {
    const auto c = pinColour(kind); const Pt head = at + Pt(0, -lift * 13), foot = head + Pt(std::sin(-tilt) * 21, std::cos(tilt) * 21) * lift; const float r = 8.2f + lift * 1.6f;
    if (lift > .02f) { g.setColour(juce::Colours::black.withAlpha(.3f * alpha)); g.fillEllipse(around(at + Pt(5, 9) * lift, r * (1 + .15f * lift))); Path s; s.addLineSegment({ head, foot }, 4.6f); g.setGradientFill(ColourGradient(Colour(0xffe9ecee).withMultipliedAlpha(alpha), head.x - 3, head.y, Colour(0xff777d82).withMultipliedAlpha(alpha), head.x + 3, head.y, false)); g.fillPath(s); g.fillEllipse(around(foot, 2.3f)); }
    else { g.setColour(juce::Colours::black.withAlpha(.5f * alpha)); g.fillEllipse(around(at + Pt(1.2f, 2.2f), r)); }
    g.setGradientFill(ColourGradient(c.brighter(.35f).withMultipliedAlpha(alpha), head.x - r * .4f, head.y - r * .6f, c.darker(.55f).withMultipliedAlpha(alpha), head.x + r * .7f, head.y + r, true)); g.fillEllipse(around(head, r));
    g.setColour(c.darker(.9f).withAlpha(.55f * alpha)); g.drawEllipse(around(head, r - .4f), .8f); g.setColour(c.brighter(.15f).withMultipliedAlpha(alpha)); g.fillEllipse(around(head, r * .55f)); g.setColour(c.darker(.5f).withAlpha(.6f * alpha)); g.drawEllipse(around(head, r * .55f), .8f);
    g.setColour(juce::Colours::white.withAlpha(.75f * alpha)); g.fillEllipse(Rectangle<float>(r * .5f, r * .34f).withCentre(head + Pt(-r * .34f, -r * .45f)));
}
void socket(Graphics& g, Pt p) { g.setColour(juce::Colours::black.withAlpha(.4f)); g.fillEllipse(around(p + Pt(1, 2), 14)); g.setGradientFill(ColourGradient(Colour(0xffe2e4e5), p.x - 6, p.y - 10, Colour(0xff6f757a), p.x + 6, p.y + 12, false)); g.fillEllipse(around(p, 13)); g.setColour(Colour(0xff50565b)); g.drawEllipse(around(p, 9.6f), 1); g.setColour(juce::Colours::black); g.fillEllipse(around(p, 6.6f)); }
}
Look::Look() {
    setColour(juce::PopupMenu::backgroundColourId, Colour(0xff23292f)); setColour(juce::PopupMenu::textColourId, kPrint); setColour(juce::PopupMenu::highlightedBackgroundColourId, kWood); setColour(juce::PopupMenu::highlightedTextColourId, juce::Colours::white); setColour(juce::PopupMenu::headerTextColourId, kYellow);
}
juce::Typeface::Ptr Look::getTypefaceForFont(const juce::Font& f) { return f.getTypefaceName() == juce::Font::getDefaultSansSerifFontName() ? body(12).getTypefacePtr() : LookAndFeel_V4::getTypefaceForFont(f); }
juce::Font Look::getPopupMenuFont() { return body(15); }

// ---- knobs ----
void Knob::bind(DeodarProcessor& p, int i, Style s, Colour c) {
    index = i; style = s; colour = c; setSliderStyle(RotaryHorizontalVerticalDrag); setTextBoxStyle(NoTextBox, false, 0, 0); setRotaryParameters(juce::MathConstants<float>::twoPi - kTurn, juce::MathConstants<float>::twoPi + kTurn, true);
    att = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(p.apvts, DeodarProcessor::id(i), *this); setTitle(defs()[(size_t) i].name); setDoubleClickReturnValue(false, 0);
}
bool Knob::hitTest(int x, int y) { return Pt((float) x, (float) y).getDistanceFrom(getLocalBounds().toFloat().getCentre()) < (float) getWidth() * .5f; }
void Knob::mouseDown(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; setMouseDragSensitivity((style == Vernier ? 900 : 260) * (e.mods.isShiftDown() ? 10 : 1)); Slider::mouseDown(e); }
void Knob::mouseEnter(const juce::MouseEvent& e) { Slider::mouseEnter(e); if (onHover) onHover(index); repaint(); }
void Knob::mouseExit(const juce::MouseEvent& e) { Slider::mouseExit(e); if (onHover) onHover(-1); repaint(); }
void Knob::mouseDoubleClick(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; if (onReset) onReset(); }
void Knob::paint(Graphics& g) {
    const auto c = getLocalBounds().toFloat().getCentre(); const float a = juce::jmap((float) valueToProportionOfLength(getValue()), -kTurn, kTurn), r = (float) getWidth() * .5f - 6; const bool warm = isMouseOverOrDragging();
    g.setColour(juce::Colours::black.withAlpha(.42f)); g.fillEllipse(around(c + Pt(2.5f, 4.5f), r));
    if (style == Vernier) {                                      // the scale turns under a fixed mark
        g.setGradientFill(ColourGradient(Colour(0xfff3f4f4), c.x - r * .5f, c.y - r, Colour(0xff9ba1a5), c.x + r * .5f, c.y + r, false)); g.fillEllipse(around(c, r)); g.setColour(Colour(0xff454b50)); g.drawEllipse(around(c, r - .5f), 1);
        for (int i = 0; i <= 100; ++i) { const float t = juce::jmap((float) i / 100, -kTurn, kTurn) - a; const bool big = i % 10 == 0; g.setColour(kBlack); g.drawLine({ c + swing(t, r - 1.5f), c + swing(t, r - (big ? 8.f : i % 5 ? 4.f : 6.f)) }, big ? 1.3f : .7f); if (big) { const juce::Graphics::ScopedSaveState s(g); g.addTransform(AffineTransform::rotation(t, c.x, c.y)); textAt(g, String(i / 10), c.x, c.y - r + 13.5f, 9.5f, kBlack, 0); } }
        const float k = r * .54f; g.setColour(juce::Colours::black.withAlpha(.4f)); g.fillEllipse(around(c + Pt(1.5f, 3), k)); Path p; for (int i = 0; i < 72; ++i) { const auto q = c + swing((float) i / 72 * 6.2832f + a * 6, k * (i % 2 ? .95f : 1)); i ? p.lineTo(q) : p.startNewSubPath(q); } p.closeSubPath();
        g.setGradientFill(ColourGradient(Colour(warm ? 0xff50565c : 0xff41474c), c.x - k, c.y - k, Colour(0xff08090a), c.x + k, c.y + k, false)); g.fillPath(p); g.setGradientFill(ColourGradient(Colour(0xff2a2e32), c.x, c.y - k, Colour(0xff15171a), c.x, c.y + k, false)); g.fillEllipse(around(c, k * .74f)); g.setColour(Colour(0xff0a0b0c)); g.fillEllipse(around(c + swing(a * 6, k * .5f), 3.2f)); return;
    }
    // skirt with a white line, fluted grip, coloured cap
    Path p; const int teeth = style == Small ? 24 : 36; for (int i = 0; i < teeth * 2; ++i) { const auto q = c + swing(a + (float) i / (float) teeth * 3.1416f, r * (i % 2 ? .94f : 1)); i ? p.lineTo(q) : p.startNewSubPath(q); } p.closeSubPath();
    g.setGradientFill(ColourGradient(Colour(warm ? 0xff4a5056 : 0xff3a3f44), c.x - r * .6f, c.y - r, Colour(0xff0a0b0d), c.x + r * .5f, c.y + r, false)); g.fillPath(p); g.setColour(juce::Colours::white); g.drawLine({ c + swing(a, r * .62f), c + swing(a, r * .98f) }, style == Small ? 1.6f : 2.4f);
    const float k = r * .64f; g.setGradientFill(ColourGradient(colour.brighter(warm ? .3f : .15f), c.x - k * .5f, c.y - k, colour.darker(.45f), c.x + k * .6f, c.y + k, false)); g.fillEllipse(around(c, k)); g.setColour(juce::Colours::black.withAlpha(.45f)); g.drawEllipse(around(c, k), 1); g.setColour(juce::Colours::white.withAlpha(.35f)); g.fillEllipse(Rectangle<float>(k * .8f, k * .4f).withCentre(c + Pt(-k * .2f, -k * .5f)));
}
void Push::paintButton(Graphics& g, bool over, bool down) {
    const auto r = getLocalBounds().toFloat().reduced(1.5f); g.setColour(juce::Colours::black.withAlpha(.4f)); g.fillRoundedRectangle(r.translated(0, down ? .5f : 2), 4); const auto q = r.translated(0, down ? 1.f : 0); const auto c = lit ? kYellow : Colour(0xffd9d5ca); g.setGradientFill(ColourGradient(c.brighter(over ? .2f : .05f), 0, q.getY(), c.darker(.2f), 0, q.getBottom(), false)); g.fillRoundedRectangle(q, 4);
    g.setColour(kBlack.withAlpha(isEnabled() ? 1.f : .35f)); g.setFont(body(list ? 14.f : 11.f, .03f)); g.drawText(caption, q.reduced(list ? 12.f : 2.f, 0), list ? Justification::centredLeft : Justification::centred); if (list) { Path t; t.addTriangle(q.getRight() - 22, q.getCentreY() - 3, q.getRight() - 10, q.getCentreY() - 3, q.getRight() - 16, q.getCentreY() + 5); g.fillPath(t); }
}

// ---- the things that do not move ----
void Backdrop::paint(Graphics& g) {
    juce::Random rnd(1969); const auto all = getLocalBounds().toFloat(); g.setGradientFill(ColourGradient(kWood.brighter(.08f), 0, 0, kWood.darker(.25f), all.getWidth(), all.getHeight(), false)); g.fillAll();
    for (int i = 0; i < 420; ++i) { Path p; float y = rnd.nextFloat() * all.getHeight(); const float bow = rnd.nextFloat() * 9 - 4, phase = rnd.nextFloat() * 6; p.startNewSubPath(-10, y); for (int x = 0; x <= kW; x += 80) p.lineTo((float) x, y + bow * std::sin(phase + (float) x * .0042f)); g.setColour((rnd.nextInt(4) ? Colour(0xff3a1f0c) : Colour(0xffd9a26a)).withAlpha(.05f + .16f * rnd.nextFloat())); g.strokePath(p, juce::PathStrokeType(.6f + rnd.nextFloat() * 1.8f)); }
    for (auto r : { kUpright, kDesk, kSocketPlate, kKeys }) { plate(g, r, rnd); for (auto q : { r.getTopLeft() + Pt(9, 9), r.getTopRight() + Pt(-9, 9), r.getBottomLeft() + Pt(9, -9), r.getBottomRight() + Pt(-9, -9) }) screw(g, q, rnd.nextFloat() * 3); }
    g.setColour(juce::Colours::black.withAlpha(.35f)); g.setFont(body(32, .04f)); g.drawText("deodar", 22, 9, 200, 40, Justification::centredLeft); g.setColour(kWhite); g.drawText("deodar", 21, 7, 200, 40, Justification::centredLeft);
    g.setColour(juce::Colours::black.withAlpha(.55f)); g.fillRoundedRectangle(kReadout, 4); g.setColour(juce::Colours::white.withAlpha(.12f)); g.drawRoundedRectangle(kReadout, 4, 1);

    // section names and dividing lines
    const auto line = [&](float x0, float y0, float x1, float y1) { g.setColour(kPrint.withAlpha(.55f)); g.drawLine(x0, y0, x1, y1, 1.2f); };
    const auto title = [&](const char* s, float x, float y) { const auto f = body(10.5f, .1f); juce::GlyphArrangement a; a.addLineOfText(f, s, 0, 0); const float w = a.getBoundingBox(0, -1, true).getWidth() + 14; g.setColour(kPrint); g.fillRect(x, y, w, 15.f); g.setColour(kPlate.darker(.35f)); g.setFont(f); g.drawText(s, Rectangle<float>(x, y, w, 15), Justification::centred); };
    const float top = kUpright.getY(); for (int i = 1; i < 4; ++i) line(20, top + (float) i * RD, 840, top + (float) i * RD); line(431, top + 6, 431, top + 602); line(554, top + 6, 554, top + RD - 4); line(645, top + 2 * RD + 4, 645, top + 602); line(222, top + 3 * RD + 4, 222, top + 602);
    title("OSCILLATOR 1", 30, top + 7); title("OSCILLATOR 2", 30, top + RD + 7); title("OSCILLATOR 3", 30, top + 2 * RD + 7); title("NOISE", 30, top + 3 * RD + 7); title("INPUT LEVEL", 232, top + 3 * RD + 7);
    title("RING MODULATOR", 438, top + 7); title("FILTER / OSCILLATOR", 566, top + 7); title("ENVELOPE SHAPER", 442, top + RD + 7); title("REVERBERATION", 442, top + 2 * RD + 7); title("ENVELOPE LEVELS", 655, top + 2 * RD + 7); title("OUTPUT FILTER", 442, top + 3 * RD + 7); title("METER", 655, top + 3 * RD + 7);

    // knob scales
    for (auto& p : places()) {
        const Pt c { p.x, p.y }; if (p.style == Knob::Small) { textAt(g, knobLabel(p.knob), p.x, p.y + 23, 8.5f, kWhite); continue; }
        if (p.style == Knob::Vernier) { textAt(g, "FREQUENCY", p.x, p.y - 62, 9.5f, kPrint); Path m; m.addTriangle(p.x - 4.5f, p.y - 54, p.x + 4.5f, p.y - 54, p.x, p.y - 47); g.setColour(kRed.brighter(.2f)); g.fillPath(m); textAt(g, p.knob == O3Freq ? ".05 Hz" : "1 Hz", p.x - 37, p.y - 48, 7.5f, kPrint.withAlpha(.8f)); textAt(g, p.knob == O3Freq ? "500 Hz" : "10 kHz", p.x + 39, p.y - 48, 7.5f, kPrint.withAlpha(.8f)); continue; }
        for (int i = 0; i <= 10; ++i) { const float a = juce::jmap((float) i / 10, -kTurn, kTurn); g.setColour(kPrint.withAlpha(.75f)); g.drawLine({ c + swing(a, 25), c + swing(a, 30) }, 1); textAt(g, String(i), c.x + swing(a, 36.5f).x, c.y + swing(a, 36.5f).y, 8.5f, kPrint, 0); }
        const bool waves = p.knob == O1Sine || p.knob == O1Ramp || p.knob == O2Square || p.knob == O2Ramp || p.knob == O3Square || p.knob == O3Ramp; if (waves) wave(g, p.knob == O1Sine ? wSine : p.knob == O1Ramp ? wRamp : p.knob == O2Square || p.knob == O3Square ? wSquare : wTri, p.x, p.y - 53, 13, kPrint); else textAt(g, knobLabel(p.knob), p.x, p.y - 53, 9.5f, kPrint);
    }
    for (int i = 0; i < 3; ++i) textAt(g, "LEVEL", 330, R0 + (float) i * RD - 53, 9.5f, kPrint); const auto ends = [&](float x, float y, const char* a, const char* b) { textAt(g, a, x - 27, y + 48, 7.5f, kPrint.withAlpha(.8f)); textAt(g, b, x + 27, y + 48, 7.5f, kPrint.withAlpha(.8f)); };
    ends(702, R0, "low-pass", "oscillates"); ends(493, R0 + RD, "fast", "slow"); ends(585, R0 + RD, "short", "long"); ends(702, R0 + RD, "fast", "slow"); ends(794, R0 + RD, "short", "manual"); ends(493, R0 + 2 * RD, "dry", "reverb"); ends(71, R0 + 3 * RD, "low", "high"); ends(493, R0 + 3 * RD, "low", "high"); ends(585, R0 + 3 * RD, "low", "high"); ends(1000, B0 - 1, "left", "right"); ends(1104, B0 - 1, "left", "right");

    // the matrix
    const Rectangle<float> m { kHoleX - 17, kHoleY - 17, 15 * kPitch + 34, 15 * kPitch + 34 }; g.setColour(juce::Colours::black.withAlpha(.4f)); g.fillRoundedRectangle(m.expanded(2).translated(1, 2), 4); g.setGradientFill(ColourGradient(Colour(0xff24282c), m.getX(), m.getY(), Colour(0xff15181b), m.getRight(), m.getBottom(), false)); g.fillRoundedRectangle(m, 3);
    g.setColour(kPrint.withAlpha(.28f)); for (int c : { 1, 3, 8, 11, 14 }) g.fillRect(kHoleX + ((float) c - .5f) * kPitch - .5f, m.getY(), 1.f, m.getHeight()); for (int r : { 2, 4, 6, 7, 9, 14 }) g.fillRect(m.getX(), kHoleY + ((float) r - .5f) * kPitch - .5f, m.getWidth(), 1.f);
    for (int r = 0; r < 16; ++r) for (int c = 0; c < 16; ++c) { const auto h = hole(r, c); g.setGradientFill(ColourGradient(Colour(0xffa9afb4), h.x - 3, h.y - 5, Colour(0xff5b6166), h.x + 3, h.y + 5, false)); g.fillEllipse(around(h, 6.2f)); g.setColour(juce::Colours::black); g.fillEllipse(around(h, 3.9f)); }
    static const char* rows[16] = { "OSC 1", "OSC 1", "OSC 2", "OSC 2", "OSC 3", "OSC 3", "NOISE", "INPUT 1", "INPUT 2", "FILTER", "TRAPEZOID", "ENV SIGNAL", "RING MOD", "REVERB", "STICK", "STICK" }; static const Wave rw[6] = { wSine, wRamp, wSquare, wTri, wSquare, wTri };
    for (int r = 0; r < 16; ++r) { const float y = hole(r, 0).y; textAt(g, rows[r], kHoleX - (r < 6 || r > 13 ? 56.f : 26.f), y, 9.5f, kPrint, .03f, Justification::centredRight); if (r < 6) wave(g, rw[r], kHoleX - 38, y, 11, kPrint); if (r > 13) { g.setColour(kPrint); const Pt a { kHoleX - 38, y }, d = r == 14 ? Pt(12, 0) : Pt(0, 11); g.drawArrow({ a, a + d }, 1.4f, 6, 5); g.drawArrow({ a, a - d }, 1.4f, 6, 5); } }
    static const char* cols[16] = { "METER", "OUT 1", "OUT 2", "ENVELOPE", "RING A", "RING B", "REVERB", "FILTER", "OSC 1", "OSC 2", "OSC 3", "DECAY", "REV MIX", "FILTER", "OUT 1", "OUT 2" };
    for (int c = 0; c < 16; ++c) { const juce::Graphics::ScopedSaveState s(g); const float x = hole(0, c).x; g.addTransform(AffineTransform::rotation(-1.5708f, x, kHoleY - 24)); textAt(g, cols[c], x, kHoleY - 24, 9.5f, kPrint, .03f, Justification::centredLeft); }
    textAt(g, "SIGNAL INPUTS", hole(0, 4).x, 71, 8, kYellow, .12f); textAt(g, "CONTROL INPUTS", hole(0, 11).x + 13, 71, 8, kYellow, .12f);

    // tray, outputs, stick
    title("PINS", 1406, 70); for (int k = 1; k < 4; ++k) { const auto b = bowl(k); g.setGradientFill(ColourGradient(Colour(0xff0c0e10), b.x, b.y - 26, Colour(0xff363c42), b.x, b.y + 28, false)); g.fillEllipse(around(b, 27)); g.setColour(juce::Colours::white.withAlpha(.18f)); g.drawEllipse(around(b, 27), 1); static const Pt heap[7] { { -11, 9 }, { 10, 10 }, { 0, 14 }, { -13, -4 }, { 13, -3 }, { -2, -8 }, { 1, 3 } }; for (auto h : heap) pin(g, b + h, k, 0, 0); }
    textAt(g, "2.7k 5 %", bowl(1).x, 171, 9, kPrint); textAt(g, "2.7k 1 %", bowl(2).x, 171, 9, kPrint); textAt(g, "68k", bowl(3).x, 171, 9, kPrint); textAt(g, "XY CONTROLLER", 1488, 200, 9.5f, kPrint, .1f); textAt(g, "ATTACK", 1488, 432, 10.5f, kPrint, .1f); line(866, 553, 1574, 553); line(1054, 562, 1054, 664); line(1252, 562, 1252, 664);

    // sockets and keyboard
    title("SOCKETS", 32, 691); textAt(g, "drag a cable from the upper row to an input below", 120, 699, 9, kPrint.withAlpha(.75f), .01f, Justification::centredLeft);
    static const char* a[kPlugs] = { "HOST", "HOST", "KEYS", "KEYS", "KEYS", "KEYS", "OUT", "OUT" }; static const char* b[kPlugs] = { "LEFT", "RIGHT", "PITCH", "TOUCH", "SOUND", "CONTACT", "1", "2" }; for (int i = 0; i < kPlugs; ++i) { socket(g, plugAt(i)); textAt(g, a[i], plugAt(i).x, 716, 8, kPrint); textAt(g, b[i], plugAt(i).x, 726, 8, kPrint); }
    static const char* in[kSockets] = { "INPUT 1", "INPUT 2", "ATTACK" }; for (int i = 0; i < kSockets; ++i) { socket(g, socketAt(i)); textAt(g, in[i], socketAt(i).x + 24, socketAt(i).y, 9.5f, kPrint, .03f, Justification::centredLeft); }
    title("DK KEYBOARD", 498, 691); textAt(g, "one note at a time, harder near the front of the key", 672, 888, 9, kPrint.withAlpha(.75f), .01f);
}

void Meter::set(float target) { speed += (target - at) * .09f - speed * .38f; at = juce::jlimit(-1.12f, 1.12f, at + speed); if (std::abs(at - drawn) > .003f) { drawn = at; repaint(); } }
void Meter::paint(Graphics& g) {
    const Rectangle<float> r(0, 0, 128, 96); g.setColour(kBlack); g.fillRoundedRectangle(r, 7); const auto f = r.reduced(6).withTrimmedBottom(14); g.setGradientFill(ColourGradient(Colour(0xfffbf6e4), 0, f.getY(), Colour(0xffe4dcc0), 0, f.getBottom(), false)); g.fillRoundedRectangle(f, 3); const Pt c { 64, 104 };
    for (int i = -10; i <= 10; ++i) { const float a = (float) i * .062f; g.setColour(kBlack); g.drawLine({ c + swing(a, 74), c + swing(a, i % 5 ? 79.f : 83.f) }, i % 5 ? .8f : 1.4f); } if (signal) { for (int i = 0; i <= 5; ++i) { const auto q = c + swing(((float) i * .4f - 1) * .62f, 89); textAt(g, String(i * 2), q.x, q.y, 7, kBlack, 0); } } else for (int i = -1; i < 2; ++i) { const auto q = c + swing((float) i * .62f, 89); textAt(g, i < 0 ? "-" : i ? "+" : "0", q.x, q.y, 9, kBlack, 0); }
    textAt(g, signal ? "SIGNAL LEVELS" : "CONTROL VOLTAGES", 64, 60, 7, kBlack, .05f); { const juce::Graphics::ScopedSaveState s(g); g.reduceClipRegion(f.toNearestInt()); g.setColour(juce::Colours::black.withAlpha(.2f)); g.drawLine({ c + Pt(2, 3), c + Pt(2, 3) + swing(at * .62f, 82) }, 1.6f); g.setColour(kRed.darker(.2f)); g.drawLine({ c, c + swing(at * .62f, 82) }, 1.5f); }
    g.setColour(juce::Colours::white.withAlpha(.13f)); Path sh; sh.addQuadrilateral(12, 8, 58, 8, 34, 74, 8, 74); g.fillPath(sh);
    const Pt t { 150, 48 }; g.setGradientFill(ColourGradient(Colour(0xffdcdfe1), t.x, t.y - 9, Colour(0xff6c7277), t.x, t.y + 9, false)); g.fillEllipse(around(t, 9)); g.setColour(kBlack); g.fillEllipse(around(t, 5)); const Pt e = t + Pt(0, signal ? 13.f : -13.f); Path l; l.addLineSegment({ t, e }, 5); g.setColour(Colour(0xffe8eaeb)); g.fillPath(l); g.fillEllipse(around(e, 4.2f)); textAt(g, "CV", t.x, t.y - 28, 8.5f, kPrint); textAt(g, "SIGNAL", t.x, t.y + 29, 8.5f, kPrint);
}

// ---- joystick and attack button ----
void Stick::move(Pt p) { for (int i = 0; i < 2; ++i) { const int id = i ? StickY : StickX; const float v = juce::jlimit(-1.f, 1.f, i ? p.y : p.x); if (std::abs(v - (float) proc.get(id)) > 1e-5f) { auto* q = proc.apvts.getParameter(DeodarProcessor::id(id)); q->setValueNotifyingHost(q->convertTo0to1(v)); } } }
void Stick::mouseDown(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; held = true; spring = false; start = { (float) proc.get(StickX), (float) proc.get(StickY) }; for (auto id : { StickX, StickY }) proc.apvts.getParameter(DeodarProcessor::id(id))->beginChangeGesture(); repaint(); }
void Stick::mouseDrag(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; move({ start.x + (float) e.getDistanceFromDragStartX() / 55, start.y - (float) e.getDistanceFromDragStartY() / 55 }); }
void Stick::mouseUp(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; held = false; spring = e.mods.isShiftDown(); for (auto id : { StickX, StickY }) proc.apvts.getParameter(DeodarProcessor::id(id))->endChangeGesture(); repaint(); }
void Stick::mouseDoubleClick(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; spring = true; }
void Stick::tick() { if (spring && !held) { const Pt p { (float) proc.get(StickX) * .72f, (float) proc.get(StickY) * .72f }; move(p.getDistanceFromOrigin() < .01f ? Pt() : p); if (p.getDistanceFromOrigin() < .01f) spring = false; } const Pt n { juce::jlimit(-1.f, 1.f, (float) proc.get(StickX) + proc.bend.load()), juce::jlimit(-1.f, 1.f, (float) proc.get(StickY) + proc.wheel.load()) }; if (n.getDistanceFrom(shown) > .002f) { shown = n; repaint(); } }
void Stick::paint(Graphics& g) {
    const auto r = getLocalBounds().toFloat().reduced(4); const auto c = r.getCentre(); g.setColour(juce::Colours::black.withAlpha(.4f)); g.fillRoundedRectangle(r.translated(1, 3), 16); g.setGradientFill(ColourGradient(Colour(0xffc9cdd0), r.getX(), r.getY(), Colour(0xff777d82), r.getRight(), r.getBottom(), false)); g.fillRoundedRectangle(r, 16); for (auto q : { Pt(14, 14), Pt(-14, 14), Pt(14, -14), Pt(-14, -14) }) screw(g, { q.x > 0 ? r.getX() + q.x : r.getRight() + q.x, q.y > 0 ? r.getY() + q.y : r.getBottom() + q.y }, q.x * .1f + q.y * .03f);
    const Pt s { shown.x, -shown.y }; const float R = r.getWidth() * .43f; g.setColour(Colour(0xff0a0b0c)); g.fillEllipse(around(c, R)); for (int i = 0; i < 7; ++i) { const float t = (float) i / 7, q = R * (1 - t * .8f); const auto o = c + s * (t * 22); g.setGradientFill(ColourGradient(Colour(0xff3d4348).darker(t * .3f), o.x - q * .5f, o.y - q, Colour(0xff0d0f10), o.x + q * .4f, o.y + q, false)); g.fillEllipse(around(o, q * .97f)); }
    const auto foot = c + s * 22, top = c + s * 50 - Pt(0, 4); g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillEllipse(around(top + Pt(9, 13), 17)); Path p; p.addLineSegment({ foot, top }, 9); g.setGradientFill(ColourGradient(Colour(0xfff2f4f5), foot.x - 5, foot.y, Colour(0xff6d7378), foot.x + 5, foot.y, false)); g.fillPath(p); g.fillEllipse(around(foot, 4.5f)); const auto k = held ? Colour(0xff2c3136) : Colour(0xff1b1e21); g.setGradientFill(ColourGradient(k.brighter(.9f), top.x - 6, top.y - 8, k.darker(.6f), top.x + 8, top.y + 13, true)); g.fillEllipse(around(top, 17)); g.setColour(juce::Colours::white.withAlpha(.55f)); g.fillEllipse(Rectangle<float>(10, 6).withCentre(top + Pt(-6, -8)));
}
void Button::paint(Graphics& g) {
    const Pt c { (float) getWidth() / 2, (float) getHeight() / 2 }; g.setColour(juce::Colours::black.withAlpha(.4f)); g.fillEllipse(around(c + Pt(1, 3), 27)); g.setGradientFill(ColourGradient(Colour(0xffe0e3e5), c.x - 10, c.y - 24, Colour(0xff70767b), c.x + 10, c.y + 26, false)); g.fillEllipse(around(c, 26)); g.setColour(kBlack); g.fillEllipse(around(c, 21)); const float r = down ? 18.5f : 20.f; const auto k = lamp ? Colour(0xffff4a33) : Colour(0xffa32218); if (lamp) { g.setGradientFill(ColourGradient(Colour(0x90ff5030), c.x, c.y, Colour(0x00ff5030), c.x + 36, c.y, true)); g.fillEllipse(around(c, 36)); }
    g.setGradientFill(ColourGradient(k.brighter(lamp ? .7f : .3f), c.x - 5, c.y - 8, k.darker(down ? .5f : .25f), c.x + 8, c.y + r, true)); g.fillEllipse(around(c, r)); g.setColour(juce::Colours::white.withAlpha(down ? .15f : .35f)); g.fillEllipse(Rectangle<float>(18, 9).withCentre(c + Pt(-3, -10)));
}

// ---- pins and cables ----
Bench::Bench(DeodarProcessor& p) : proc(p) { sync(); }
bool Bench::holeAt(Pt p, int& r, int& c, float reach) { c = juce::roundToInt((p.x - kHoleX) / kPitch); r = juce::roundToInt((p.y - kHoleY) / kPitch); if (r < 0 || c < 0 || r > 15 || c > 15 || p.getDistanceFrom(hole(r, c)) > reach) { r = c = -1; return false; } return true; }
int Bench::bowlAt(Pt p) { for (int k = 1; k < 4; ++k) if (p.getDistanceFrom(bowl(k)) < 29) return k; return 0; }
int Bench::plugNear(Pt p, float reach) { for (int i = 0; i < kPlugs; ++i) if (p.getDistanceFrom(plugAt(i)) < reach) return i; return -1; }
int Bench::socketNear(Pt p, float reach) { for (int i = 0; i < kSockets; ++i) if (p.getDistanceFrom(socketAt(i)) < reach) return i; return -1; }
bool Bench::hitTest(int x, int y) { if (carry != Nothing) return true; const Pt p { (float) x, (float) y }; int r, c; return holeAt(p, r, c, kPitch) || bowlAt(p) || plugNear(p, 17) >= 0 || socketNear(p, 19) >= 0; }
Bench::Rope Bench::makeRope(int plug, int sock, Pt a, Pt b) const { Rope r; r.plug = plug; r.socket = sock; const int n = 18; const float len = juce::jmax(150.f, a.getDistanceFrom(b) * 1.12f + 26); r.link = len / (float) (n - 1); for (int i = 0; i < n; ++i) { const float t = (float) i / (float) (n - 1); r.now.push_back(a + (b - a) * t + Pt(0, 34 * std::sin(t * 3.1416f))); } r.old = r.now; return r; }
void Bench::sync() {
    version = proc.boardVersion; const auto b = proc.board(); for (int r = 0; r < 16; ++r) for (int c = 0; c < 16; ++c) { const auto k = b.pin[(size_t) r][(size_t) c]; if (k && k != shown.pin[(size_t) r][(size_t) c]) seat[(size_t) r][(size_t) c] = 1; } shown = b;
    for (size_t i = ropes.size(); i-- > 0;) if (auto& r = ropes[i]; !r.falling && !b.cable[(size_t) r.plug][(size_t) r.socket]) { repaint(r.box.toNearestInt()); ropes.erase(ropes.begin() + (long) i); }
    for (int p = 0; p < kPlugs; ++p) for (int s = 0; s < kSockets; ++s) if (b.cable[(size_t) p][(size_t) s] && std::none_of(ropes.begin(), ropes.end(), [&](const Rope& r) { return !r.falling && r.plug == p && r.socket == s; })) ropes.push_back(makeRope(p, s, plugAt(p), socketAt(s)));
    repaint(kDesk.toNearestInt());
}
bool Bench::moveRope(Rope& r) {
    const size_t n = r.now.size(); float most = 0; for (size_t i = 0; i < n; ++i) { const auto p = r.now[i]; auto v = (p - r.old[i]) * .93f; if (v.getDistanceFromOrigin() > 40) v = v * (40 / v.getDistanceFromOrigin()); r.old[i] = p; r.now[i] = p + v + Pt(0, .9f); }
    for (int k = 0; k < 14; ++k) {
        if (!r.falling) { if (&r == &hand) { r.now[heldEnd ? n - 1 : 0] = handAt; r.now[heldEnd ? 0 : n - 1] = endOf(r, 1 - heldEnd); } else { r.now[0] = endOf(r, 0); r.now[n - 1] = endOf(r, 1); } }
        for (size_t i = 0; i + 1 < n; ++i) { const auto d = r.now[i + 1] - r.now[i]; const float l = d.getDistanceFromOrigin(); if (l > r.link) { const auto m = d * ((l - r.link) / l * .5f); r.now[i] += m; r.now[i + 1] -= m; } }
    }
    if (!r.falling) { if (&r == &hand) { r.now[heldEnd ? n - 1 : 0] = handAt; r.now[heldEnd ? 0 : n - 1] = endOf(r, 1 - heldEnd); } else { r.now[0] = endOf(r, 0); r.now[n - 1] = endOf(r, 1); } }
    Rectangle<float> box(r.now[0], r.now[0]); for (size_t i = 0; i < n; ++i) { box = box.getUnion(around(r.now[i], 30)); most = juce::jmax(most, r.now[i].getDistanceFrom(r.old[i])); } if (most > .05f || r.falling || &r == &hand) { repaint(box.getUnion(r.box).toNearestInt()); r.box = box; return true; } r.box = box; return false;
}
void Bench::drawRope(Graphics& g, const Rope& r, bool inHand) const {
    Path p; const auto& q = r.now; const size_t n = q.size(); p.startNewSubPath(q[0]); for (size_t i = 1; i + 1 < n; ++i) { const auto m = (q[i] + q[i + 1]) * .5f; p.quadraticTo(q[i], m); } p.lineTo(q[n - 1]); const auto c = plugColour(juce::jmax(0, r.plug)); const juce::PathStrokeType wide(6.4f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded), thin(1.6f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded);
    g.setColour(juce::Colours::black.withAlpha(.32f)); g.strokePath(p, wide, AffineTransform::translation(4, inHand ? 9.f : 5.f)); g.setColour(c.darker(.55f)); g.strokePath(p, wide); g.setColour(c); g.strokePath(p, juce::PathStrokeType(4.6f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded)); g.setColour(juce::Colours::white.withAlpha(.35f)); g.strokePath(p, thin, AffineTransform::translation(-1, -1.2f));
    for (int e = 0; e < 2; ++e) {
        const auto at = q[e ? n - 1 : 0], next = q[e ? n - 3 : 2]; const bool free = r.falling || (inHand && e == heldEnd);
        if (free) { auto d = at - next; const float l = juce::jmax(.01f, d.getDistanceFromOrigin()); d = d / l; Path tip, sleeve; tip.addLineSegment({ at, at + d * 20 }, 4.4f); sleeve.addLineSegment({ at - d * 16, at + d * 4 }, 11.5f); g.setColour(Colour(0xffd9dcde)); g.fillPath(tip); g.fillEllipse(around(at + d * 20, 2.6f)); g.setColour(c.darker(.3f)); g.fillPath(sleeve); g.setColour(c.brighter(.2f)); sleeve.clear(); sleeve.addLineSegment({ at - d * 15, at + d * 3 }, 4); g.fillPath(sleeve); }
        else { g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillEllipse(around(at + Pt(1.5f, 3), 11)); g.setGradientFill(ColourGradient(c.brighter(.35f), at.x - 4, at.y - 8, c.darker(.6f), at.x + 5, at.y + 11, true)); g.fillEllipse(around(at, 10.5f)); g.setColour(juce::Colours::black.withAlpha(.35f)); g.drawEllipse(around(at, 6.5f), 1); }
    }
}
void Bench::setPin(int r, int c, int k, bool step) { auto b = proc.board(); b.pin[(size_t) r][(size_t) c] = (uint8_t) k; proc.rewire(b, step); sync(); }
void Bench::toss(Pt p, int k, Pt speed) { loose.push_back({ p, speed, k, .9f, tilt, speed.x * .02f + .05f, 0 }); }
void Bench::hover(Pt p) { int r, c; holeAt(p, r, c, kPitch * .6f); const int b = r < 0 ? bowlAt(p) : 0, u = plugNear(p, 17), s = socketNear(p, 19); if (r != row || c != col || b != overBowl || u != overPlug || s != overSocket) { row = r; col = c; overBowl = b; overPlug = u; overSocket = s; repaint(kDesk.toNearestInt()); setMouseCursor(r >= 0 || b || u >= 0 || s >= 0 ? juce::MouseCursor::DraggingHandCursor : juce::MouseCursor::NormalCursor); } }
void Bench::mouseMove(const juce::MouseEvent& e) { hover(e.position); }
void Bench::mouseExit(const juce::MouseEvent&) { if (carry == Nothing) hover({ -99, -99 }); }
void Bench::aim(Pt p) { mouse = p; hover(p); }
void Bench::menu(int r, int c) {
    juce::PopupMenu m; m.addSectionHeader(String(kRows[r]) + " to " + kCols[c]); const int now = shown.pin[(size_t) r][(size_t) c]; for (int k = 1; k < 4; ++k) m.addItem(k, kPinName[k], true, k == now); if (now) { m.addSeparator(); m.addItem(9, "Pull the pin out"); }
    onMenu(localAreaToGlobal(around(hole(r, c), 9).toNearestInt()), DeodarProcessor::pinId(r, c), m, [safe = juce::Component::SafePointer<Bench>(this), r, c, now](int k) { if (!safe || !k) return; if (k == 9) { safe->tilt = 0; safe->toss(hole(r, c), now, { 2.5f, -7 }); } else safe->kind = k; safe->setPin(r, c, k == 9 ? 0 : k, true); });
}
void Bench::mouseDown(const juce::MouseEvent& e) {
    moved = false; aim(e.position); handAt = handWas = mouse; tilt = tiltSpeed = 0; lift = 0; int r, c;
    if (const int b = bowlAt(mouse)) { carry = PinInHand; kind = b; fromRow = fromCol = -1; }
    else if (holeAt(mouse, r, c, kPitch * .6f)) { if (e.mods.isPopupMenu()) { menu(r, c); return; } if (const int k = shown.pin[(size_t) r][(size_t) c]) { carry = PinInHand; kind = k; fromRow = r; fromCol = c; handAt = handWas = hole(r, c); setPin(r, c, 0, true); } else { fromRow = r; fromCol = c; } }
    else if (const int s = socketNear(mouse, 19), p = plugNear(mouse, 17); s >= 0 || p >= 0) {
        carry = CableInHand; bool taken = false; if (s >= 0) for (size_t i = ropes.size(); i-- > 0;) if (!ropes[i].falling && ropes[i].socket == s) { hand = ropes[i]; ropes.erase(ropes.begin() + (long) i); heldEnd = 1; auto b = proc.board(); b.cable[(size_t) hand.plug][(size_t) s] = false; hand.age = 1; proc.rewire(b); sync(); taken = true; break; }
        if (!taken) { heldEnd = s >= 0 ? 0 : 1; hand = makeRope(p, s, s >= 0 ? socketAt(s) : plugAt(p), s >= 0 ? socketAt(s) : plugAt(p)); hand.age = 0; }
    }
    repaint(kDesk.toNearestInt());
}
void Bench::mouseDrag(const juce::MouseEvent& e) { if (e.getDistanceFromDragStart() > 4) moved = true; aim(e.position); }
void Bench::mouseUp(const juce::MouseEvent& e) {
    aim(e.position); const auto was = carry; carry = Nothing; int r, c; const Pt fling = (handAt - handWas) * .7f;
    if (was == PinInHand) {
        repaint(dirty.toNearestInt()); if (holeAt(mouse, r, c, kPitch * .75f)) { if (const int k = shown.pin[(size_t) r][(size_t) c]; k && !(r == fromRow && c == fromCol)) toss(hole(r, c), k, { 3, -7 }); setPin(r, c, kind, fromRow < 0); seat[(size_t) r][(size_t) c] = 1; } else if (!bowlAt(mouse)) toss(handAt, kind, fling); else if (fromRow < 0 && !moved) toss(mouse, kind, { 0, -6 });
    } else if (was == CableInHand) {
        const int s = heldEnd ? socketNear(mouse, 26) : hand.socket, p = heldEnd ? hand.plug : plugNear(mouse, 24); auto b = proc.board(); repaint(hand.box.toNearestInt());
        if (s >= 0 && p >= 0 && !b.cable[(size_t) p][(size_t) s]) { auto rope = hand; rope.plug = p; rope.socket = s; rope.falling = false; rope.link = juce::jmax(150.f, plugAt(p).getDistanceFrom(socketAt(s)) * 1.12f + 26) / (float) (rope.now.size() - 1); ropes.push_back(rope); b.cable[(size_t) p][(size_t) s] = true; proc.rewire(b, hand.age == 0); sync(); }
        else if (moved) { hand.falling = true; hand.age = 0; for (size_t i = 0; i < hand.old.size(); ++i) hand.old[i] = hand.old[i] + Pt(0, .1f); hand.plug = juce::jmax(0, hand.plug); ropes.push_back(hand); }
        else if (hand.age == 1) { b.cable[(size_t) hand.plug][(size_t) hand.socket] = true; ropes.push_back(hand); proc.rewire(b, false); sync(); }
    } else if (!e.mods.isPopupMenu() && !moved && holeAt(mouse, r, c, kPitch * .6f) && r == fromRow && c == fromCol && !shown.pin[(size_t) r][(size_t) c]) setPin(r, c, kind, true);   // a click drops in another pin of the last kind
    hover(mouse); repaint(kDesk.toNearestInt());
}
void Bench::tick() {
    if (version != proc.boardVersion) sync();
    for (int r = 0; r < 16; ++r) for (int c = 0; c < 16; ++c) if (auto& s = seat[(size_t) r][(size_t) c]; s > 0) { s = s < .06f ? 0 : s * .62f; repaint(around(hole(r, c), 38).toNearestInt()); }
    if (carry != Nothing) {
        Pt aimAt = mouse; if (carry == PinInHand && row >= 0) aimAt = mouse + (hole(row, col) - mouse) * .8f; if (carry == CableInHand) { if (heldEnd && overSocket >= 0) aimAt = socketAt(overSocket); if (!heldEnd && overPlug >= 0) aimAt = plugAt(overPlug); }      // a hole or socket pulls the hand towards it
        handWas = handAt; handAt += (aimAt - handAt) * .55f; lift += ((row >= 0 ? .55f : 1.f) - lift) * .35f; tiltSpeed += (juce::jlimit(-1.1f, 1.1f, (handAt.x - handWas.x) * .06f) - tilt) * .22f - tiltSpeed * .2f; tilt += tiltSpeed;
        if (carry == PinInHand) { const auto box = around(handAt, 48).getUnion(around(mouse, 10)); repaint(box.getUnion(dirty).toNearestInt()); dirty = box; } else moveRope(hand);
    }
    for (size_t i = loose.size(); i-- > 0;) { auto& l = loose[i]; const auto was = around(l.at, 46); l.speed.y += 1.05f; l.at += l.speed; l.tilt += l.spin; if (l.at.y > (float) kH - 12 && l.speed.y > 0) { l.speed = { l.speed.x * .7f, -l.speed.y * .38f }; l.at.y = (float) kH - 12; l.spin *= -.7f; } ++l.age; repaint(was.getUnion(around(l.at, 46)).toNearestInt()); if (l.age > 85) loose.erase(loose.begin() + (long) i); }
    for (size_t i = ropes.size(); i-- > 0;) { moveRope(ropes[i]); if (ropes[i].falling && ++ropes[i].age > 60) { repaint(ropes[i].box.toNearestInt()); ropes.erase(ropes.begin() + (long) i); } }
}
String Bench::text() const {
    if (carry == PinInHand) return row >= 0 ? String(kRows[row]) + " into " + kCols[col] : overBowl ? String("Back into the tray") : String(kPinName[kind]) + ": drop it into a hole"; if (carry == CableInHand) { const int p = heldEnd ? hand.plug : overPlug, s = heldEnd ? overSocket : hand.socket; return p >= 0 && s >= 0 ? String(kPlugName[p]) + " into " + kSocketName[s] : p >= 0 ? String(kPlugName[p]) + ": plug it in below" : String(kSocketName[juce::jmax(0, s)]) + ": plug it in above"; }
    if (row >= 0) { const int k = shown.pin[(size_t) row][(size_t) col]; return String(kRows[row]) + (k ? " goes into " : " to ") + kCols[col] + (k ? "   " + String(kPinName[k]) : String()); } if (overBowl) return String(kPinName[overBowl]); if (overPlug >= 0) return String(kPlugName[overPlug]) + ": drag out a cable"; if (overSocket >= 0) return String(kSocketName[overSocket]) + ": drag the plug out, or a cable up"; return {};
}
void Bench::paint(Graphics& g) {
    const auto lines = Rectangle<float>(kHoleX - 124, 68, 15 * kPitch + 144, 500);
    if (row >= 0) { const auto h = hole(row, col); g.setColour(kYellow.withAlpha(carry == PinInHand ? .3f : .15f)); g.fillRoundedRectangle(lines.getX(), h.y - kPitch / 2, h.x + kPitch / 2 - lines.getX(), kPitch, 3); g.fillRoundedRectangle(h.x - kPitch / 2, lines.getY() + 10, kPitch, h.y - kPitch / 2 - lines.getY() - 10, 3); g.setColour(kYellow); g.drawEllipse(around(h, 11), 1.6f); }
    for (int r = 0; r < 16; ++r) for (int c = 0; c < 16; ++c) if (const int k = shown.pin[(size_t) r][(size_t) c]) { const auto h = hole(r, c); if (g.clipRegionIntersects(around(h, 40).toNearestInt())) pin(g, h, k, seat[(size_t) r][(size_t) c], 0); }
    for (auto& r : ropes) drawRope(g, r, false);
    if (carry == CableInHand) { g.setColour(kYellow); for (int i = 0; i < (heldEnd ? kSockets : kPlugs); ++i) g.drawEllipse(around(heldEnd ? socketAt(i) : plugAt(i), 17), 2); drawRope(g, hand, true); }
    for (auto& l : loose) pin(g, l.at, l.kind, l.lift, l.tilt, juce::jlimit(0.f, 1.f, (float) (85 - l.age) / 25));
    if (carry == PinInHand) pin(g, handAt, kind, lift, tilt);
}

// ---- panel ----
Panel::Panel(DeodarProcessor& p) : proc(p), stick(p), keyboard(p.keys, juce::MidiKeyboardComponent::horizontalKeyboard), bench(p) {
    addAndMakeVisible(back); back.setBounds(0, 0, kW, kH);
    for (auto& q : places()) { auto k = std::make_unique<Knob>(); addAndMakeVisible(*k); k->bind(proc, q.knob, q.style, q.colour); const int s = q.style == Knob::Vernier ? 102 : q.style == Knob::Cap ? 56 : 38; k->setBounds(Rectangle<float>((float) s, (float) s).withCentre({ q.x, q.y }).toNearestInt()); k->onHover = [this](int i) { knob = i; if (i >= 0) hold = 0; }; k->onReset = [this, i = q.knob] { proc.set(i, i == Volume || i == Drift || i == PinSpread ? defs()[(size_t) i].start : presets()[(size_t) proc.getCurrentProgram()].patch.k[(size_t) i]); }; knobs.push_back(std::move(k)); }
    addAndMakeVisible(meter); meter.setBounds(656, 562, 184, 100); meter.signal = proc.meterSignal; meter.onFlip = [this] { meter.signal = !meter.signal; proc.meterSignal = meter.signal; meter.repaint(); };
    addAndMakeVisible(stick); stick.setBounds(1396, 210, 184, 184); stick.onHover = [this](bool b) { onStick = b; if (b) hold = 0; }; addAndMakeVisible(attack); attack.setBounds(1450, 442, 76, 76); attack.setTitle("Attack Button"); attack.onPress = [this](bool d) { auto* q = proc.apvts.getParameter("button"); q->beginChangeGesture(); q->setValueNotifyingHost(d ? 1.f : 0.f); q->endChangeGesture(); };
    addAndMakeVisible(keyboard); keyboard.setAvailableRange(48, 84); keyboard.setKeyWidth(702.f / 22); keyboard.setScrollButtonsVisible(false); keyboard.setBounds(864, 697, 702, 206); keyboard.setColour(juce::MidiKeyboardComponent::keyDownOverlayColourId, kYellow.withAlpha(.6f)); keyboard.setOctaveForMiddleC(3);
    const auto push = [this](Push& b, const char* c, Rectangle<int> r, const char* hint, std::function<void()> f) { addAndMakeVisible(b); b.caption = c; b.setTitle(c); b.hint = hint; b.setBounds(r); b.onClick = std::move(f); b.onHover = [this](const String& s) { hovered = s; if (s.isNotEmpty()) hold = 0; }; };
    push(preset, "", { 176, 11, 250, 32 }, "Choose a preset. Undo brings your own patch back.", [this] { list(); }); preset.list = true; push(previous, "<", { 432, 11, 36, 32 }, "Previous preset", [this] { proc.choose((proc.getCurrentProgram() + proc.getNumPrograms() - 1) % proc.getNumPrograms()); hold = 0; }); push(next, ">", { 472, 11, 36, 32 }, "Next preset", [this] { proc.choose((proc.getCurrentProgram() + 1) % proc.getNumPrograms()); hold = 0; });
    push(tune, "TUNE", { 1076, 11, 62, 32 }, "Sets the input level so the keyboard plays true octaves, and brings oscillators 1 and 2 to the nearest note", [this] { say(proc.tune() ? "Keyboard and oscillators are in tune" : "Oscillators tuned. No pin takes the keyboard pitch to an oscillator or the filter"); });
    push(undo, "UNDO", { 1142, 11, 62, 32 }, "Takes back the last pin, cable, preset or tuning", [this] { proc.undo(); }); push(clear, "PINS OUT", { 1208, 11, 76, 32 }, "Pulls every pin. Undo puts them back.", [this] { auto b = proc.board(); b.pin = {}; proc.rewire(b); }); push(quality, "HIGH QUALITY", { 1496, 11, 92, 32 }, "Eight times oversampling instead of four. Uses about twice the processor.", [this] { proc.set(Quality, proc.get(Quality) > .5 ? 0 : 1); });
    addAndMakeVisible(bench); bench.setBounds(0, 0, kW, kH);
    for (auto& k : knobs) links.add(*k, { DeodarProcessor::id(k->index) }); links.resetFor = [this](const String& s) -> std::function<void()> { for (auto& k : knobs) if (DeodarProcessor::id(k->index) == s) return k->onReset; return {}; };
    links.add(stick, { "stickx", "sticky" }); links.add(attack, { "button" }); links.add(preset, { "@sound", "@back", "@next" }); links.add(previous, { "@back" }); links.add(next, { "@next" }); links.add(tune, { "@tune" }); links.add(undo, { "@undo" }); links.add(clear, { "@clear" }); links.add(quality, { DeodarProcessor::id(Quality) });
    for (int r = 0; r < 16; ++r) for (int c = 0; c < 16; ++c) proc.learned.rename(DeodarProcessor::pinId(r, c), "Pin: " + String(kRows[r]) + " to " + kCols[c]);
    links.add(bench, [] { std::vector<learn::Spot> v; for (int r = 0; r < 16; ++r) for (int c = 0; c < 16; ++c) v.push_back({ around(hole(r, c), 11).toNearestInt(), { DeodarProcessor::pinId(r, c) } }); return v; }, true);
    bench.onMenu = [this](Rectangle<int> a, const String& pin, juce::PopupMenu m, std::function<void(int)> f) { links.show(a, { pin }, m, f); };
    timerCallback(); startTimerHz(60);
}
void Panel::list() { juce::PopupMenu m; String group; const auto& a = presets(); for (size_t i = 0; i < a.size(); ++i) { if (group != String(a[i].group)) { group = a[i].group; m.addSectionHeader(group); } m.addItem((int) i + 1, a[i].name, true, (int) i == proc.getCurrentProgram()); } m.showMenuAsync(juce::PopupMenu::Options().withTargetComponent(preset).withMaximumNumColumns(1), [this](int r) { if (r > 0) { proc.choose(r - 1); hold = 0; } }); }
String Panel::knobText(int i) const {
    const double v = proc.get(i); String s = String(defs()[(size_t) i].name) + "   " + String(v, 2); if (i == O1Freq || i == O2Freq || i == O3Freq) { const double hz = Engine::restPitch(proc.patch(), i == O1Freq ? 0 : i == O2Freq ? 1 : 2); s << "   " << (hz < 1 ? "one cycle in " + String(1 / hz, 1) + " s" : hz < 100 ? String(hz, 2) + " Hz" : hz < 1000 ? String(hz, 1) + " Hz" : String(hz / 1000, 3) + " kHz"); }
    else if (i == Off && v > 9.9) s << "   waits for a key or the button"; else if (i == Off) s << "   below 10 the envelope repeats by itself"; else if (i == Drift) s << "   how far the pitches wander with warmth"; else if (i == PinSpread) s << "   how unequal the pins' resistors are"; else if (i == FResponse && v > 5) s << "   the filter oscillates"; return s;
}
String Panel::line() const { if (const auto t = bench.text(); t.isNotEmpty()) return t; if (hold > 0) return note; if (knob >= 0) return knobText(knob); if (onStick) return "Stick " + String(proc.get(StickX), 2) + ", " + String(proc.get(StickY), 2) + "   Stays put. Let go with Shift held to spring back"; return hovered.isNotEmpty() ? hovered : String(presets()[(size_t) proc.getCurrentProgram()].hint); }
void Panel::timerCallback() {
    bench.tick(); stick.tick(); if (hold > 0) --hold; meter.set(meter.signal ? proc.meterAc.load() * 4 - 1 : proc.meterDc.load()); if (++beat % 3) return;
    if (attack.lamp != proc.lamp) { attack.lamp = proc.lamp; attack.repaint(); } const String name(presets()[(size_t) proc.getCurrentProgram()].name); if (preset.caption != name) { preset.caption = name; preset.repaint(); } if (undo.isEnabled() != proc.canUndo()) undo.setEnabled(proc.canUndo()); const bool q = proc.get(Quality) > .5; if (quality.lit != q) { quality.lit = q; quality.repaint(); } if (const auto l = line(); l != shownLine) { shownLine = l; repaint(kReadout.toNearestInt()); }
}
void Panel::paintOverChildren(Graphics& g) { g.setColour(kPrint); g.setFont(body(13.5f, .01f)); g.drawFittedText(shownLine, kReadout.reduced(12, 0).toNearestInt(), Justification::centredLeft, 2, .75f); }
}
DeodarEditor::DeodarEditor(DeodarProcessor& p) : AudioProcessorEditor(p), panel(p), proc(p) {
    setLookAndFeel(&look); addAndMakeVisible(panel); panel.setBounds(0, 0, ui::kW, ui::kH); const float s = proc.editorScale * .8f; setResizable(true, true); getConstrainer()->setFixedAspectRatio((double) ui::kW / ui::kH); setResizeLimits(ui::kW / 2, ui::kH / 2, ui::kW * 2, ui::kH * 2); setSize(juce::roundToInt(ui::kW * s), juce::roundToInt(ui::kH * s));
}
void DeodarEditor::resized() { const float s = (float) getWidth() / ui::kW; proc.editorScale = s / .8f; panel.setTransform(juce::AffineTransform::scale(s)); }
