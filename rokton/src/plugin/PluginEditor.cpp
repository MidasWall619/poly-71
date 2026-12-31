#include "PluginEditor.h"
#include <BinaryData.h>

namespace ui {
using juce::Colour; using juce::Graphics; using juce::Justification; using juce::Rectangle;
static juce::String U(const char* s) { return juce::String::fromUTF8(s); }

namespace {
const Colour kBlack{0xff17181a}, kInk{0xffe9dfc4}, kCream{0xffe8dcb8}, kGreen{0xff3f6b4a}, kRed{0xffb3261e}, kLamp{0xffff3a22}, kVfd{0xff6ff5d2};
const Colour kEnamel{0xff6d7f74}, kEnamelDark{0xff4e5d54}, kBlue{0xff8fa3a6}, kOrange{0xffd9702a}, kGrey{0xff9a9d94};

juce::Font head(float h) { static const auto t = juce::Typeface::createSystemTypefaceFor(BinaryData::RussoOneRegular_ttf, BinaryData::RussoOneRegular_ttfSize); return juce::Font(juce::FontOptions(t).withHeight(h)); }
juce::Font body(float h) { static const auto t = juce::Typeface::createSystemTypefaceFor(BinaryData::MontserratSemiBold_ttf, BinaryData::MontserratSemiBold_ttfSize); return juce::Font(juce::FontOptions(t).withHeight(h)); }

void lampAt(Graphics& g, Rectangle<float> r, float level) {
    if (level > .02f) { g.setGradientFill(juce::ColourGradient(kLamp.withAlpha(.55f * level), r.getCentreX(), r.getCentreY(), kLamp.withAlpha(0.f), r.getCentreX() + r.getWidth() * 1.5f, r.getCentreY(), true)); g.fillEllipse(r.expanded(r.getWidth())); }
    g.setColour(Colour(0xff4b120c).interpolatedWith(kLamp, level)); g.fillEllipse(r);
    g.setColour(juce::Colours::white.withAlpha(.15f + .5f * level)); g.fillEllipse(r.withSizeKeepingCentre(r.getWidth() * .4f, r.getHeight() * .4f).translated(-r.getWidth() * .14f, -r.getHeight() * .14f));
    g.setColour(juce::Colours::black); g.drawEllipse(r, 1.f);
}
void screw(Graphics& g, float x, float y, float angle) {
    g.setColour(juce::Colours::black.withAlpha(.5f)); g.fillEllipse(x - 8, y - 7, 17, 17);
    g.setGradientFill(juce::ColourGradient(Colour(0xffc9c9c0), x - 6, y - 6, Colour(0xff70716b), x + 6, y + 6, false)); g.fillEllipse(x - 8, y - 8, 16, 16);
    g.setColour(Colour(0xff2a2a28)); const float c = std::cos(angle) * 6.5f, s = std::sin(angle) * 6.5f; g.drawLine(x - c, y - s, x + c, y + s, 2.2f);
}
// hammered enamel: a fixed scatter of soft light and dark dots
void hammer(Graphics& g, Rectangle<int> r, Colour base, float strength) {
    g.setGradientFill(juce::ColourGradient(base.brighter(.10f), 0, (float)r.getY(), base.darker(.12f), 0, (float)r.getBottom(), false)); g.fillRect(r);
    juce::Random rnd(1957); const int n = r.getWidth() * r.getHeight() / 26;
    for (int i = 0; i < n; ++i) {
        const float d = 1.5f + rnd.nextFloat() * 4.f, x = (float)r.getX() + rnd.nextFloat() * (float)r.getWidth(), y = (float)r.getY() + rnd.nextFloat() * (float)r.getHeight();
        g.setColour((rnd.nextBool() ? juce::Colours::white : juce::Colours::black).withAlpha(strength * rnd.nextFloat())); g.fillEllipse(x, y, d, d * .8f);
    }
}

// Console geometry, taken from figure 3 of the factory manual (figure units scaled by 1.464).
constexpr int kTopY = 46;                         // the case starts below the handles
constexpr int kCol[6] = {124, 244, 364, 484, 604, 752};
constexpr int kRow[8] = {118, 168, 218, 268, 318, 372, 424, 474};
constexpr int kKeyY = 532;
constexpr int kKnob = 40;
constexpr int kBx = kConsoleW;                    // the sequencer box starts here

const char* const kNameRu[7] = {"МАЛЫЙ\nБАРАБАН", "МАЛЫЙ\nТОМ", "СРЕДНИЙ\nТОМ", "БОЛЬШОЙ\nТОМ", "БОЛЬШОЙ\nБАРАБАН", "ТАРЕЛКА", "ХАЙ-ХЭТ"};
const char* const kNameEn[7] = {"SNARE\nDRUM", "SMALL\nTOM", "MIDDLE\nTOM", "BIG\nTOM", "BASS\nDRUM", "CYMBAL", "HI-HAT"};
Rectangle<int> padArea(int v) {
    if (v < 5) return {kCol[v] - 18, kTopY + 32, 104, 46};
    return v == 5 ? Rectangle<int>{kCol[5] - 10, kTopY + 32, 100, 40} : Rectangle<int>{kCol[5] - 18, kTopY + 262, 108, 36};
}
}

// ---- Look ---------------------------------------------------------------------------------------------------------------
Look::Look() {
    setColour(juce::ComboBox::textColourId, kInk); setColour(juce::ComboBox::backgroundColourId, kBlack); setColour(juce::ComboBox::arrowColourId, kInk);
    setColour(juce::PopupMenu::backgroundColourId, Colour(0xff23251f)); setColour(juce::PopupMenu::textColourId, kInk);
    setColour(juce::PopupMenu::highlightedBackgroundColourId, kRed); setColour(juce::PopupMenu::highlightedTextColourId, juce::Colours::white);
    setColour(juce::TooltipWindow::backgroundColourId, Colour(0xfff0e6c8)); setColour(juce::TooltipWindow::textColourId, kBlack); setColour(juce::TooltipWindow::outlineColourId, kBlack);
    setColour(juce::BubbleComponent::backgroundColourId, Colour(0xfff0e6c8)); setColour(juce::TextButton::buttonColourId, juce::Colours::transparentBlack);
}
juce::Typeface::Ptr Look::getTypefaceForFont(const juce::Font& f) { return f.getTypefaceName() == juce::Font::getDefaultSansSerifFontName() ? body(12).getTypefacePtr() : LookAndFeel_V4::getTypefaceForFont(f); }
juce::Font Look::getComboBoxFont(juce::ComboBox&) { return body(13.f); }
juce::Font Look::getPopupMenuFont() { return body(15.f); }
void Look::drawComboBox(Graphics& g, int w, int h, bool, int, int, int, int, juce::ComboBox&) {
    auto r = Rectangle<int>(w, h).toFloat().reduced(1.f);
    g.setColour(kBlack); g.fillRoundedRectangle(r, 3.f); g.setColour(kInk.withAlpha(.7f)); g.drawRoundedRectangle(r, 3.f, 1.f);
    juce::Path p; const float x = (float)w - 15.f, y = (float)h * .5f; p.addTriangle(x - 5, y - 3, x + 5, y - 3, x, y + 4); g.fillPath(p);
}

void Look::drawRotarySlider(Graphics& g, int x, int y, int w, int h, float pos, float a0, float a1, juce::Slider& s) {
    const auto area = Rectangle<int>(x, y, w, h).toFloat(); const float cx = area.getCentreX(), cy = area.getCentreY(), R = juce::jmin(area.getWidth(), area.getHeight()) * .5f, a = a0 + pos * (a1 - a0);
    const auto* k = dynamic_cast<Knob*>(&s); g.setColour((k && k->darkTicks ? kBlack : kInk).withAlpha(.75f));
    for (int i = 0; i <= 10; ++i) { const float t = a0 + (float)i * .1f * (a1 - a0), in = i % 5 ? .88f : .82f; g.drawLine(cx + std::sin(t) * R * in, cy - std::cos(t) * R * in, cx + std::sin(t) * R * .98f, cy - std::cos(t) * R * .98f, i % 5 ? 1.f : 1.8f); }
    const Cap c = k ? k->cap : Cap::Cream;
    const Colour cap = c == Cap::Cream ? kCream : c == Cap::Green ? kGreen : kRed;
    const float r = R * .76f;
    g.setColour(juce::Colours::black.withAlpha(.55f)); g.fillEllipse(cx - r, cy - r + R * .14f, 2 * r, 2 * r);
    juce::Path skirt;                              // ribbed Bakelite skirt
    for (int i = 0; i < 48; ++i) { const float t = a + (float)i * juce::MathConstants<float>::twoPi / 48.f, q = r * (i & 1 ? .92f : 1.f); const juce::Point<float> p(cx + std::sin(t) * q, cy - std::cos(t) * q); i ? skirt.lineTo(p) : skirt.startNewSubPath(p); }
    skirt.closeSubPath();
    g.setGradientFill(juce::ColourGradient(Colour(0xff4a4a48), cx - r, cy - r, Colour(0xff0c0c0c), cx + r, cy + r, false)); g.fillPath(skirt);
    const float q = r * .66f;
    g.setGradientFill(juce::ColourGradient(cap.brighter(.25f), cx - q, cy - q, cap.darker(.35f), cx + q, cy + q, false)); g.fillEllipse(cx - q, cy - q, 2 * q, 2 * q);
    g.setColour(juce::Colours::black.withAlpha(.5f)); g.drawEllipse(cx - q, cy - q, 2 * q, 2 * q, .8f);
    g.setColour(juce::Colours::white); g.drawLine(cx + std::sin(a) * q * 1.05f, cy - std::cos(a) * q * 1.05f, cx + std::sin(a) * r * .97f, cy - std::cos(a) * r * .97f, juce::jmax(2.f, R * .13f));
    g.setColour(c == Cap::Cream ? kBlack : juce::Colours::white); g.drawLine(cx + std::sin(a) * q * .25f, cy - std::cos(a) * q * .25f, cx + std::sin(a) * q * .92f, cy - std::cos(a) * q * .92f, juce::jmax(1.6f, R * .09f));
    if (s.isMouseOverOrDragging() || s.hasKeyboardFocus(true)) { g.setColour(kInk.withAlpha(.35f)); g.drawEllipse(cx - r - 1, cy - r - 1, 2 * r + 2, 2 * r + 2, 1.f); }
}

void Key::paintButton(Graphics& g, bool over, bool down) {
    auto r = getLocalBounds().toFloat().reduced(1.f);
    const Colour c = style == KeyStyle::Black ? Colour(0xff2a2b2c) : style == KeyStyle::Ivory ? kCream : style == KeyStyle::Red ? kRed : style == KeyStyle::Orange ? kOrange : kGrey;
    g.setColour(juce::Colours::black); g.fillRoundedRectangle(r, 3.f);                       // the hole in the panel
    r = r.reduced(1.5f); if (down) r = r.reduced(1.f).translated(0, 1.f);
    g.setGradientFill(juce::ColourGradient(c.brighter(over ? .35f : .2f), 0, r.getY(), c.darker(.35f), 0, r.getBottom(), false)); g.fillRoundedRectangle(r, 2.5f);
    g.setColour(juce::Colours::white.withAlpha(.25f)); g.drawLine(r.getX() + 2, r.getY() + 1, r.getRight() - 2, r.getY() + 1, 1.f);
    if (lamp) { const float d = 8.f; if (text.isEmpty()) lampAt(g, Rectangle<float>(d, d).withCentre({r.getCentreX(), r.getY() + r.getHeight() * .32f}), lit ? 1.f : 0.f);
                else lampAt(g, Rectangle<float>(d, d).withCentre({r.getX() + 11.f, r.getCentreY()}), lit ? 1.f : 0.f); }
    if (text.isNotEmpty()) {
        g.setColour(style == KeyStyle::Black || style == KeyStyle::Red ? kInk : kBlack); g.setFont(body(12.f));
        auto t = getLocalBounds(); if (lamp) t.removeFromLeft(18); g.drawFittedText(text, t.reduced(3, 1), Justification::centred, 2, .8f);
    }
    if (hasKeyboardFocus(true)) { g.setColour(kInk); g.drawRoundedRectangle(getLocalBounds().toFloat().reduced(.5f), 3.f, 1.f); }
}

void Knob::attach(RoktonProcessor& p, const juce::String& id, Cap c, bool) {
    cap = c; setSliderStyle(RotaryHorizontalVerticalDrag); setTextBoxStyle(NoTextBox, false, 0, 0); setRotaryParameters(-2.45f, 2.45f, true);
    setTitle(p.apvts.getParameter(id)->getName(64));
    att = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(p.apvts, id, *this);
    setDoubleClickReturnValue(true, p.apvts.getParameter(id)->convertFrom0to1(p.apvts.getParameter(id)->getDefaultValue()));
}

void Toggle::paintButton(Graphics& g, bool over, bool) {
    const auto r = getLocalBounds().toFloat(); const float cx = r.getCentreX(), cy = r.getCentreY(); const bool on = getToggleState();
    juce::Path nut; nut.addPolygon({cx, cy}, 6, 17.f, .26f);
    g.setColour(juce::Colours::black.withAlpha(.45f)); g.fillPath(nut, juce::AffineTransform::translation(1.5f, 3.f));
    g.setGradientFill(juce::ColourGradient(Colour(0xffe6e4da), cx - 14, cy - 14, Colour(0xff77776f), cx + 14, cy + 14, false)); g.fillPath(nut);
    g.setColour(juce::Colours::black.withAlpha(.6f)); g.strokePath(nut, juce::PathStrokeType(1.f)); g.setColour(Colour(0xff1b1b1a)); g.fillEllipse(cx - 9, cy - 9, 18, 18);
    const float tip = on ? cy - 21.f : cy + 21.f; juce::Path bat; bat.addQuadrilateral(cx - 3.5f, cy, cx + 3.5f, cy, cx + 6.5f, tip, cx - 6.5f, tip);
    g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillPath(bat, juce::AffineTransform::translation(3.f, 3.f));
    g.setGradientFill(juce::ColourGradient(Colour(0xfffaf8ee).withMultipliedBrightness(over ? 1.f : .94f), cx - 6, 0, Colour(0xff6c6c66), cx + 7, 0, false)); g.fillPath(bat); g.fillEllipse(cx - 6.5f, tip - 6.5f, 13, 13);
    g.setColour(juce::Colours::white.withAlpha(.7f)); g.fillEllipse(cx - 3.5f, tip - 4, 4, 4);
    if (hasKeyboardFocus(true)) { g.setColour(kRed); g.drawRoundedRectangle(r.reduced(1), 4.f, 1.f); }
}

// ---- Printing on the panels -------------------------------------------------------------------------------------------------
void Artwork::paint(Graphics& g) { console(g); if (proc.unit == RoktonProcessor::SequencerUnit) box(g); else if (proc.unit == RoktonProcessor::ModsUnit) mods(g); }

void Artwork::console(Graphics& g) {
    const bool en = proc.english; auto T = [en](const char* ru, const char* e) { return U(en ? e : ru); };
    g.setColour(Colour(0xff2b2620)); g.fillRect(0, 0, kConsoleW, kH);
    for (int i = 0; i < 40; ++i) { g.setColour(juce::Colours::black.withAlpha(.05f + .05f * (float)(i % 3))); g.fillRect(0, i * 23 + (i * 7) % 11, kConsoleW, 2 + i % 4); }   // a dark table top
    for (int x : {34, 924}) {                       // carrying handles
        g.setGradientFill(juce::ColourGradient(Colour(0xffd6d6cf), (float)x, 0, Colour(0xff6f706b), (float)x + 42.f, 0, false));
        g.fillRoundedRectangle((float)x, 5.f, 42.f, 52.f, 6.f); g.setColour(Colour(0xff2b2620)); g.fillRoundedRectangle((float)x + 10, 14.f, 22.f, 50.f, 4.f);
    }
    const Rectangle<int> face(8, kTopY, kConsoleW - 16, kH - kTopY - 8);
    g.setColour(juce::Colours::black.withAlpha(.6f)); g.fillRoundedRectangle(face.toFloat().translated(0, 5), 8.f);
    { Graphics::ScopedSaveState s(g); juce::Path p; p.addRoundedRectangle(face.toFloat(), 7.f); g.reduceClipRegion(p); hammer(g, face, kBlack, .045f); }
    g.setColour(Colour(0xff8d8e87)); g.drawRoundedRectangle(face.toFloat().reduced(1.f), 7.f, 2.5f);
    for (int x : {26, kConsoleW - 26}) for (int y : {kTopY + 18, kH - 26}) screw(g, (float)x, (float)y, (float)(x * 3 + y) * .37f);

    const float lw = 1.6f; g.setColour(kInk);
    auto arrow = [&](float x, float y) { juce::Path p; p.addTriangle(x - 5, y + 9, x + 5, y + 9, x, y); g.fillPath(p); };
    const float edge = (float)kTopY + 8.f;
    auto cell = [&](int cx, int cy, const juce::String& s, float trunk, const juce::String& lo = {}, const juce::String& hi = {}) {
        const float y = (float)(kTopY + cy); g.setColour(kInk);
        g.drawLine((float)cx + kKnob * .5f, y, trunk, y, lw);
        g.setFont(body(11.f)); g.drawFittedText(s, cx + kKnob / 2 + 1, (int)y - 15, (int)trunk - cx - kKnob / 2 - 2, 14, Justification::centred, 1, .75f);
        if (lo.isNotEmpty()) { g.setFont(body(9.2f)); g.setColour(kInk.withAlpha(.9f));
            g.drawText(lo, cx - 38, (int)y + 16, 33, 11, Justification::centredRight); g.drawText(hi, cx + 9, (int)y + 16, 44, 11, Justification::centredLeft); }
    };
    const char* kr[8] = {"ЧУВСТ", "ТОН", "ДЛИТ", "ДИАПАЗОН", "БАЛАНС", "ФИЛЬТР", "АКЦЕНТ", "ГРОМК"}; const char* ke[8] = {"SENS", "TONE", "DECAY", "RANGE", "BALANCE", "FILTER", "ACCENT", "VOLUME"};
    for (int c = 0; c < 5; ++c) {
        const int cx = kCol[c]; const float trunk = (float)cx + 84.f, y0 = (float)kTopY + 34.f;
        g.setColour(kInk); arrow((float)cx - 8, edge); g.drawLine((float)cx - 8, edge + 8, (float)cx - 8, y0, lw); g.drawLine((float)cx - 8, y0, trunk, y0, lw);
        g.drawLine(trunk, y0, trunk, (float)(kTopY + kKeyY), lw);
        g.setFont(head(13.f)); g.drawFittedText(U(en ? kNameEn[c] : kNameRu[c]), cx - 10, kTopY + 38, 92, 32, Justification::centred, 2, .8f);
        g.drawLine((float)cx - 8, (float)kTopY + 73.f, trunk, (float)kTopY + 73.f, lw);
        for (int k = 0; k < 8; ++k) cell(cx, kRow[k], T(kr[k], ke[k]), trunk, k == 1 || k == 3 ? T("ВНИЗ", "DOWN") : k == 4 ? T("ТОН", "TONE") : juce::String(), k == 1 || k == 3 ? T("ВВЕРХ", "UP") : k == 4 ? T("ШУМ", "NOISE") : juce::String());
        cell(cx, kKeyY, T("СИНТЕЗ", "SYNTH"), trunk); g.setFont(body(11.f)); g.drawFittedText(T("АВТОРИТМ", "RHYTHM"), cx + 17, kTopY + kKeyY + 2, 68, 14, Justification::centred, 1, .75f);
    }
    {   // cymbal and hi-hat share the sixth column, each with its own arrow
        const int cx = kCol[5]; const float trunk = (float)cx + 96.f, y0 = (float)kTopY + 34.f, left = (float)cx - 34.f, y1 = (float)kTopY + 262.f;
        g.setColour(kInk); arrow((float)cx - 6, edge); g.drawLine((float)cx - 6, edge + 8, (float)cx - 6, y0, lw); g.drawLine((float)cx - 6, y0, trunk, y0, lw); g.drawLine(trunk, y0, trunk, (float)kTopY + 618.f, lw);
        g.setFont(head(13.f)); g.drawText(U(en ? kNameEn[5] : kNameRu[5]), cx - 6, kTopY + 40, 100, 24, Justification::centred); g.drawLine((float)cx - 6, (float)kTopY + 68.f, trunk, (float)kTopY + 68.f, lw);
        cell(cx, kRow[0], T("ЧУВСТ", "SENS"), trunk); cell(cx, kRow[1], T("ДЛИТ", "DECAY"), trunk); cell(cx, kRow[2], T("ГРОМК", "VOLUME"), trunk);
        const float inner = trunk - 7.f;            // the hi-hat's own trunk
        arrow(left, edge); g.drawLine(left, edge + 8, left, y1, lw); g.drawLine(left, y1, inner, y1, lw); g.drawLine(inner, y1, inner, (float)(kTopY + kKeyY), lw);
        g.setFont(head(13.f)); g.drawText(U(en ? kNameEn[6] : kNameRu[6]), cx - 10, kTopY + 267, 98, 24, Justification::centred); g.drawLine((float)cx - 8, (float)kTopY + 295.f, inner, (float)kTopY + 295.f, lw);
        cell(cx, 366, T("ЧУВСТ", "SENS"), inner); cell(cx, kRow[6], T("ГРОМК 1", "VOL 1"), inner); cell(cx, kRow[7], T("ГРОМК 2", "VOL 2"), inner);
        cell(cx, kKeyY, T("АВТОРИТМ", "RHYTHM"), inner); cell(cx, 618, T("АВТОРИТМ", "RHYTHM"), trunk);
        g.setFont(body(11.f)); g.drawFittedText(T("СИНТЕЗ ВКЛ", "SYNTH ON"), cx + 21, kTopY + 684, 78, 16, Justification::centredLeft, 1, .8f);
    }
    {   // mains, output, phones
        const int cx = 906; g.setColour(kInk); arrow(876.f, edge); g.drawLine(876.f, edge + 8, 876.f, (float)kTopY + 74.f, lw); g.drawLine(864.f, (float)kTopY + 74.f, 888.f, (float)kTopY + 74.f, lw);
        g.setFont(body(12.f)); g.drawText(T("СЕТЬ", "MAINS"), 898, kTopY + 58, 60, 16, Justification::centredLeft);
        lampAt(g, {956.f, (float)kTopY + 61.f, 10.f, 10.f}, 1.f); g.setColour(kInk); g.setFont(body(11.f));
        g.drawFittedText(T("ВЫХОД\nВКЛ", "OUTPUT\nON"), cx + 20, kTopY + 540, 58, 30, Justification::centredLeft, 2, .8f);
        g.drawFittedText(T("ГРОМК\nОБЩ", "MASTER\nVOL"), cx + 23, kTopY + 602, 56, 30, Justification::centredLeft, 2, .8f);
        g.drawText(T("ТЛФ", "PHONES"), cx + 23, kTopY + 672, 56, 16, Justification::centredLeft);
        const float jy = (float)kTopY + 752.f; g.drawLine((float)cx + 22, (float)kTopY + 690.f, (float)cx + 58, (float)kTopY + 690.f, lw); g.drawLine((float)cx + 58, (float)kTopY + 690.f, (float)cx + 58, jy, lw); g.drawLine((float)cx + 17, jy, (float)cx + 58, jy, lw);
        g.setColour(Colour(0xffb9bab2)); g.fillEllipse((float)cx - 17, jy - 17, 34, 34); g.setColour(Colour(0xff55564f)); g.fillEllipse((float)cx - 12, jy - 12, 24, 24); g.setColour(juce::Colours::black); g.fillEllipse((float)cx - 7, jy - 7, 14, 14);
    }
    {   // the autorhythm block with its woven grid pattern
        const Rectangle<int> b(38, kTopY + 582, 660, 238); { Graphics::ScopedSaveState s(g); g.reduceClipRegion(b); g.setColour(kBlue.darker(.45f)); g.fillRect(b);
            g.setColour(kBlue.withAlpha(.35f)); for (int x = b.getX(); x < b.getRight(); x += 8) g.fillRect(x, b.getY(), 3, b.getHeight()); for (int y = b.getY(); y < b.getBottom(); y += 8) g.fillRect(b.getX(), y, b.getWidth(), 3);
            g.setGradientFill(juce::ColourGradient(juce::Colours::transparentBlack, 0, (float)b.getY(), juce::Colours::black.withAlpha(.35f), 0, (float)b.getBottom(), false)); g.fillRect(b); }
        g.setColour(kInk); g.drawRect(b, 2);
        auto plate = [&](Rectangle<int> r) { g.setColour(kBlack.withAlpha(.92f)); g.fillRect(r); g.setColour(kInk); g.drawRect(r, 1); };
        plate({50, kTopY + 594, 246, 146}); g.setFont(head(15.f)); g.drawText(T("АВТОРИТМ", "AUTORHYTHM"), 58, kTopY + 598, 130, 20, Justification::centredLeft);
        g.setFont(body(10.5f)); g.drawText(T("РЕЖИМ", "MODE"), 58, kTopY + 624, 60, 14, Justification::centredLeft);
        g.setFont(body(9.f)); g.drawText(T("○ СИНТЕЗ", "○ SYNTH"), 58, kTopY + 640, 74, 12, Justification::centredLeft); g.drawText(T("● АВТОРИТМ", "● RHYTHM"), 58, kTopY + 653, 74, 12, Justification::centredLeft);
        g.setFont(body(9.f)); g.drawFittedText(T("СТАРТ\nСТОП", "START\nSTOP"), 112, kTopY + 712, 48, 24, Justification::centred, 2); g.drawFittedText(T("РЕЖИМ", "MODE"), 58, kTopY + 712, 48, 14, Justification::centred, 1);
        g.setFont(body(10.f)); g.drawText(T("ТЕМП", "TEMPO"), 162, kTopY + 712, 60, 14, Justification::centred); g.drawText(T("ГРОМК", "VOLUME"), 224, kTopY + 712, 64, 14, Justification::centred);
        plate({50, kTopY + 748, 246, 62}); g.setFont(head(26.f)); g.drawText(T("КАЧКАНАР", "KACHKANAR"), 58, kTopY + 752, 230, 32, Justification::centred);
        g.setFont(body(8.6f)); g.drawText(T("ЭЛЕКТРОННЫЙ УДАРНЫЙ СИНТЕЗАТОР", "ELECTRONIC DRUM SYNTHESIZER"), 54, kTopY + 787, 238, 14, Justification::centred);
        // names of the sixteen rhythms: a column button and a row button pick one
        plate({314, kTopY + 594, 372, 216}); g.setColour(kInk);
        for (int c = 0; c < 4; ++c) for (int r = 0; r < 4; ++r) { auto& rh = rk::rhythms()[(size_t)(r * 4 + c)]; g.setFont(body(9.8f)); g.drawFittedText(U(en ? rh.en : rh.ru), 352 + c * 83, kTopY + 602 + r * 37, 80, 26, Justification::centred, 1, .72f); }
        for (int r = 0; r < 4; ++r) g.drawLine(346.f, (float)(kTopY + 630 + r * 37), 682.f, (float)(kTopY + 630 + r * 37), 1.3f);
        for (int c = 0; c < 4; ++c) { const float x = 433.5f + (float)c * 83.f - 1.f; if (c < 3) g.drawLine(x, (float)kTopY + 600.f, x, (float)kTopY + 744.f, 1.3f); g.drawLine(392.f + (float)c * 83.f, (float)kTopY + 741.f, 392.f + (float)c * 83.f, (float)kTopY + 762.f, 1.3f); }
    }
    // maker's plate, lower right
    g.setColour(kInk.withAlpha(.6f)); g.setFont(body(8.4f)); g.drawText(T("ИНВ. № 000071    220 В  50 Гц  25 Вт", "INV. No. 000071    220 V  50 Hz  25 W"), 712, kH - 48, 240, 12, Justification::centredLeft);
}

void Artwork::box(Graphics& g) {
    const bool en = proc.english; auto T = [en](const char* ru, const char* e) { return U(en ? e : ru); };
    g.setColour(Colour(0xff2b2620)); g.fillRect(kBx, 0, kBoxW, kH);
    for (int i = 0; i < 40; ++i) { g.setColour(juce::Colours::black.withAlpha(.05f + .05f * (float)(i % 3))); g.fillRect(kBx, i * 23 + (i * 7) % 11, kBoxW, 2 + i % 4); }
    const Rectangle<int> face(kBx + 6, kTopY, kBoxW - 14, kH - kTopY - 8);
    g.setColour(juce::Colours::black.withAlpha(.6f)); g.fillRoundedRectangle(face.toFloat().translated(0, 5), 8.f);
    { Graphics::ScopedSaveState s(g); juce::Path p; p.addRoundedRectangle(face.toFloat(), 7.f); g.reduceClipRegion(p); hammer(g, face, kEnamel, .10f); }
    g.setColour(kEnamelDark.darker(.4f)); g.drawRoundedRectangle(face.toFloat().reduced(1.f), 7.f, 2.5f);
    for (int x : {kBx + 24, kBx + kBoxW - 26}) for (int y : {kTopY + 18, kH - 26}) screw(g, (float)x, (float)y, (float)(x + y * 5) * .21f);
    g.setColour(kBlack); g.fillRect(kBx + 44, kTopY + 14, 508, 38); g.setColour(kInk); g.drawRect(kBx + 44, kTopY + 14, 508, 38, 1);
    g.setFont(head(20.f)); g.drawText(T("БЛОК ПРОГРАММИРОВАНИЯ РИТМА", "RHYTHM PROGRAMMING UNIT"), kBx + 50, kTopY + 14, 496, 38, Justification::centred);
    g.setColour(juce::Colours::black); g.fillRoundedRectangle((float)kBx + 28, (float)kTopY + 64, 540, 84, 5.f); g.setColour(Colour(0xff06120f)); g.fillRoundedRectangle((float)kBx + 34, (float)kTopY + 70, 528, 72, 3.f);
    g.setColour(kBlack); g.setFont(body(11.f));
    auto label = [&](const juce::String& s, int x, int y, int w) { g.drawFittedText(s, kBx + x, kTopY + y, w, 14, Justification::centred, 1, .8f); };
    label(T("ПАТТЕРН", "PATTERN"), 28, 160, 184); label(T("ЦЕПЬ", "PLAY"), 222, 160, 126); label(T("ШАГ", "STEP SIZE"), 358, 160, 110); label(T("СВИНГ", "SWING"), 480, 160, 86);
    label(T("Нажмите шаг. Тяните вверх или вниз: сила удара. Номер шага: длина.", "Click a step. Drag up or down for velocity. Click a step number for the length."), 20, 590, 556);
    g.drawRect(kBx + 46, kTopY + 690, 504, 122, 1);
    label(T("Перетащите узор на дорожку. Файл .mid можно бросить сюда.", "Drag the pattern onto a track. Drop a .mid file anywhere here."), 50, 790, 496);
}

// The mods unit: raw aluminium with embossed label tape, as if somebody at the factory radio club had added it.
struct ModText { const char *ru, *en, *noteRu, *noteEn, *k1ru, *k1en, *k2ru, *k2en; };
static const ModText kModText[8] = {
    {"ТАКТ ШУМА", "NOISE CLOCK", "Шумовая микросхема тормозит: шум крошится в цифровой песок.", "Slows the noise chip until snares crumble into digital grit.", "МЕДЛЕННЕЕ", "SLOWER", nullptr, nullptr},
    {"СТРОЙ МЕТАЛЛА", "METAL TUNING", "Десять генераторов тарелки: от гонга до сломанного радио.", "Retunes the ten metal oscillators, from gong to broken radio.", "ВЫСОТА", "PITCH", "РАЗБРОС", "SPREAD"},
    {"ДОЛГИЙ СПАД", "LONG DECAY", "Огибающая до 16 раз длиннее. Бочка гудит.", "Rings up to 16 times longer. The bass drum booms.", "ДЛИННЕЕ", "LONGER", nullptr, nullptr},
    {"СЫРОЙ ТРЕУГОЛЬНИК", "RAW TRIANGLE", "В обход синусного каскада: треугольник, дальше почти квадрат.", "Skips the sine shaper: raw triangle, then nearly square.", "ЖЁСТЧЕ", "HARDER", nullptr, nullptr},
    {"КРИК ФИЛЬТРА", "SCREAMING FILTER", "Фильтр шума звенит и воет сам. Нужен шум в БАЛАНСЕ.", "The noise filter rings, then howls. Turn BALANCE to noise.", "КРИК", "SCREAM", "ГЛУБИНА", "DEPTH"},
    {"ПЕРЕКРЁСТ", "CROSS-MOD", "Каждый барабан гнёт высоту соседа слева.", "Each drum bends the pitch of the one to its left.", "СИЛЬНЕЕ", "AMOUNT", nullptr, nullptr},
    {"УМИРАЮЩИЙ БЛОК ПИТАНИЯ", "DYING POWER SUPPLY", "Удары сажают напряжение: всё проседает и дрожит.", "Hits drag the voltage down: everything droops and wobbles.", "ПРОСАДКА", "SAG", nullptr, nullptr},
    {"ПЕРЕГРУЗ ВЫХОДА", "OUTPUT OVERDRIVE", "Выходные усилители упираются в питание.", "Pushes the output amplifiers into their rails.", "УСИЛЕНИЕ", "GAIN", nullptr, nullptr},
};
static Rectangle<int> modCell(int i) { return {kBx + 26 + (i % 2) * 276, kTopY + 66 + (i / 2) * 176, 268, 168}; }

void Artwork::mods(Graphics& g) {
    const bool en = proc.english; auto T = [en](const char* ru, const char* e) { return U(en ? e : ru); };
    g.setColour(Colour(0xff2b2620)); g.fillRect(kBx, 0, kBoxW, kH);
    for (int i = 0; i < 40; ++i) { g.setColour(juce::Colours::black.withAlpha(.05f + .05f * (float)(i % 3))); g.fillRect(kBx, i * 23 + (i * 7) % 11, kBoxW, 2 + i % 4); }
    const Rectangle<int> face(kBx + 6, kTopY, kBoxW - 14, kH - kTopY - 8);
    g.setColour(juce::Colours::black.withAlpha(.6f)); g.fillRect(face.translated(0, 5));
    g.setGradientFill(juce::ColourGradient(Colour(0xffc4c5bf), (float)face.getX(), 0, Colour(0xff9fa19b), (float)face.getRight(), (float)kH, false)); g.fillRect(face);
    juce::Random rnd(1986); for (int i = 0; i < 900; ++i) { g.setColour((rnd.nextBool() ? juce::Colours::white : juce::Colours::black).withAlpha(rnd.nextFloat() * .09f)); const float x = (float)face.getX() + rnd.nextFloat() * (float)face.getWidth(); g.drawHorizontalLine(face.getY() + rnd.nextInt(face.getHeight()), x, juce::jmin((float)face.getRight(), x + 40 + rnd.nextFloat() * 260)); }
    g.setColour(Colour(0xff5d5f59)); g.drawRect(face, 2);
    for (int x : {kBx + 22, kBx + kBoxW - 24}) for (int y : {kTopY + 18, kH - 26}) screw(g, (float)x, (float)y, (float)(x * 7 + y) * .29f);
    auto tape = [&](Rectangle<int> r, const juce::String& s, float size, Colour c) { g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillRect(r.translated(1, 2)); g.setColour(c); g.fillRect(r); g.setColour(juce::Colours::white.withAlpha(.18f)); g.fillRect(r.withHeight(2)); g.setColour(Colour(0xfff6f2e6)); g.setFont(head(size)); g.drawFittedText(s, r.reduced(6, 0), Justification::centred, 1, .7f); };
    tape({kBx + 48, kTopY + 14, 320, 36}, T("БЛОК ДОРАБОТОК", "MODIFICATIONS"), 20.f, kRed.darker(.15f));
    for (int i = 0; i < 8; ++i) {
        const auto c = modCell(i); auto& t = kModText[i];
        g.setColour(juce::Colours::black.withAlpha(.5f)); g.drawRect(c, 1); g.setColour(juce::Colours::white.withAlpha(.35f)); g.drawRect(c.translated(1, 1), 1);
        tape({c.getX() + 10, c.getY() + 10, 226, 24}, T(t.ru, t.en), 13.5f, i % 3 == 0 ? Colour(0xff1f3f63) : i % 3 == 1 ? Colour(0xff1c1c1b) : kGreen.darker(.2f));
        g.setColour(kBlack); g.setFont(body(10.5f)); g.drawFittedText(T(t.noteRu, t.noteEn), c.getX() + 10, c.getY() + 38, 248, 28, Justification::topLeft, 2, .85f);
        g.setFont(body(10.f)); g.drawText(T("ВКЛ", "ON"), c.getX() + 12, c.getY() + 82, 28, 12, Justification::centredRight); g.drawText(T("ВЫКЛ", "OFF"), c.getX() + 2, c.getY() + 128, 38, 12, Justification::centredRight);
        const bool two = t.k2ru; g.drawFittedText(T(t.k1ru, t.k1en), c.getX() + (two ? 92 : 132), c.getY() + 146, 80, 14, Justification::centred, 1, .8f); if (two) g.drawFittedText(T(t.k2ru, t.k2en), c.getX() + 176, c.getY() + 146, 80, 14, Justification::centred, 1, .8f);
    }
    g.setColour(kBlack); g.setFont(body(11.f)); g.drawFittedText(T("Всё выключено: заводская схема без изменений.", "Everything off: the stock circuit, untouched."), kBx + 40, kTopY + 780, 520, 16, Justification::centred, 1);
}

// ---- Step grid ----------------------------------------------------------------------------------------------------------------
int Grid::rowAt(int l) { static constexpr int order[rk::kRows] = {rk::rCymbal, rk::rOpen, rk::rClosed, rk::rSmall, rk::rMid, rk::rBig, rk::rSnare, rk::rKick}; return juce::isPositiveAndBelow(l, (int)rk::kRows) ? order[l] : -1; }

void Grid::paint(Graphics& g) {
    static const char* ru[rk::kRows] = {"МАЛЫЙ БАРАБАН", "МАЛЫЙ ТОМ", "СРЕДНИЙ ТОМ", "БОЛЬШОЙ ТОМ", "БОЛЬШОЙ БАРАБАН", "ТАРЕЛКА", "ХАЙ-ХЭТ ЗАКР", "ХАЙ-ХЭТ ОТКР"};
    static const char* en[rk::kRows] = {"SNARE DRUM", "SMALL TOM", "MIDDLE TOM", "BIG TOM", "BASS DRUM", "CYMBAL", "HI-HAT CLOSED", "HI-HAT OPEN"};
    auto& p = proc.bank[(size_t)proc.slot.load()]; const int len = p.steps(), group = p.rate == 1 || p.rate == 3 ? 3 : p.rate == 0 ? 2 : 4;
    for (int s = 0; s < rk::kSteps; ++s) {
        const Rectangle<int> r(kLabel + s * kCell, 0, kCell, kTop); const bool now = s == playing;
        lampAt(g, Rectangle<float>(6, 6).withCentre({(float)r.getCentreX(), 5.f}), now ? 1.f : 0.f);
        g.setColour(s < len ? kBlack : kBlack.withAlpha(.35f)); g.setFont(body(11.f)); g.drawText(juce::String(s + 1), r.withTrimmedTop(10), Justification::centred);
        if (s == len - 1) { g.fillRect(r.getRight() - 3, 10, 2, kTop - 10); }
    }
    for (int l = 0; l < rk::kRows; ++l) {
        const int row = rowAt(l), y = kTop + l * kRowH;
        g.setColour(kBlack); g.setFont(body(10.5f)); g.drawFittedText(U(proc.english ? en[row] : ru[row]), 0, y, kLabel - 8, kRowH, Justification::centredRight, 2, .8f);
        for (int s = 0; s < rk::kSteps; ++s) {
            auto r = Rectangle<int>(kLabel + s * kCell, y, kCell, kRowH).toFloat().reduced(2.f); const int v = p.vel[(size_t)row][(size_t)s];
            const float alpha = s < len ? 1.f : .3f; const bool strong = (s / group) % 2 == 0;
            const Colour base = strong ? kCream : kGrey;
            g.setColour(juce::Colours::black.withAlpha(alpha)); g.fillRoundedRectangle(r, 3.f); r = r.reduced(1.5f);
            g.setGradientFill(juce::ColourGradient(base.withAlpha(alpha), 0, r.getY(), base.darker(.3f).withAlpha(alpha), 0, r.getBottom(), false)); g.fillRoundedRectangle(r, 2.f);
            if (v) { auto f = r.withTop(r.getBottom() - r.getHeight() * (.12f + .88f * (float)v / 127.f)); g.setColour(kRed.withAlpha(alpha)); g.fillRoundedRectangle(f, 2.f); }
            if (s == playing) { g.setColour((v ? kLamp.brighter(.6f) : juce::Colours::white).withAlpha(v ? .8f : .35f)); g.fillRoundedRectangle(r, 2.f); }
        }
    }
}
void Grid::refresh() { const int q = proc.seqPosition; const int now = q >= 0 && q / rk::kSteps == proc.slot ? q % rk::kSteps : -1; if (now != playing) { playing = now; repaint(); } }
std::vector<learn::Spot> Grid::spots() const {
    std::vector<learn::Spot> v; v.push_back({{kLabel, 0, rk::kSteps * kCell, kTop}, {"@length"}});
    for (int l = 0; l < rk::kRows; ++l) { const int row = rowAt(l), y = kTop + l * kRowH; v.push_back({{0, y, kLabel, kRowH}, {"@hit" + juce::String(juce::jmin(row, (int)rk::HiHat))}}); for (int s = 0; s < rk::kSteps; ++s) v.push_back({{kLabel + s * kCell, y, kCell, kRowH}, {"@step" + juce::String(row) + "_" + juce::String(s)}}); } return v;
}
void Grid::mouseDown(const juce::MouseEvent& e) {
    if (e.mods.isPopupMenu()) { mode = None; return; }
    mode = None; auto& p = proc.bank[(size_t)proc.slot.load()];
    line = e.y < kTop ? -1 : (e.y - kTop) / kRowH; step = e.x < kLabel ? -1 : juce::jlimit(0, rk::kSteps - 1, (e.x - kLabel) / kCell);
    if (line < 0) { if (step >= 0) { p.length = step + 1; repaint(); } return; }
    const int row = rowAt(line); if (row < 0) return;
    if (step < 0) { proc.strike(juce::jmin(row, (int)rk::HiHat)); return; }
    auto& v = p.vel[(size_t)row][(size_t)step]; startVel = v; if (!startVel) v = 104;
    mode = Undecided; repaint();
}
void Grid::mouseDrag(const juce::MouseEvent& e) {
    if (mode == None) return;
    auto& p = proc.bank[(size_t)proc.slot.load()]; auto& row = p.vel[(size_t)rowAt(line)];
    const int dx = std::abs(e.getDistanceFromDragStartX()), dy = std::abs(e.getDistanceFromDragStartY());
    if (mode == Undecided && (dx > 9 || dy > 6)) mode = dy > dx ? Velocity : Paint;
    if (mode == Velocity) { const int v = juce::jlimit(1, 127, (startVel ? startVel : 104) - e.getDistanceFromDragStartY()); row[(size_t)step] = (uint8_t)v; if (say) say(U(proc.english ? "VELOCITY " : "СИЛА ") + juce::String(v)); }
    if (mode == Paint) { const int to = juce::jlimit(0, rk::kSteps - 1, (e.x - kLabel) / kCell); for (int s = juce::jmin(step, to); s <= juce::jmax(step, to); ++s) { if (startVel) row[(size_t)s] = 0; else if (!row[(size_t)s]) row[(size_t)s] = 104; } }
    repaint();
}
void Grid::mouseUp(const juce::MouseEvent&) { if (mode == Undecided && startVel) { proc.bank[(size_t)proc.slot.load()].vel[(size_t)rowAt(line)][(size_t)step] = 0; repaint(); } mode = None; }

// ---- Drag the pattern out as a MIDI clip -----------------------------------------------------------------------------------------
void MidiChip::paint(Graphics& g) {
    auto r = getLocalBounds().toFloat().reduced(1.f); g.setColour(juce::Colours::black); g.fillRoundedRectangle(r, 4.f); r = r.reduced(1.5f);
    const Colour c = dragging ? kOrange.brighter(.4f) : kOrange; g.setGradientFill(juce::ColourGradient(c.brighter(.2f), 0, 0, c.darker(.3f), 0, r.getBottom(), false)); g.fillRoundedRectangle(r, 3.f);
    g.setColour(kBlack); for (int i = 0; i < 3; ++i) for (int j = 0; j < 2; ++j) g.fillEllipse(r.getX() + 10 + (float)j * 7, r.getCentreY() - 10 + (float)i * 8, 4, 4);
    g.setFont(head(15.f)); g.drawFittedText(U(proc.english ? "DRAG MIDI" : "ТЯНИ MIDI"), getLocalBounds().withTrimmedLeft(28), Justification::centred, 1);
}
void MidiChip::mouseDrag(const juce::MouseEvent& e) {
    if (dragging || e.getDistanceFromDragStart() < 5) return;
    auto dir = juce::File::getSpecialLocation(juce::File::tempDirectory).getChildFile("Kachkanar"); dir.createDirectory();
    const int n = proc.chainCount(); juce::String name = "Kachkanar pattern "; name << juce::String::charToString((juce::juce_wchar)('A' + proc.chainFirst())); if (n > 1) name << "-" << juce::String::charToString((juce::juce_wchar)('A' + n - 1));
    const auto f = dir.getChildFile(name + ".mid"); f.deleteFile();
    { juce::FileOutputStream out(f); if (!out.openedOk() || !proc.exportMidi().writeTo(out)) { if (say) say(U(proc.english ? "COULD NOT WRITE THE MIDI FILE" : "ФАЙЛ НЕ ЗАПИСАН")); return; } }
    dragging = true; repaint();
    juce::Component::SafePointer<MidiChip> self(this);
    juce::DragAndDropContainer::performExternalDragDropOfFiles({f.getFullPathName()}, false, this, [self] { if (self) { self->dragging = false; self->repaint(); } });
}

// ---- The whole face -----------------------------------------------------------------------------------------------------------------
juce::String Panel::T(const char* ru, const char* en) const { return U(proc.english ? en : ru); }
void Panel::addKey(Key& k, Rectangle<int> r, KeyStyle s, std::function<void()> f) { k.style = s; k.setBounds(r); k.onClick = [this, f] { f(); refresh(); }; k.setMouseClickGrabsKeyboardFocus(false); addAndMakeVisible(k); }

Panel::Panel(RoktonProcessor& p) : proc(p), art(p), grid(p), chip(p) {
    setLookAndFeel(&look); addAndMakeVisible(art);
    auto knob = [&](const juce::String& id, int cx, int cy, Cap c, int size = kKnob) { auto* k = knobs.add(new Knob); k->attach(proc, id, c); k->setBounds(Rectangle<int>(size, size).withCentre({cx, kTopY + cy})); k->setPopupDisplayEnabled(true, true, this); k->setMouseClickGrabsKeyboardFocus(false); k->setComponentID(id); addAndMakeVisible(k); links.add(*k, {id}); };
    static const char* ids[8] = {"sens", "tone", "dur", "range", "bal", "filt", "acc", "vol"};
    for (int c = 0; c < 5; ++c) for (int k = 0; k < 8; ++k) knob(juce::String(kDrumIds[c]) + "_" + ids[k], kCol[c], kRow[k], k == 0 ? Cap::Cream : k == 7 ? Cap::Red : Cap::Green);
    knob("cy_sens", kCol[5], kRow[0], Cap::Cream); knob("cy_dur", kCol[5], kRow[1], Cap::Green); knob("cy_vol", kCol[5], kRow[2], Cap::Red);
    knob("hh_sens", kCol[5], 366, Cap::Cream); knob("hh_v1", kCol[5], kRow[6], Cap::Red); knob("hh_v2", kCol[5], kRow[7], Cap::Red);
    knob("master", 906, 616, Cap::Red); knob("phones", 906, 682, Cap::Red); knob("tempo", 192, 686, Cap::Cream, 48); knob("rvol", 256, 686, Cap::Red, 48);
    knob("swing", kBx + 523, 200, Cap::Green, 48); knobs.getLast()->darkTicks = true;

    auto channel = [this](int v) { return [this, v] { if (proc.get("mode") > .5f || v >= 5) toggle("auto" + juce::String(v)); else toggle(juce::String(kDrumIds[v]) + "_syn"); }; };
    auto at = [](int cx, int cy, int w = 32, int h = 30) { return Rectangle<int>(w, h).withCentre({cx, kTopY + cy}); };
    for (int c = 0; c < 5; ++c) addKey(drumKey[(size_t)c], at(kCol[c], kKeyY), KeyStyle::Black, channel(c));
    addKey(hatKey, at(kCol[5], kKeyY), KeyStyle::Black, channel(rk::HiHat)); addKey(cymKey, at(kCol[5], 618), KeyStyle::Black, channel(rk::Cymbal));
    addKey(synthKey, at(kCol[5], 692), KeyStyle::Black, [this] { toggle("synth_on"); }); addKey(outKey, at(906, 554), KeyStyle::Red, [this] { toggle("out_on"); });
    addKey(modeKey, at(82, 692, 34, 34), KeyStyle::Ivory, [this] { toggle("mode"); }); addKey(runKey, at(136, 692, 34, 34), KeyStyle::Ivory, [this] { toggle("run"); });
    auto pick = [this](int row, int col) { const int now = juce::roundToInt(proc.get("rhythm")); proc.setParam("rhythm", (float)((row < 0 ? now / 4 : row) * 4 + (col < 0 ? now % 4 : col))); };
    for (int i = 0; i < 4; ++i) { addKey(rowKey[(size_t)i], at(333, 616 + i * 37, 28, 28), KeyStyle::Ivory, [pick, i] { pick(i, -1); }); addKey(colKey[(size_t)i], at(392 + i * 83, 778, 30, 30), KeyStyle::Ivory, [pick, i] { pick(-1, i); }); }
    for (int v = 0; v < 7; ++v) { auto& b = pads[(size_t)v]; b.setBounds(padArea(v)); b.setAlpha(0.f); b.setMouseCursor(juce::MouseCursor::PointingHandCursor); b.setTriggeredOnMouseDown(true); b.setMouseClickGrabsKeyboardFocus(false); b.onClick = [this, v] { proc.strike(v); }; addAndMakeVisible(b); }

    for (int c = 0; c < 5; ++c) links.add(drumKey[(size_t)c], [this, c] { const juce::String a = juce::String(kDrumIds[c]) + "_syn", b = "auto" + juce::String(c); return std::vector<learn::Spot>{{drumKey[(size_t)c].getLocalBounds(), proc.get("mode") > .5f ? juce::StringArray{b, a} : juce::StringArray{a, b}}}; });
    links.add(hatKey, {"auto" + juce::String((int)rk::HiHat)}); links.add(cymKey, {"auto" + juce::String((int)rk::Cymbal)}); links.add(synthKey, {"synth_on"}); links.add(outKey, {"out_on"}); links.add(modeKey, {"mode"}); links.add(runKey, {"run"});
    for (int i = 0; i < 4; ++i) { const juce::String n(i); links.add(rowKey[(size_t)i], {"@row" + n, "rhythm"}); links.add(colKey[(size_t)i], {"@col" + n, "rhythm"}); links.add(slotKey[(size_t)i], {"@slot" + n}); }
    for (int v = 0; v < 7; ++v) links.add(pads[(size_t)v], {"@hit" + juce::String(v)});
    links.add(lang, {"!language"}); links.add(boxKey, {"!sequencer"}); links.add(modsKey, {"!mods"}); links.add(stockKey, {"@stock"}); links.add(kit, {"@sound", "@back", "@next"}); links.add(grid, [this] { return grid.spots(); });
    links.add(chainBox, {"chain"}); links.add(rateBox, {"@rate"}); links.add(playKey, {"seq_run"}); links.add(syncKey, {"sync"}); links.add(copyKey, {"!copy"}); links.add(clearKey, {"!clear"}); links.add(undoKey, {"!undo"});
    lang.lamp = false;
    addKey(lang, {596, 8, 84, 28}, KeyStyle::Grey, [this] { proc.english = !proc.english; language(); });
    auto show = [this](int u) { proc.unit = proc.unit == u ? (int)RoktonProcessor::NoUnit : u; if (onUnit) onUnit(); };
    addKey(boxKey, {686, 8, 124, 28}, KeyStyle::Grey, [show] { show(RoktonProcessor::SequencerUnit); });
    addKey(modsKey, {816, 8, 100, 28}, KeyStyle::Grey, [show] { show(RoktonProcessor::ModsUnit); });
    for (int i = 0; i < 8; ++i) {
        const auto c = modCell(i); auto& sw = modSwitch[(size_t)i]; const bool two = kMods[i].knob[1].id != nullptr;
        sw.setBounds(c.getX() + 42, c.getY() + 78, 44, 66); sw.setTitle(kMods[i].name); sw.setMouseClickGrabsKeyboardFocus(false); addAndMakeVisible(sw); links.add(sw, {juce::String(kMods[i].id) + "_on"}); sw.onStateChange = [this, c] { repaint(c); };
        modAtt.add(new juce::AudioProcessorValueTreeState::ButtonAttachment(proc.apvts, juce::String(kMods[i].id) + "_on", sw));
        for (int k = 0; k < (two ? 2 : 1); ++k) { auto* q = modKnobs.add(new Knob); q->darkTicks = true; q->attach(proc, kMods[i].knob[k].id, k ? Cap::Cream : Cap::Red); q->setBounds(Rectangle<int>(64, 64).withCentre({c.getX() + (two ? 132 + k * 84 : 172), c.getY() + 110})); q->setPopupDisplayEnabled(true, true, this); q->setMouseClickGrabsKeyboardFocus(false); addAndMakeVisible(q); links.add(*q, {kMods[i].knob[k].id}); }
    }
    stockKey.lamp = false; addKey(stockKey, {kBx + 392, kTopY + 14, 160, 36}, KeyStyle::Ivory, [this] { for (auto& m : kMods) proc.setParam(juce::String(m.id) + "_on", 0); });
    kit.setBounds(300, 8, 280, 28); kit.onChange = [this] { if (kit.getSelectedId() > 0) proc.setCurrentProgram(kit.getSelectedId() - 1); }; addAndMakeVisible(kit);

    // the sequencer box
    grid.setBounds(kBx + 10, kTopY + 250, Grid::kLabel + 16 * Grid::kCell + 4, Grid::kTop + 8 * Grid::kRowH + 4); addAndMakeVisible(grid);
    grid.say = chip.say = [this](juce::String s) { say(s); };
    for (int i = 0; i < 4; ++i) { slotKey[(size_t)i].lamp = true; addKey(slotKey[(size_t)i], {kBx + 28 + i * 46, kTopY + 180, 44, 34}, KeyStyle::Ivory, [this, i] { proc.slot = i; grid.repaint(); }); }
    chainBox.setBounds(kBx + 222, kTopY + 182, 126, 30); addAndMakeVisible(chainBox); rateBox.setBounds(kBx + 358, kTopY + 182, 110, 30); addAndMakeVisible(rateBox);
    rateBox.addItemList({"1/8", "1/8 T", "1/16", "1/16 T", "1/32"}, 1); rateBox.onChange = [this] { if (rateBox.getSelectedId() > 0) { proc.bank[(size_t)proc.slot.load()].rate = rateBox.getSelectedId() - 1; grid.repaint(); } };
    addKey(playKey, {kBx + 28, kTopY + 622, 116, 54}, KeyStyle::Red, [this] { toggle("seq_run"); });
    addKey(syncKey, {kBx + 152, kTopY + 622, 126, 54}, KeyStyle::Black, [this] { toggle("sync"); });
    copyKey.lamp = clearKey.lamp = undoKey.lamp = false;
    addKey(copyKey, {kBx + 286, kTopY + 622, 126, 54}, KeyStyle::Ivory, [this] { remember(); const int n = proc.copyRhythm(); auto& r = rk::rhythms()[(size_t)juce::roundToInt(proc.get("rhythm"))]; say(U(proc.english ? r.en : r.ru) + ": " + T("ПАТТЕРНОВ ", "PATTERNS ") + juce::String(n)); });
    addKey(clearKey, {kBx + 420, kTopY + 622, 72, 54}, KeyStyle::Grey, [this] { remember(); proc.bank[(size_t)proc.slot.load()].clear(); say(T("ПАТТЕРН СТЁРТ", "PATTERN CLEARED")); });
    addKey(undoKey, {kBx + 498, kTopY + 622, 72, 54}, KeyStyle::Grey, [this] { if (undo) { auto old = std::move(undo); remember(); for (size_t i = 0; i < rk::kSlots; ++i) { auto& b = proc.bank[i]; b.length = old->len[i]; b.rate = old->rate[i]; for (size_t k = 0; k < old->v[i].size(); ++k) b.vel[k / rk::kSteps][k % rk::kSteps] = old->v[i][k]; } proc.slot = old->slot; proc.setParam("chain", (float)old->chain); say(T("ОТМЕНЕНО", "UNDONE")); } });
    chip.setBounds(kBx + 190, kTopY + 702, 216, 76); addAndMakeVisible(chip);
    language(); showBox(); timerCallback(); startTimerHz(30);
}
Panel::~Panel() { setLookAndFeel(nullptr); }

void Panel::remember() {
    undo = std::make_unique<Snapshot>();
    for (size_t i = 0; i < rk::kSlots; ++i) { auto& b = proc.bank[i]; undo->len[i] = b.length; undo->rate[i] = b.rate; for (size_t k = 0; k < undo->v[i].size(); ++k) undo->v[i][k] = b.vel[k / rk::kSteps][k % rk::kSteps]; }
    undo->slot = proc.slot; undo->chain = proc.chainCount() - 1;
}

void Panel::showBox() {
    shownUnit = proc.unit; const bool on = shownUnit == RoktonProcessor::SequencerUnit, hack = shownUnit == RoktonProcessor::ModsUnit; setSize(width(), kH); art.repaint(); art.setBounds(0, 0, width(), kH);
    for (juce::Component* c : std::initializer_list<juce::Component*>{&grid, &chip, &playKey, &syncKey, &copyKey, &clearKey, &undoKey, &rateBox, &chainBox}) c->setVisible(on);
    for (auto& k : slotKey) k.setVisible(on);
    if (auto* k = findChildWithID("swing")) k->setVisible(on);
    for (auto& m : modSwitch) m.setVisible(hack);
    for (auto* k : modKnobs) k->setVisible(hack);
    stockKey.setVisible(hack);
    refresh(); repaint();
}

void Panel::language() {
    const bool en = shownEnglish = proc.english; art.repaint(); grid.repaint(); chip.repaint();
    lang.text = en ? U("РУССКИЙ") : U("ENGLISH"); playKey.text = T("ПУСК\nСТОП", "START\nSTOP"); syncKey.text = T("ТЕМП\nХОСТА", "HOST\nTEMPO"); copyKey.text = T("РИТМ АВТОРИТМА\nВ СЕТКУ", "COPY FACTORY\nRHYTHM"); clearKey.text = T("СТЕРЕТЬ", "CLEAR"); undoKey.text = T("ОТМЕНА", "UNDO"); boxKey.text = T("СЕКВЕНСОР", "SEQUENCER"); modsKey.text = T("ДОРАБОТКИ", "MODS"); stockKey.text = T("ВСЁ ВЫКЛЮЧИТЬ", "ALL OFF");
    for (int m = 0, q = 0; m < 8; ++m) { const auto tip = T(kModText[m].noteRu, kModText[m].noteEn); modSwitch[(size_t)m].setTooltip(tip); for (auto& k : kMods[m].knob) if (k.id) modKnobs[q++]->setTooltip(tip); }
    modsKey.setTooltip(T("Доработки схемы. Лампа горит, когда хоть одна включена.", "Circuit mods. The lamp is lit while any of them is on.")); boxKey.setTooltip(T("Показать или убрать секвенсор.", "Show or hide the sequencer."));
    kit.clear(juce::dontSendNotification); int i = 1; for (auto& k : kits()) kit.addItem(U(en ? k.en : k.ru), i++); kit.setSelectedId(proc.getCurrentProgram() + 1, juce::dontSendNotification);
    chainAtt.reset(); chainBox.clear(juce::dontSendNotification); chainBox.addItemList(en ? juce::StringArray{"This pattern", "A, B", "A, B, C", "A, B, C, D"} : juce::StringArray{U("Этот паттерн"), U("А, Б"), U("А, Б, В"), U("А, Б, В, Г")}, 1);
    chainAtt = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment>(proc.apvts, "chain", chainBox);
    static const char* ru4[4] = {"А", "Б", "В", "Г"}; static const char* en4[4] = {"A", "B", "C", "D"}; for (size_t k = 0; k < 4; ++k) { slotKey[k].text = U(en ? en4[k] : ru4[k]); slotKey[k].setTitle(juce::String("Pattern ") + en4[k]); }
    // help
    static const char* tr[8] = {"Чувствительность. Влево: громкость следует за силой удара. Вправо: все удары одинаковы.", "Высота тона.", "Длительность затухания.", "Сколько тон проходит за удар. Посередине: стоит на месте. Вправо: падает сверху. Влево: поднимается снизу.", "Баланс тона и шума.", "Фильтр шума. Вправо: темнее. На самом краю шум гаснет.", "Короткий всплеск шума в начале удара.", "Громкость."};
    static const char* te[8] = {"Sensitivity. Left: follows how hard you hit. Right: every hit is the same.", "Pitch.", "How long the drum rings.", "How far the pitch moves in each hit. Centre: still. Right: falls from above. Left: rises from below.", "Balance between tone and noise.", "Noise filter. Clockwise is darker, and the noise dies at the very end.", "A short burst of noise at the start of the hit.", "Volume."};
    for (int k = 0; k < 40; ++k) knobs[k]->setTooltip(T(tr[k % 8], te[k % 8]));
    const std::pair<const char*, const char*> rest[] = {{tr[0], te[0]}, {"Длительность звона.", "How long the cymbal rings."}, {tr[7], te[7]}, {tr[0], te[0]}, {"Громкость удара педалью.", "Level of the pedal chick."}, {tr[7], te[7]}, {"Общая громкость.", "Master volume."}, {"Громкость телефонов (отдельный выход Phones).", "Headphones volume (on the separate Phones output)."}, {"Темп, когда темп хоста не используется.", "Tempo, used when HOST TEMPO is off or no host is present."}, {"Громкость авторитма: сила ударов на всех каналах.", "Autorhythm volume: how hard it strikes every channel."}, {"Задержка каждого второго шага.", "Delays every second step."}};
    for (int k = 0; k < 11; ++k) knobs[40 + k]->setTooltip(T(rest[k].first, rest[k].second));
    const auto ch = T("РЕЖИМ выключен: ручки (горит) или заводской звук. РЕЖИМ включён: канал подключён к авторитму.", "MODE off: this column's knobs (lit) or the factory preset sound. MODE on: connects the channel to the autorhythm.");
    for (auto& k : drumKey) { k.setTooltip(ch); k.setTitle("Channel button"); } const auto au = T("Подключить к авторитму.", "Connect to the autorhythm."); hatKey.setTooltip(au); cymKey.setTooltip(au);
    synthKey.setTooltip(T("Включить ручки синтеза. Выключено: все барабаны играют заводскими звуками.", "Turns the synthesis knobs on. Off: every drum plays its factory preset sound.")); outKey.setTooltip(T("Включить главный выход.", "Main output on. The Phones output always works."));
    modeKey.setTooltip(T("Что показывают кнопки каналов: синтез или авторитм.", "What the channel buttons do: synthesis or autorhythm.")); runKey.setTooltip(T("Пуск авторитма.", "Start or stop the autorhythm."));
    for (auto& k : rowKey) k.setTooltip(T("Ряд ритмов.", "Rhythm row."));
    for (auto& k : colKey) k.setTooltip(T("Столбец ритмов.", "Rhythm column."));
    for (auto& b : pads) b.setTooltip(T("Нажмите, чтобы ударить.", "Click to play this drum."));
    copyKey.setTooltip(T("Переписать выбранный ритм в секвенсор.", "Copies the selected factory rhythm onto the grid, ready to edit.")); syncKey.setTooltip(T("Следовать темпу и положению хоста.", "Follows the host's tempo and song position."));
    chip.setTooltip(T("Перетащите на MIDI-дорожку.", "Drag onto a MIDI track to make a clip of the pattern, or of the whole chain."));
    kit.setTooltip(T("Наборы положений ручек.", "Sets of knob positions made for this plugin."));
    refresh(); repaint();
}

void Panel::refresh() {
    const bool mode = proc.get("mode") > .5f, so = proc.get("synth_on") > .5f;
    for (int c = 0; c < 5; ++c) drumKey[(size_t)c].setLit(mode ? proc.get("auto" + juce::String(c)) > .5f : so && proc.get(juce::String(kDrumIds[c]) + "_syn") > .5f);
    cymKey.setLit(proc.get("auto5") > .5f); hatKey.setLit(proc.get("auto6") > .5f); synthKey.setLit(so); outKey.setLit(proc.get("out_on") > .5f); modeKey.setLit(mode); runKey.setLit(proc.get("run") > .5f);
    const int r = juce::roundToInt(proc.get("rhythm")); for (int i = 0; i < 4; ++i) { rowKey[(size_t)i].setLit(r / 4 == i); colKey[(size_t)i].setLit(r % 4 == i); }
    modsKey.setLit(proc.anyMod()); boxKey.setLit(proc.get("seq_run") > .5f); playKey.setLit(proc.get("seq_run") > .5f); syncKey.setLit(proc.get("sync") > .5f);
    const int q = proc.seqPosition, s = q >= 0 ? q / rk::kSteps : proc.slot.load(); for (int i = 0; i < 4; ++i) { slotKey[(size_t)i].setLit(i == s); if (slotKey[(size_t)i].style != (i == proc.slot ? KeyStyle::Orange : KeyStyle::Ivory)) { slotKey[(size_t)i].style = i == proc.slot ? KeyStyle::Orange : KeyStyle::Ivory; slotKey[(size_t)i].repaint(); } }
    const int rate = proc.bank[(size_t)proc.slot.load()].rate + 1; if (rateBox.getSelectedId() != rate && !rateBox.isPopupActive()) { rateBox.setSelectedId(rate, juce::dontSendNotification); grid.repaint(); }
}

void Panel::timerCallback() {
    if (shownEnglish != proc.english) language();
    if (shownUnit != proc.unit && onUnit) onUnit();
    refresh(); grid.refresh();
    if (kit.getSelectedId() != proc.getCurrentProgram() + 1 && !kit.isPopupActive()) kit.setSelectedId(proc.getCurrentProgram() + 1, juce::dontSendNotification);
    for (int v = 0; v < rk::kVoices; ++v) { const auto i = (size_t)v; const int n = proc.hits[i]; const float g = n != seen[i] ? 1.f : glow[i] < .03f ? 0.f : glow[i] * .8f; seen[i] = n; if (g != glow[i]) { glow[i] = g; repaint(padArea(v).expanded(12)); } }
    const int b = proc.beats; const bool playing = proc.rhythmPlaying || proc.seqPlaying; const float t = playing && (b != lastBeat || !wasPlaying) ? 1.f : tempoLamp < .03f ? 0.f : tempoLamp * .8f; lastBeat = b; wasPlaying = playing;
    if (t != tempoLamp) { tempoLamp = t; repaint(200, kTopY + 594, 40, 40); }
    if (messageTicks > 0 && --messageTicks == 0) message.clear();
    const int q = proc.seqPosition, s = q >= 0 ? q / rk::kSteps : proc.slot.load(); auto& p = proc.bank[(size_t)s];
    const auto a = T("ПАТТЕРН ", "PATTERN ") + slotKey[(size_t)s].text + "   " + T("ШАГ ", "STEP ") + (q >= 0 ? juce::String(q % rk::kSteps + 1).paddedLeft('0', 2) : juce::String("--")) + "/" + juce::String(p.steps()).paddedLeft('0', 2) + "   " + juce::String(proc.bpmNow.load(), 1);
    const bool waiting = proc.get("seq_run") > .5f && !proc.seqPlaying;
    const auto c = message.isNotEmpty() ? message : waiting ? T("ЖДУ ПУСКА ХОСТА", "WAITING FOR THE HOST TO PLAY") : proc.seqPlaying ? T("РАБОТАЕТ", "RUNNING") : T("ГОТОВ К РАБОТЕ", "READY TO WORK");
    if (a != line1 || c != line2) { line1 = a; line2 = c; if (proc.unit == RoktonProcessor::SequencerUnit) repaint(kBx + 28, kTopY + 64, 540, 84); }
}

void Panel::paintOverChildren(Graphics& g) {
    for (int v = 0; v < rk::kVoices; ++v) lampAt(g, Rectangle<float>(8, 8).withCentre({(float)padArea(v).getX() + (v < 5 ? -4.f : -14.f), (float)padArea(v).getY() + (v == 6 ? 18.f : 22.f)}), glow[(size_t)v]);
    lampAt(g, {214.f, (float)kTopY + 603.f, 11.f, 11.f}, tempoLamp);
    if (proc.unit == RoktonProcessor::ModsUnit) for (int i = 0; i < 8; ++i) { const auto c = modCell(i); lampAt(g, {(float)c.getRight() - 24.f, (float)c.getY() + 15.f, 13.f, 13.f}, modSwitch[(size_t)i].getToggleState() ? 1.f : 0.f); }
    if (proc.unit == RoktonProcessor::SequencerUnit) {
        Rectangle<int> d(kBx + 44, kTopY + 72, 508, 68); g.setColour(kVfd.withAlpha(.08f)); g.fillRect(d.expanded(8, 0));
        g.setColour(kVfd); g.setFont(head(25.f)); g.drawFittedText(line1, d.removeFromTop(40), Justification::centredLeft, 1, .8f); g.setFont(head(15.f)); g.setColour(kVfd.withAlpha(.8f)); g.drawFittedText(line2, d, Justification::centredLeft, 1, .8f);
    }
    if (dropping) { g.setColour(kOrange.withAlpha(.35f)); g.fillAll(); g.setColour(juce::Colours::white); g.setFont(head(34.f)); g.drawText(T("БРОСАЙ СЮДА", "DROP IT HERE"), getLocalBounds(), Justification::centred); }
}

void Panel::dropped(const juce::File& f) {
    juce::FileInputStream in(f); juce::MidiFile m; remember();
    const int n = in.openedOk() && m.readFrom(in) ? proc.importMidi(m) : 0;
    say(n ? T("ПРИНЯТО. ПАТТЕРНОВ: ", "LOADED. PATTERNS: ") + juce::String(n) : T("В ФАЙЛЕ НЕТ НОТ УДАРНЫХ", "NO DRUM NOTES IN THAT FILE")); if (proc.unit != RoktonProcessor::SequencerUnit) { proc.unit = RoktonProcessor::SequencerUnit; if (onUnit) onUnit(); }
    refresh(); grid.repaint();
}
} // namespace ui

// ---- Window -------------------------------------------------------------------------------------------------------------------------
RoktonEditor::RoktonEditor(RoktonProcessor& p) : AudioProcessorEditor(p), proc(p), panel(p) {
    addAndMakeVisible(panel); tips.setLookAndFeel(&panel.getLookAndFeel());
    panel.onUnit = [this] { const float s = (float)getHeight() / (float)ui::kH; panel.showBox(); fit(s); };
    setResizable(true, true);
    float s = 1.f; if (auto* d = juce::Desktop::getInstance().getDisplays().getPrimaryDisplay()) s = juce::jlimit(.5f, 1.f, juce::jmin((float)d->userArea.getWidth() * .92f / (float)panel.width(), (float)d->userArea.getHeight() * .86f / (float)ui::kH));
    fit(s);
}
void RoktonEditor::fit(float s) {
    const int w = panel.width(); const auto ratio = (double)w / ui::kH; auto* c = getConstrainer();
    c->setFixedAspectRatio(0); setResizeLimits(w * 45 / 100, ui::kH * 45 / 100, w * 2, ui::kH * 2);
    setSize(juce::roundToInt((float)w * s), juce::roundToInt((float)ui::kH * s)); c->setFixedAspectRatio(ratio); resized();
}
void RoktonEditor::resized() { panel.setTransform(juce::AffineTransform::scale((float)getWidth() / (float)panel.width())); }
bool RoktonEditor::isInterestedInFileDrag(const juce::StringArray& f) { return f.size() > 0 && juce::File(f[0]).hasFileExtension("mid;midi"); }
void RoktonEditor::filesDropped(const juce::StringArray& f, int, int) { panel.dropping = false; panel.repaint(); if (f.size() > 0) panel.dropped(juce::File(f[0])); }
