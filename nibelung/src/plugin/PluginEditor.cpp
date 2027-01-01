#include "PluginEditor.h"
#include "BinaryData.h"

namespace {
using juce::Colour; using juce::Graphics; using juce::Justification; using juce::Path; using juce::Rectangle; using juce::String; using juce::ColourGradient; using Pt = juce::Point<float>;
const Colour kDeep { 0xff12100f }, kRiver { 0xff2b2522 }, kGold { 0xffe6b84e }, kGoldDark { 0xff7d5a1c }, kCream { 0xfff5ead0 }, kDim { 0xffb8aa98 }, kInk { 0xff0b0807 }, kSteel { 0xffc4c6c6 }, kGarnet { 0xffa31432 }, kTurquoise { 0xff3fc0ae };      // iron, gold, silver, garnet, turquoise
const Colour kRingColour[nib::kRings] = { Colour(0xffd98a55), Colour(0xffe8c15a), Colour(0xff6fb6e0), Colour(0xffe86f5c), Colour(0xffb89af0), Colour(0xff8fd06a), Colour(0xfff08fc0), Colour(0xfff2f0e6) };
constexpr float kCx = 640, kCy = 350, kOrbit = 212, kCoin = 46, kPool = 128;
juce::Font font(float h, float track = .03f) { static const auto t = juce::Typeface::createSystemTypefaceFor(BinaryData::MontserratSemiBold_ttf, BinaryData::MontserratSemiBold_ttfSize); return juce::Font(juce::FontOptions(t).withHeight(h)).withExtraKerningFactor(track); }
void text(Graphics& g, const String& s, float cx, float cy, float h, Colour c = kCream, float width = 260, float track = .03f, Justification j = Justification::centred) { g.setColour(c); g.setFont(font(h, track)); const auto r = Rectangle<float>(width, h + 6); g.drawText(s, j == Justification::centred ? r.withCentre({ cx, cy }) : r.withPosition(cx, cy - h / 2 - 3), j, false); }
Rectangle<float> around(Pt p, float r) { return Rectangle<float>(2 * r, 2 * r).withCentre(p); }
Pt coinPlace(int k) { double x, y; nib::ringPlace(k, x, y); return { kCx + kOrbit * (float) x, kCy - kOrbit * (float) y }; }
Colour sourceColour(int s) { if (s >= nib::sRing0 && s < nib::sRing0 + nib::kRings) return kRingColour[s - nib::sRing0]; switch (s) { case nib::sInput: return Colour(0xfff2f0e6); case nib::sSide: return Colour(0xff9fb0b4); case nib::sCar1: return Colour(0xffff9d3c); case nib::sCar2: return Colour(0xff42c9b8); case nib::sLfo: return Colour(0xffc6e04e); case nib::sEnv: return Colour(0xffe2557a); case nib::sBlend: return kGold; default: return Colour(0xff7f9cff); } }
const char* kSourceName[nib::kSources] = { "", "Input", "Sidechain", "Carrier 1", "Carrier 2", "LFO", "Follower", "Telephone out", "Bode out", "VCS 3 out", "ARP 4014 out", "Maestro out", "Analyzer out", "Serge out", "Mooger out", "All rings, blended", "Shifter up", "Shifter down" };
String destName(int d) { if (d < nib::dCar0) return String(nib::kRingName[d]) + " signal"; if (d < nib::dMod1) return String(nib::kRingName[d - nib::dCar0]) + " carrier"; static const char* n[] = { "Carrier 1 modulation", "Carrier 2 modulation", "Spin", "Shifter in", "Return", "Output" }; return n[d - nib::dMod1]; }
int normalOf(int d) { if (d < nib::dCar0) return nib::sInput; if (d < nib::dMod1) return nib::sCar1; static const int n[] = { nib::sLfo, nib::sEnv, nib::sLfo, nib::sInput, nib::sBlend, 0 }; return n[d - nib::dMod1]; }

struct Story { const char *full, *about, *trimA, *tipA, *trimB, *tipB; };
const Story kStory[nib::kRings] = {
    { "The first ring. Frank Cowan, AT&T, 1934", "Four rectifiers between two telephone transformers. The carrier slams them open and shut, so it chops hard and growls.", "KEY BATTERY", "The telegraph key and battery in Cowan's patent: a steady voltage that holds one pair open, so the signal comes through.", "BALANCE", "Moves the middle of the output winding. Off centre, the carrier leaks in." },
    { "Harald Bode's ring for music, 1961", "Germanium diodes kept at low level, where they bend instead of switch. It multiplies, so it is rounder and more like a bell.", "SIGNAL POT", "The balance pot across the signal winding. Off centre, the signal leaks through.", "CARRIER POT", "The balance pot across the carrier winding. Off centre, the carrier leaks through." },
    { "EMS VCS 3, London, 1969", "Four transistors crossed over two, from David Cockerell's VCS 3. Very clean until the signal is loud, then it folds over softly.", "CARRIER NULL", "Off centre, the carrier leaks through.", "SIGNAL NULL", "Off centre, the signal leaks through." },
    { "ARP 4014, from the 2500 and 2600, 1970", "One transistor pair handles the upper half of the carrier, another the lower half. Loud, tight and bright.", "POSITIVE NULL", "Carrier leak on its upper half only. With the other null the opposite way, you hear the carrier's octave.", "NEGATIVE NULL", "Carrier leak on its lower half only." },
    { "Maestro RM-1A by Tom Oberheim, 1971", "Hot preamplifier, a 1495 multiplier, then a transistor that shuts the door when you stop playing.", "CARRIER NULL", "Off centre, the carrier leaks through.", "SIGNAL NULL", "Off centre, the signal leaks through." },
    { "Electro-Harmonix Frequency Analyzer, 1973", "A 741 preamplifier into an AD533 multiplier, dark by nature. Its filter leaves only the growl underneath.", "WHITE TRIM", "Off centre, the signal leaks through. Blue and white are the trimmer colours on the factory drawing.", "BLUE TRIM", "Off centre, the carrier leaks through." },
    { "Serge ring modulator, California, 1970s", "An amplifier steered by the carrier, minus the clean signal. Initial amplitude slides from ring to tremolo.", "X TRIM", "Shifts the amplifier's rest point, so the carrier leaks in.", "Y TRIM", "Tips the balance between the two paths, so the signal leaks in." },
    { "After the moogerfooger MF-102, 1998", "No drawing of this one is public, so it is built from the owner's manual: smooth drive, sweet and polite.", "CARRIER NULL", "Off centre, the carrier leaks through.", "SIGNAL NULL", "Off centre, the signal leaks through." },
};
void arrow(Graphics& g, Pt a, Pt b, float w) { g.drawLine({ a, b }, w); }
void diode(Graphics& g, Pt a, Pt b, int way, Colour c, float size, float thick) {       // points from a to b
    const auto m = (a + b) * .5f; auto d = b - a; d = d / d.getDistanceFromOrigin(); const Pt n(-d.y, d.x); g.setColour(c); if (way == 2) { g.setColour(c.withAlpha(.5f)); arrow(g, a, m - d * size, thick); arrow(g, m + d * size, b, thick); g.drawEllipse(around(m - d * size, 2), 1); g.drawEllipse(around(m + d * size, 2), 1); return; }
    arrow(g, a, b, thick); if (way == 1) d = d * -1.f; Path p; p.addTriangle(m - d * size * .7f + n * size * .75f, m - d * size * .7f - n * size * .75f, m + d * size * .6f); g.fillPath(p); arrow(g, m + d * size * .65f + n * size * .8f, m + d * size * .65f - n * size * .8f, thick * 1.3f);
}
void coil(Graphics& g, float x, float y0, float y1, bool left, float t) { Path p; p.startNewSubPath(x, y0); const int n = 4; const float h = (y1 - y0) / (float) n; for (int i = 0; i < n; ++i) { const float y = y0 + h * (float) i, k = left ? -h * .8f : h * .8f; p.cubicTo(x + k, y, x + k, y + h, x, y + h); } g.strokePath(p, juce::PathStrokeType(t)); }
void emblem(Graphics& g, int k, Pt c, float s, Colour ink) {      // what each circuit looks like on paper, in a few strokes
    g.setColour(ink); const float t = s * .09f;
    auto triangle = [&](Pt o, float r) { Path p; p.addTriangle(o + Pt(-r, -r), o + Pt(-r, r), o + Pt(r, 0)); g.strokePath(p, juce::PathStrokeType(t)); };
    auto transistor = [&](Pt o, float r, bool flip) { const float d = flip ? -1.f : 1.f; g.drawLine(o.x - d * r * .2f, o.y - r * .6f, o.x - d * r * .2f, o.y + r * .6f, t * 1.3f); g.drawLine(o.x - d * r, o.y, o.x - d * r * .2f, o.y, t); g.drawLine(o.x - d * r * .2f, o.y - r * .2f, o.x + d * r * .6f, o.y - r * .8f, t); g.drawLine(o.x - d * r * .2f, o.y + r * .2f, o.x + d * r * .6f, o.y + r * .8f, t); };
    switch (k) {
        case 0: case 1: { const float r = s * .62f; const Pt n[4] = { c + Pt(0, -r), c + Pt(r, 0), c + Pt(0, r), c + Pt(-r, 0) }; for (int i = 0; i < 4; ++i) diode(g, n[i], n[(i + 1) % 4], 0, ink, s * .24f, t); g.setColour(ink); if (k == 0) { coil(g, c.x - s * .95f, c.y - s * .45f, c.y + s * .45f, true, t); coil(g, c.x + s * .95f, c.y - s * .45f, c.y + s * .45f, false, t); } else { g.fillEllipse(around(c, s * .1f)); g.drawLine(c.x - s * .28f, c.y, c.x + s * .28f, c.y, t); } break; }
        case 2: for (int i = 0; i < 4; ++i) transistor(c + Pt((i % 2 ? .5f : -.5f) * s, (i / 2 ? .42f : -.42f) * s), s * .36f, i % 2 == 1); break;
        case 3: transistor(c + Pt(-.5f * s, -.3f * s), s * .42f, false); transistor(c + Pt(.5f * s, -.3f * s), s * .42f, true); g.drawLine(c.x, c.y + s * .25f, c.x, c.y + s * .8f, t); g.drawLine(c.x - s * .3f, c.y + s * .25f, c.x + s * .3f, c.y + s * .25f, t); break;
        case 4: g.drawRect(around(c, s * .5f), t); g.drawLine(c.x - s * .25f, c.y - s * .25f, c.x + s * .25f, c.y + s * .25f, t); g.drawLine(c.x - s * .25f, c.y + s * .25f, c.x + s * .25f, c.y - s * .25f, t); for (int i = -1; i < 2; ++i) for (int q : { -1, 1 }) g.drawLine(c.x + (float) q * s * .5f, c.y + (float) i * s * .3f, c.x + (float) q * s * .78f, c.y + (float) i * s * .3f, t); break;
        case 5: g.drawEllipse(around(c, s * .6f), t); g.drawLine(c.x - s * .27f, c.y - s * .27f, c.x + s * .27f, c.y + s * .27f, t); g.drawLine(c.x - s * .27f, c.y + s * .27f, c.x + s * .27f, c.y - s * .27f, t); for (int i = 0; i < 8; ++i) { const float a = (float) i * .7854f; g.drawLine({ c + Pt(std::cos(a), std::sin(a)) * s * .6f, c + Pt(std::cos(a), std::sin(a)) * s * .82f }, t); } break;
        case 6: triangle(c + Pt(-s * .05f, 0), s * .55f); g.drawLine(c.x - s * .9f, c.y - s * .28f, c.x - s * .6f, c.y - s * .28f, t); g.drawLine(c.x - s * .9f, c.y + s * .28f, c.x - s * .6f, c.y + s * .28f, t); g.drawLine(c.x + s * .5f, c.y, c.x + s * .9f, c.y, t); g.drawLine(c.x, c.y + s * .3f, c.x, c.y + s * .8f, t); break;
        default: triangle(c + Pt(-s * .5f, 0), s * .34f); triangle(c + Pt(s * .4f, 0), s * .34f); g.drawLine(c.x - s * .16f, c.y, c.x + s * .06f, c.y, t); g.drawLine(c.x + s * .74f, c.y, c.x + s * .95f, c.y, t); g.drawLine(c.x + s * .32f, c.y + s * .2f, c.x + s * .32f, c.y + s * .65f, t); break;
    }
}
Path cut(int r, Rectangle<float> b) {                              // a rune as strokes
    Path p; for (auto& line : juce::StringArray::fromTokens(nib::kRune[r].cut, "|", "")) { const auto n = juce::StringArray::fromTokens(line, " ", ""); for (int i = 0; i + 1 < n.size(); i += 2) { const Pt q(b.getX() + n[i].getFloatValue() / .6f * b.getWidth(), b.getY() + n[i + 1].getFloatValue() * b.getHeight()); i ? p.lineTo(q) : p.startNewSubPath(q); } } return p;
}
void rune(Graphics& g, int r, Pt c, float h, Colour col, float thick) { if (r < 0) { g.setColour(col); for (float d : { -.2f, .2f }) g.fillEllipse(around(c + Pt(0, d * h), thick * .75f)); return; } const auto p = cut(r, Rectangle<float>(.6f * h, h).withCentre(c)); g.setColour(kInk.withAlpha(.7f)); g.strokePath(p, juce::PathStrokeType(thick + 1.4f, juce::PathStrokeType::mitered, juce::PathStrokeType::square)); g.setColour(col); g.strokePath(p, juce::PathStrokeType(thick, juce::PathStrokeType::mitered, juce::PathStrokeType::butt)); }
void boss(Graphics& g, Pt c, float r) { g.setColour(juce::Colours::black.withAlpha(.5f)); g.fillEllipse(around(c + Pt(1, 1.5f), r)); g.setGradientFill(ColourGradient(Colour(0xfffbe3a0), c.x - r * .4f, c.y - r * .5f, Colour(0xff8a6420), c.x + r, c.y + r, true)); g.fillEllipse(around(c, r)); }
// A garnet or turquoise in its gold cell, lying between two circles.
void cell(Graphics& g, Pt c, float r0, float r1, float a0, float a1, Colour stone, float light) {
    Path p; p.addPieSegment(c.x - r1, c.y - r1, 2 * r1, 2 * r1, a0, a1, r0 / r1); const float m = (a0 + a1) * .5f; const Pt d(std::sin(m), -std::cos(m)); const auto q = c + d * (r0 + r1) * .5f; const float w = r1 - r0;
    g.setGradientFill(ColourGradient(stone.brighter(.55f + 1.1f * light), q.x - w * .5f, q.y - w * .6f, stone.darker(light > .3f ? .1f : .75f), q.x + w * .6f, q.y + w * .7f, false)); g.fillPath(p); g.setColour(Colour(0xff4a1008).interpolatedWith(kInk, .5f).withAlpha(.55f)); g.strokePath(p, juce::PathStrokeType(.8f));
}
void steps(Graphics& g, Rectangle<float> r, Colour c) { Path p; const float u = 7, top = r.getY(), low = r.getBottom(), mid = r.getCentreY(); for (float x = r.getX(); x + 2 * u <= r.getRight(); x += 2 * u) { p.startNewSubPath(x, low); p.lineTo(x, mid); p.lineTo(x + u * .5f, mid); p.lineTo(x + u * .5f, top); p.lineTo(x + u * 1.5f, top); p.lineTo(x + u * 1.5f, mid); p.lineTo(x + 2 * u, mid); } g.setColour(c); g.strokePath(p, juce::PathStrokeType(1.1f)); }        // the stepped line from the Charnay brooch
const Rectangle<int> kBoxes[7] = { { 14, 60, 312, 128 }, { 14, 196, 312, 222 }, { 14, 426, 312, 222 }, { 954, 60, 312, 128 }, { 954, 196, 312, 112 }, { 954, 316, 312, 112 }, { 954, 436, 312, 212 } };
const char* kBoxName[7] = { "INPUT", "CARRIER 1", "CARRIER 2", "LFO", "FOLLOWER", "SHIFTER", "OUTPUT" };
constexpr int kBenchY = 658;
}

// ---- look ----
Look::Look() {
    setColour(juce::ComboBox::backgroundColourId, kInk); setColour(juce::ComboBox::textColourId, kCream); setColour(juce::ComboBox::outlineColourId, kGold.withAlpha(.5f)); setColour(juce::ComboBox::arrowColourId, kGold);
    setColour(juce::PopupMenu::backgroundColourId, kInk); setColour(juce::PopupMenu::textColourId, kCream); setColour(juce::PopupMenu::highlightedBackgroundColourId, kGoldDark); setColour(juce::PopupMenu::highlightedTextColourId, kCream); setColour(juce::PopupMenu::headerTextColourId, kGold);
    setColour(juce::TextButton::textColourOffId, kCream); setColour(juce::TextButton::textColourOnId, kInk); setColour(juce::TooltipWindow::backgroundColourId, kInk); setColour(juce::TooltipWindow::textColourId, kCream); setColour(juce::TooltipWindow::outlineColourId, kGold);
    setColour(juce::BubbleComponent::backgroundColourId, kInk); setColour(juce::BubbleComponent::outlineColourId, kGold);
}
juce::Typeface::Ptr Look::getTypefaceForFont(const juce::Font& f) { return f.getTypefaceName() == juce::Font::getDefaultSansSerifFontName() ? font(12).getTypefacePtr() : LookAndFeel_V4::getTypefaceForFont(f); }
juce::Font Look::getComboBoxFont(juce::ComboBox&) { return font(13, 0); }
juce::Font Look::getPopupMenuFont() { return font(14.5f, 0); }
juce::Font Look::getTextButtonFont(juce::TextButton&, int) { return font(12, .04f); }
void Look::drawButtonBackground(Graphics& g, juce::Button& b, const Colour&, bool over, bool down) { const auto r = b.getLocalBounds().toFloat().reduced(1); g.setColour(b.getToggleState() ? kGold : down ? kGoldDark : over ? kRiver.brighter(.25f) : kInk); g.fillRoundedRectangle(r, 4); g.setColour(kGold.withAlpha(b.hasKeyboardFocus(false) ? 1.f : .5f)); g.drawRoundedRectangle(r, 4, b.hasKeyboardFocus(false) ? 1.8f : 1); }
void Look::drawRotarySlider(Graphics& g, int x, int y, int w, int h, float pos, float a0, float a1, juce::Slider& s) {
    const auto area = Rectangle<int>(x, y, w, h).toFloat(); const float r = juce::jmin(area.getWidth(), area.getHeight()) * .5f - 1, a = a0 + pos * (a1 - a0); const Pt c = area.getCentre(); const float k = r * .74f, z = s.getMinimum() < 0 && s.getMaximum() > 0 ? a0 + (a1 - a0) * (float) s.valueToProportionOfLength(0) : a0;
    const float line = r > 34 ? 3.6f : 2.8f; Path t, v; t.addCentredArc(c.x, c.y, r - 2, r - 2, 0, a0, a1, true); g.setColour(kInk); g.strokePath(t, juce::PathStrokeType(line)); const auto lit = s.findColour(juce::Slider::rotarySliderFillColourId); if (std::abs(a - z) > .03f) { v.addCentredArc(c.x, c.y, r - 2, r - 2, 0, juce::jmin(z, a), juce::jmax(z, a), true); g.setColour(lit); g.strokePath(v, juce::PathStrokeType(line)); }
    g.setColour(juce::Colours::black.withAlpha(.4f)); g.fillEllipse(around(c + Pt(1.5f, 4), k)); Path skirt; for (int i = 0; i < 60; ++i) { const float q = (float) i / 60 * juce::MathConstants<float>::twoPi + a, m = i % 2 ? k : k * .95f; const auto p = c + Pt(std::sin(q), -std::cos(q)) * m; i ? skirt.lineTo(p) : skirt.startNewSubPath(p); } skirt.closeSubPath(); g.setColour(Colour(0xff17191a)); g.fillPath(skirt);
    g.setGradientFill(ColourGradient(Colour(0xfff0cf7e), c.x - k * .5f, c.y - k * .7f, Colour(0xff8a6420), c.x + k * .5f, c.y + k * .7f, false)); g.fillEllipse(around(c, k * .74f)); g.setGradientFill(ColourGradient(Colour(0xffc99a40), c.x - k * .4f, c.y - k * .6f, Colour(0xffecca78), c.x + k * .4f, c.y + k * .6f, false)); g.fillEllipse(around(c, k * .62f));
    const Pt d(std::sin(a), -std::cos(a)); g.setColour(kInk); g.drawLine({ c + d * k * .16f, c + d * k * .7f }, r > 34 ? 3.6f : 2.8f); g.setColour(kCream); g.drawLine({ c + d * k * .76f, c + d * k * .97f }, 2.4f); if (s.hasKeyboardFocus(false)) { g.setColour(kCream); g.drawEllipse(around(c, k + 1), 1.4f); }
}

// ---- the stone ----
Stone::Stone(NibelungProcessor& p) : proc(p), ax(*p.apvts.getParameter("x"), [this](float v) { x = v; repaint(); }), ay(*p.apvts.getParameter("y"), [this](float v) { y = v; repaint(); }) { setTitle("Blend"); setWantsKeyboardFocus(true); setMouseCursor(juce::MouseCursor::DraggingHandCursor); ax.sendInitialUpdate(); ay.sendInitialUpdate(); }
bool Stone::hitTest(int px, int py) { return Pt((float) px, (float) py).getDistanceFrom(getLocalBounds().toFloat().getCentre()) < kPool; }
void Stone::put(Pt p, bool whole) { auto d = (p - getLocalBounds().toFloat().getCentre()) / (kPool - 16); const float l = d.getDistanceFromOrigin(); if (l > 1) d = d / l; if (whole) { ax.setValueAsCompleteGesture(d.x); ay.setValueAsCompleteGesture(-d.y); } else { ax.setValueAsPartOfGesture(d.x); ay.setValueAsPartOfGesture(-d.y); } }
void Stone::mouseDown(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; held = true; ax.beginGesture(); ay.beginGesture(); put(e.position); }
void Stone::mouseDrag(const juce::MouseEvent& e) { if (held) put(e.position); }
void Stone::mouseUp(const juce::MouseEvent&) { if (held) { ax.endGesture(); ay.endGesture(); } held = false; }
void Stone::mouseDoubleClick(const juce::MouseEvent& e) { if (!e.mods.isPopupMenu()) put(getLocalBounds().toFloat().getCentre(), true); }
bool Stone::keyPressed(const juce::KeyPress& k) { const auto c = getLocalBounds().toFloat().getCentre(); Pt p = c + Pt(x, -y) * (kPool - 16); const float s = 6; if (k == juce::KeyPress::leftKey) p.x -= s; else if (k == juce::KeyPress::rightKey) p.x += s; else if (k == juce::KeyPress::upKey) p.y -= s; else if (k == juce::KeyPress::downKey) p.y += s; else return false; put(p, true); return true; }
void Stone::tick() { const float a = proc.engine.nowX, b = proc.engine.nowY; if (std::abs(a - nx) + std::abs(b - ny) > .002f) { nx = a; ny = b; repaint(); } }
void Stone::paint(Graphics& g) {
    const auto c = getLocalBounds().toFloat().getCentre(); const float r = kPool; g.setGradientFill(ColourGradient(Colour(0xff3a211d), c.x, c.y - r * .3f, kInk, c.x, c.y + r, true)); g.fillEllipse(around(c, r));
    for (int i = 1; i < 4; ++i) { g.setColour(kGold.withAlpha(.07f)); g.drawEllipse(around(c, r * (float) i / 4), 1); }
    const bool spin = proc.get(nib::Spin) > .004f; const float px = spin ? nx : x, py = spin ? ny : y; double w[nib::kRings]; nib::weights(px, py, w); const Pt at = c + Pt(px, -py) * (r - 16);
    for (int k = 0; k < nib::kRings; ++k) { double a, b; nib::ringPlace(k, a, b); const float v = (float) std::sqrt(w[k]); g.setColour(kRingColour[k].withAlpha(.1f + .9f * v)); g.drawLine({ at, c + Pt((float) a, -(float) b) * (r - 2) }, .6f + 7.f * v); }
    g.setColour(kGoldDark); g.drawEllipse(around(c, r - 1.5f), 3); g.setColour(kGold); g.drawEllipse(around(c, r - 3.5f), 1.2f);
    if (spin) { g.setColour(kCream.withAlpha(.35f)); g.drawEllipse(around(c + Pt(x, -y) * (r - 16), 13), 1.5f); }
    g.setColour(juce::Colours::black.withAlpha(.5f)); g.fillEllipse(around(at + Pt(2, 5), 18)); boss(g, at, 17); for (int i = 0; i < 20; ++i) { const float q = (float) i * .31416f; g.setColour(kGoldDark); g.fillEllipse(around(at + Pt(std::cos(q), std::sin(q)) * 14.6f, 1.3f)); } g.setGradientFill(ColourGradient(Colour(0xffff6a78), at.x - 4, at.y - 5, Colour(0xff6d0718), at.x + 7, at.y + 10, true)); g.fillEllipse(around(at, 11.5f)); g.setColour(juce::Colours::white.withAlpha(.65f)); g.fillEllipse(around(at + Pt(-4, -5), 2.4f)); g.setColour(held || hasKeyboardFocus(false) ? kCream : kInk); g.drawEllipse(around(at, 17), 1.5f);
}

// ---- the inscription ----
constexpr float kBandIn = 131, kBandOut = 161;
Band::Band(NibelungProcessor& p) : proc(p) {
    setTitle("Inscription"); setMouseCursor(juce::MouseCursor::IBeamCursor); pen.setInputRestrictions(40); pen.setJustification(juce::Justification::centred); pen.setFont(font(16, .04f)); pen.setTitle("Inscription, in Latin letters"); pen.setColour(juce::TextEditor::backgroundColourId, kInk); pen.setColour(juce::TextEditor::textColourId, kCream); pen.setColour(juce::TextEditor::outlineColourId, kGold); pen.setColour(juce::TextEditor::focusedOutlineColourId, kGold); pen.setColour(juce::CaretComponent::caretColourId, kGold); pen.setColour(juce::TextEditor::highlightColourId, kGoldDark);
    pen.onTextChange = [this] { proc.write(nib::carve(pen.getText().toStdString())); }; pen.onReturnKey = pen.onEscapeKey = pen.onFocusLost = [this] { pen.setVisible(false); };
}
bool Band::hitTest(int x, int y) { const float d = Pt((float) x, (float) y).getDistanceFrom(getLocalBounds().toFloat().getCentre()); return d > kBandIn && d < kBandOut; }
void Band::edit() { pen.setText(String::fromUTF8(nib::spell(proc.words()).c_str()), false); pen.setVisible(true); pen.toFront(true); pen.grabKeyboardFocus(); pen.selectAll(); }
void Band::mouseDown(const juce::MouseEvent& e) { if (!e.mods.isPopupMenu()) edit(); }
void Band::tick() { const int now = juce::roundToInt(proc.get(nib::LfoShape)) == 4 ? proc.engine.runeNow.load() : -1; if (now != lit || version != proc.wordsVersion) { lit = now; version = proc.wordsVersion; repaint(); } }
String Band::hint() const { if (pen.isVisible()) return "Write in Latin letters, then press Return. Each letter becomes its rune."; return over ? juce::roundToInt(proc.get(nib::LfoShape)) == 4 ? "The inscription is playing. Click to write your own." : "Click to write your own. Set the LFO to Runes to hear it." : String(); }
void Band::paint(Graphics& g) {
    const auto c = getLocalBounds().toFloat().getCentre(); const float mid = (kBandIn + kBandOut) * .5f; g.setGradientFill(ColourGradient(Colour(0xff4a423d), c.x - 90, c.y - 120, Colour(0xff1a1614), c.x + 90, c.y + 130, false)); g.drawEllipse(around(c, mid), kBandOut - kBandIn); for (float r : { kBandIn + 1.5f, kBandOut - 1.5f }) { g.setColour(kGold.withAlpha(over ? 1.f : .75f)); g.drawEllipse(around(c, r), 1.6f); }
    const auto w = proc.words(); const int n = nib::lettersIn(w); const float gap = juce::jmin(.19f, 6.0f / (float) juce::jmax(1, n)), from = -gap * (float) (n - 1) * .5f;
    for (int i = 0; i < n; ++i) { const float a = from + gap * (float) i; juce::Graphics::ScopedSaveState keep(g); g.addTransform(juce::AffineTransform::rotation(a, c.x, c.y)); const Pt at(c.x, c.y - mid); if (i == lit) { g.setGradientFill(ColourGradient(Colour(0xffff5a3c).withAlpha(.75f), at.x, at.y, Colour(0x00ff5a3c), at.x + 19, at.y, true)); g.fillEllipse(around(at, 19)); } rune(g, w[(size_t) i], at, 17, i == lit ? Colour(0xfffff3c9) : kGold, 2.1f); }
    if (const float free = 6.283f - gap * (float) (n + 1); free > .5f) { const int k = (int) (free / .13f); for (int i = 0; i < k; ++i) { const float a = gap * (float) (n + 1) * .5f + free * ((float) i + .5f) / (float) k; const Pt q = c + Pt(std::sin(a), -std::cos(a)) * mid; g.setColour(kSteel.withAlpha(.4f)); g.drawEllipse(around(q, 4.2f), 1); g.fillEllipse(around(q, 1.3f)); } }
}

// ---- the diodes ----
Diodes::Diodes(NibelungProcessor& p, int r) : proc(p), ring(r) { setTitle(String(r ? "Bode" : "Telephone") + " diodes"); setMouseCursor(juce::MouseCursor::PointingHandCursor); for (int i = 0; i < 4; ++i) { auto* a = atts.add(new juce::ParameterAttachment(*proc.apvts.getParameter(nib::kParam[nib::Diode0 + 4 * r + i].id), [this, i](float v) { way[i] = juce::roundToInt(v); repaint(); })); a->sendInitialUpdate(); } }
static const Pt kNode[4] = { { 132, 12 }, { 196, 62 }, { 132, 112 }, { 68, 62 } };
Pt Diodes::middle(int i) const { return (kNode[i] + kNode[(i + 1) % 4]) * .5f; }
int Diodes::near(Pt p) const { for (int i = 0; i < 4; ++i) if (p.getDistanceFrom(middle(i)) < 27) return i; return -1; }
std::vector<learn::Spot> Diodes::spots() const { std::vector<learn::Spot> v; for (int i = 0; i < 4; ++i) v.push_back({ around(middle(i), 20).toNearestInt(), { nib::kParam[nib::Diode0 + 4 * ring + i].id } }); return v; }
void Diodes::mouseMove(const juce::MouseEvent& e) { const int n = near(e.position); if (n != over) { over = n; repaint(); } }
void Diodes::mouseDown(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; if (const int n = near(e.position); n >= 0) atts[n]->setValueAsCompleteGesture((float) ((way[n] + 1) % 3)); }
void Diodes::paint(Graphics& g) {
    const auto c = kRingColour[ring]; g.setColour(c); coil(g, 30, 34, 90, true, 2); coil(g, 234, 34, 90, false, 2); g.drawLine(37, 30, 37, 94, 1.5f); g.drawLine(227, 30, 227, 94, 1.5f);
    g.drawLine(30, 34, 30, 12, 2); g.drawLine(30, 12, 132, 12, 2); g.drawLine(30, 90, 30, 112, 2); g.drawLine(30, 112, 132, 112, 2);
    g.setColour(c.withAlpha(.9f)); g.drawLine(234, 34, 234, 26, 2); g.drawLine(234, 90, 234, 98, 2); g.drawLine(196, 62, 212, 62, 2); g.drawLine(212, 62, 212, 26, 2); g.drawLine(212, 26, 234, 26, 2); g.drawLine(68, 62, 52, 62, 2); g.drawLine(52, 62, 52, 120, 2); g.drawLine(52, 120, 234, 120, 2); g.drawLine(234, 120, 234, 98, 2);
    for (int i = 0; i < 4; ++i) { if (i == over) { g.setColour(c.withAlpha(.25f)); g.fillEllipse(around(middle(i), 20)); } diode(g, kNode[i], kNode[(i + 1) % 4], way[i], way[i] ? kCream : c, 12, 2); } for (auto& n : kNode) { g.setColour(c); g.fillEllipse(around(n, 3.2f)); }
}

// ---- cables ----
Cables::Cables(NibelungProcessor& p) : proc(p) {}
int Cables::outNear(Pt p, float r) const { for (int i = 1; i < nib::kSources; ++i) if (p.getDistanceFrom(out[(size_t) i]) < r) return i; return -1; }
int Cables::inNear(Pt p, float r) const { for (int i = 0; i < nib::kDests; ++i) if (p.getDistanceFrom(in[(size_t) i]) < r) return i; return -1; }
bool Cables::hitTest(int x, int y) { const Pt p((float) x, (float) y); return carrying || outNear(p, 12) >= 0 || inNear(p, 12) >= 0; }
void Cables::slack(Rope& r, Pt a, Pt b) const { r.link = juce::jmax(60.f, a.getDistanceFrom(b) * 1.05f + 18) / (float) (r.now.size() - 1); }
Cables::Rope Cables::make(int s, int d, Pt a, Pt b) const { Rope r; r.source = s; r.dest = d; const int n = 16; for (int i = 0; i < n; ++i) { const float t = (float) i / (float) (n - 1); r.now.push_back(a + (b - a) * t + Pt(0, 30 * std::sin(t * 3.1416f))); } r.old = r.now; slack(r, a, b); return r; }
void Cables::sync() {
    version = proc.patchVersion; const auto p = proc.patch(); for (size_t i = ropes.size(); i-- > 0;) if (!ropes[i].falling && p[(size_t) ropes[i].dest] != ropes[i].source) ropes.erase(ropes.begin() + (long) i);
    for (int d = 0; d < nib::kDests; ++d) if (const int s = p[(size_t) d]; s && std::none_of(ropes.begin(), ropes.end(), [&](const Rope& r) { return !r.falling && r.dest == d; })) { auto r = make(s, d, out[(size_t) s], in[(size_t) d]); for (int i = 0; i < 60; ++i) move(r); ropes.push_back(std::move(r)); } repaint();
}
void Cables::set(int d, int s) { auto p = proc.patch(); p[(size_t) d] = s; proc.rewire(p); sync(); }
bool Cables::move(Rope& r) {
    const size_t n = r.now.size(); float most = 0; const bool mine = &r == &hand; const Pt a = mine && !heldIn ? handAt : out[(size_t) juce::jmax(0, r.source)], b = mine && heldIn ? handAt : in[(size_t) juce::jmax(0, r.dest)];
    for (size_t i = 0; i < n; ++i) { const auto p = r.now[i]; auto v = (p - r.old[i]) * .92f; if (v.getDistanceFromOrigin() > 40) v = v * (40 / v.getDistanceFromOrigin()); r.old[i] = p; r.now[i] = p + v + Pt(0, .9f); }
    for (int k = 0; k < 14; ++k) { if (!r.falling) { r.now[0] = a; r.now[n - 1] = b; } for (size_t i = 0; i + 1 < n; ++i) { const auto d = r.now[i + 1] - r.now[i]; const float l = d.getDistanceFromOrigin(); if (l > r.link) { const auto m = d * ((l - r.link) / l * .5f); r.now[i] += m; r.now[i + 1] -= m; } } }
    if (!r.falling) { r.now[0] = a; r.now[n - 1] = b; } Rectangle<float> box = around(r.now[0], 20); for (size_t i = 0; i < n; ++i) { box = box.getUnion(around(r.now[i], 20)); most = juce::jmax(most, r.now[i].getDistanceFrom(r.old[i])); }
    const bool stir = most > .05f || r.falling || mine; if (stir) repaint(box.getUnion(r.box).toNearestInt()); r.box = box; return stir;
}
void Cables::draw(Graphics& g, const Rope& r, bool inHand) const {
    Path p; const auto& q = r.now; const size_t n = q.size(); p.startNewSubPath(q[0]); for (size_t i = 1; i + 1 < n; ++i) p.quadraticTo(q[i], (q[i] + q[i + 1]) * .5f); p.lineTo(q[n - 1]); const auto c = sourceColour(r.source > 0 ? r.source : overOut > 0 ? overOut : nib::sInput); auto pen = [](float w) { return juce::PathStrokeType(w, juce::PathStrokeType::curved, juce::PathStrokeType::rounded); }; const float soft = inHand ? 1.f : .9f;
    g.setColour(juce::Colours::black.withAlpha(.35f)); g.strokePath(p, pen(5), juce::AffineTransform::translation(3, inHand ? 8.f : 4.f)); g.setColour(c.darker(.7f).withAlpha(soft)); g.strokePath(p, pen(5)); g.setColour(c.withAlpha(soft)); g.strokePath(p, pen(3.4f));
    for (int e = 0; e < 2; ++e) { const auto at = q[e ? n - 1 : 0]; g.setColour(kInk); g.fillEllipse(around(at, 8.2f)); g.setColour(c); g.fillEllipse(around(at, 7)); g.setColour(c.darker(.8f)); g.fillEllipse(around(at, 3)); }
}
void Cables::hover(Pt p) { const int o = outNear(p, 14), i = inNear(p, 14); if (o != overOut || i != overIn) { overOut = o; overIn = i; setMouseCursor(o >= 0 || i >= 0 ? juce::MouseCursor::DraggingHandCursor : juce::MouseCursor::NormalCursor); repaint(); } }
void Cables::mouseMove(const juce::MouseEvent& e) { mouse = e.position; hover(mouse); }
void Cables::mouseExit(const juce::MouseEvent&) { if (!carrying) hover({ -99, -99 }); }
void Cables::menu(int d) {
    juce::PopupMenu m; m.addSectionHeader(destName(d) + " takes"); const int now = proc.patch()[(size_t) d]; m.addItem(100, normalOf(d) ? String("No cable: ") + kSourceName[normalOf(d)] : String("No cable: rings and shifter, mixed"), true, now == 0); m.addSeparator(); for (int s = 1; s < nib::kSources; ++s) m.addItem(s, kSourceName[s], true, now == s);
    m.showMenuAsync(juce::PopupMenu::Options().withTargetScreenArea(localAreaToGlobal(around(in[(size_t) d], 8).toNearestInt())), [safe = juce::Component::SafePointer<Cables>(this), d](int k) { if (safe && k) safe->set(d, k == 100 ? 0 : k); });
}
void Cables::mouseDown(const juce::MouseEvent& e) {
    mouse = handAt = e.position; hover(mouse); moved = false; const int o = outNear(mouse, 14), i = inNear(mouse, 14); if (e.mods.isPopupMenu()) { if (i >= 0) menu(i); return; } if (o < 0 && i < 0) return;
    carrying = true; wasThere = false; if (i >= 0 && proc.patch()[(size_t) i]) for (size_t k = ropes.size(); k-- > 0;) if (!ropes[k].falling && ropes[k].dest == i) { hand = ropes[k]; ropes.erase(ropes.begin() + (long) k); heldIn = true; wasThere = true; return; }
    heldIn = o >= 0; hand = make(o >= 0 ? o : 0, i >= 0 ? i : 0, mouse, mouse); hand.source = o >= 0 ? o : 0; hand.dest = i >= 0 ? i : 0;
}
void Cables::mouseDrag(const juce::MouseEvent& e) { if (!carrying) return; mouse = e.position; if (!moved && e.getDistanceFromDragStart() > 4) { moved = true; if (wasThere) set(hand.dest, 0); } hover(mouse); }
void Cables::mouseUp(const juce::MouseEvent& e) {
    if (!carrying) return; mouse = e.position; carrying = false; const int i = heldIn ? inNear(mouse, 22) : hand.dest, o = heldIn ? hand.source : outNear(mouse, 22);
    if (!moved) { if (wasThere) ropes.push_back(hand); repaint(); return; }
    if (i >= 0 && o > 0) { auto r = hand; r.source = o; r.dest = i; slack(r, out[(size_t) o], in[(size_t) i]); for (size_t k = ropes.size(); k-- > 0;) if (!ropes[k].falling && ropes[k].dest == i) ropes.erase(ropes.begin() + (long) k); ropes.push_back(r); set(i, o); }
    else { hand.falling = true; hand.age = 0; hand.source = juce::jmax(1, hand.source); ropes.push_back(hand); } hover(mouse); repaint();
}
void Cables::tick() {
    if (version != proc.patchVersion) sync();
    if (carrying) { Pt aim = mouse; if (heldIn && overIn >= 0) aim = in[(size_t) overIn]; if (!heldIn && overOut >= 0) aim = out[(size_t) overOut]; handAt += (aim - handAt) * .6f; slack(hand, handAt, heldIn ? out[(size_t) hand.source] : in[(size_t) hand.dest]); move(hand); }
    for (size_t i = ropes.size(); i-- > 0;) { move(ropes[i]); if (ropes[i].falling && ++ropes[i].age > 50) { repaint(ropes[i].box.toNearestInt()); ropes.erase(ropes.begin() + (long) i); } }
}
String Cables::hint() const {
    if (carrying) { const int o = heldIn ? hand.source : overOut, i = heldIn ? overIn : hand.dest; return (o > 0 ? String(kSourceName[o]) : String("an output")) + " into " + (i >= 0 ? destName(i) : String("... drop it on an input")); }
    if (overIn >= 0) { const int s = proc.patch()[(size_t) overIn]; return destName(overIn) + (s ? String(" takes ") + kSourceName[s] + ". Drag the plug out." : normalOf(overIn) ? String(" takes ") + kSourceName[normalOf(overIn)] + " until you plug something in." : String(": plug in any output to hear it alone.")); } if (overOut > 0) return String(kSourceName[overOut]) + ": drag out a cable."; return {};
}
void Cables::paint(Graphics& g) { for (auto& r : ropes) draw(g, r, false); if (carrying) { g.setColour(kCream); if (heldIn) for (auto& p : in) g.drawEllipse(around(p, 11), 1.8f); else for (int i = 1; i < nib::kSources; ++i) g.drawEllipse(around(out[(size_t) i], 11), 1.8f); draw(g, hand, true); } else if (overIn >= 0 || overOut > 0) { g.setColour(kCream); g.drawEllipse(around(overIn >= 0 ? in[(size_t) overIn] : out[(size_t) overOut], 11), 1.8f); } }

// ---- inside ----
juce::String sized(double v, char unit);
namespace {
// Where things sit, in the view's own coordinates. Signal comes in top left, carrier bottom left, the heart is in the middle, out is on the right.
// way: 0 lies along the wire, 1 hangs down to ground, 2 stands up to ground, 3 is the feedback over an amplifier, 4 hangs between two wires
struct Spot2 { float x, y; int way; };
constexpr float kSig = 158, kCar = 262, kMid = 210;
const Spot2 kSpot[nib::kRings][nib::kParts] = {
    { { 78, kSig, 0 }, { 78, kCar, 0 }, { 228, kSig, 0 }, { 534, kMid, 1 }, { 148, kSig, 2 }, { 456, kMid, 1 } },
    { { 78, kSig, 0 }, { 78, kCar, 0 }, { 148, kSig, 2 }, { 148, kCar, 1 }, { 490, kMid, 1 }, { 212, kSig, 0 } },
    { { 70, kSig, 0 }, { 172, kSig, 0 }, { 70, kCar, 0 }, { 172, kCar, 0 }, { 330, 268, 1 }, { 480, kMid, 2 } },
    { { 70, kSig, 0 }, { 172, kSig, 0 }, { 236, kSig, 2 }, { 70, kCar, 0 }, { 194, kCar, 0 }, { 490, 152, 3 } },
    { { 62, kSig, 0 }, { 170, 102, 3 }, { 420, 292, 1 }, { 520, 292, 1 }, { 416, kMid, 2 }, { 517, 152, 3 } },
    { { 170, 102, 3 }, { 62, kSig, 0 }, { 416, kMid, 1 }, { 493, kMid, 0 }, { 534, kMid, 4 }, { 534, kMid + 62, 1 } },
    { { 70, kSig, 0 }, { 172, kSig, 0 }, { 70, kCar, 0 }, { 172, kCar, 0 }, { 330, 268, 1 }, { 490, 152, 3 } },
    { { 48, kSig, 0 }, { 118, 102, 3 }, { 218, kSig, 0 }, { 70, kCar, 0 }, { 194, kCar, 0 }, { 500, kMid, 1 } },
};
const Pt kPad[nib::kRings][nib::kPoints] = {
    { { 148, kSig }, { 148, kCar }, { 416, kMid }, { 534, kMid } }, { { 148, kSig }, { 148, kCar }, { 416, kMid }, { 560, kMid } }, { { 236, kSig }, { 236, kCar }, { 416, kMid }, { 560, kMid } }, { { 236, kSig }, { 128, kCar }, { 416, kMid }, { 560, kMid } },
    { { 236, kSig }, { 148, kCar }, { 416, kMid }, { 574, kMid } }, { { 236, kSig }, { 148, kCar }, { 416, kMid }, { 578, kMid } }, { { 236, kSig }, { 236, kCar }, { 416, kMid }, { 560, kMid } }, { { 168, kSig }, { 128, kCar }, { 416, kMid }, { 560, kMid } },
};
const Colour kWire[nib::kClips] = { Colour(0xffe8503c), Colour(0xfff0c63a), Colour(0xff58b85a), Colour(0xff4a90e8), Colour(0xfff0ede4), Colour(0xffe88a34), Colour(0xffb078e8), Colour(0xff3cc8c0) };
constexpr float kStripY = 444, kPin = 10;
String pointName(int p) { return p >= nib::oPlus ? String(nib::kOutsideName[p - nib::oPlus]) : String(nib::kRingName[p / nib::kPoints]) + " " + String(nib::kPointName[p % nib::kPoints]).toLowerCase(); }
void ground(Graphics& g, Pt p, bool up) { const float s = up ? -1.f : 1.f; for (int i = 0; i < 3; ++i) g.drawLine(p.x - 9 + 3 * (float) i, p.y + s * 4 * (float) i, p.x + 9 - 3 * (float) i, p.y + s * 4 * (float) i, 1.8f); }
void amplifier(Graphics& g, Pt c, float r) { Path p; p.addTriangle(c + Pt(-r, -r), c + Pt(-r, r), c + Pt(r, 0)); g.setColour(kInk); g.fillPath(p); }
}
Inside::Inside(NibelungProcessor& p) : proc(p) { setTitle("The circuit"); tick(); }
Pt Inside::point(int p) const {
    if (p >= nib::oPlus) return { 38 + 76 * (float) (p - nib::oPlus), 388 }; const int r = p / nib::kPoints, k = p % nib::kPoints; if (r == ring) return kPad[r][k];
    return { 38 + 76 * (float) r + (k % 2 ? 14.f : -14.f), kStripY + 66 + (k / 2 ? 30.f : 0.f) };
}
Pt Inside::part(int p) const { const auto& s = kSpot[ring][p]; return { s.x, s.way == 1 || s.way == 4 ? s.y + 34 : s.way == 2 ? s.y - 34 : s.y }; }
int Inside::pointNear(Pt p, float r) const { int best = -1; for (int i = 0; i < nib::kAllPoints; ++i) if (const float d = p.getDistanceFrom(point(i)); d < r) { r = d; best = i; } return best; }
int Inside::partNear(Pt p) const { for (int i = 0; i < nib::kParts; ++i) { const int w = kSpot[ring][i].way; const bool lies = w == 0 || w == 3; if (Rectangle<float>(lies ? 48.f : 30.f, lies ? 30.f : 46.f).withCentre(part(i)).contains(p)) return i; } return -1; }
int Inside::beadNear(Pt p) const { for (int i = nib::kClips; --i >= 0;) if (wires[(size_t) i].there && p.getDistanceFrom(wires[(size_t) i].mid) < 12) return i; return -1; }
std::vector<learn::Spot> Inside::spots() const {
    std::vector<learn::Spot> v; for (int i = 0; i < nib::kClips; ++i) if (wires[(size_t) i].there) v.push_back({ around(wires[(size_t) i].mid, 11).toNearestInt(), { nib::kParam[nib::Clip0 + i].id } });
    for (int i = 0; i < nib::kAllPoints; ++i) v.push_back({ around(point(i), kPin).toNearestInt(), { "@touch" } });
    for (int i = 0; i < nib::kParts; ++i) v.push_back({ around(part(i), 21).toNearestInt(), { nib::kParam[nib::Part0 + ring * nib::kParts + i].id, nib::kParam[nib::Fit0 + ring * nib::kParts + i].id } }); return v;
}
void Inside::turn(int id, float v, bool begin, bool end) { auto* p = proc.apvts.getParameter(nib::kParam[id].id); if (begin) p->beginChangeGesture(); const float x = p->convertTo0to1(v); if (std::abs(x - p->getValue()) > 1e-6f) p->setValueNotifyingHost(x); if (end) p->endChangeGesture(); repaint(); }
void Inside::setClip(int i, nib::Clip c) { auto w = proc.clips(); w[(size_t) i] = c; proc.clip(w); }
void Inside::lift() { if (finger >= 0) { proc.engine.touch = -1; finger = -1; repaint(); } }
bool Inside::stock() const { for (int i = 0; i < 8 * nib::kParts; ++i) if (std::abs(proc.get(nib::Part0 + i) - .5f) > 1e-3f || proc.get(nib::Fit0 + i) > .5f) return false; return proc.get(nib::Battery) > .999f && proc.clips() == nib::Clips {}; }
void Inside::toStock() { for (int i = 0; i < 8 * nib::kParts; ++i) { proc.setParam(nib::Part0 + i, .5f); proc.setParam(nib::Fit0 + i, 0); } proc.setParam(nib::Battery, 1); proc.clip({}); repaint(); }
void Inside::surprise() {
    for (int i = 0; i < nib::kParts; ++i) { proc.setParam(nib::Part0 + ring * nib::kParts + i, .5f); proc.setParam(nib::Fit0 + ring * nib::kParts + i, 0); }
    auto c = proc.clips(); auto mine = [&](int p) { return p >= 0 && p < nib::oPlus && p / nib::kPoints == ring; }; for (auto& w : c) if (mine(w.a) || mine(w.b)) w = {};
    for (int n = 1 + dice.nextInt(3); --n >= 0;) { const int p = dice.nextInt(nib::kParts); if (dice.nextInt(4) == 0) proc.setParam(nib::Fit0 + ring * nib::kParts + p, (float) (1 + dice.nextInt(2))); else proc.setParam(nib::Part0 + ring * nib::kParts + p, dice.nextFloat()); }
    for (int n = 1 + dice.nextInt(2); --n >= 0;) for (int i = 0; i < nib::kClips; ++i) if (c[(size_t) i].a < 0) { const int a = ring * nib::kPoints + dice.nextInt(nib::kPoints); int b; do b = dice.nextInt(3) ? ring * nib::kPoints + dice.nextInt(nib::kPoints) : dice.nextInt(nib::kAllPoints); while (b == a || b == nib::oPlus || b == nib::oMinus || b == nib::oGround); c[(size_t) i] = { a, b }; proc.setParam(nib::Clip0 + i, .3f + .7f * dice.nextFloat()); break; }
    proc.clip(c); repaint();
}
void Inside::mouseMove(const juce::MouseEvent& e) { mouse = e.position; const int b = beadNear(mouse), o = b >= 0 ? -1 : pointNear(mouse, 13), p = b >= 0 || o >= 0 ? -1 : partNear(mouse); if (b != overBead || o != over || p != overPart) { overBead = b; over = o; overPart = p; setMouseCursor(b >= 0 || p >= 0 ? juce::MouseCursor::UpDownResizeCursor : o >= 0 ? juce::MouseCursor::PointingHandCursor : juce::MouseCursor::NormalCursor); repaint(); } }
void Inside::mouseExit(const juce::MouseEvent&) { if (over >= 0 || overPart >= 0 || overBead >= 0) { over = overPart = overBead = -1; repaint(); } }
void Inside::mouseWheelMove(const juce::MouseEvent& e, const juce::MouseWheelDetails& w) { mouseMove(e); const float d = (w.isReversed ? -w.deltaY : w.deltaY) * .12f; if (overBead >= 0) turn(nib::Clip0 + overBead, juce::jlimit(0.f, 1.f, proc.get(nib::Clip0 + overBead) + d), true, true); else if (overPart >= 0) turn(nib::Part0 + ring * nib::kParts + overPart, juce::jlimit(0.f, 1.f, knob(overPart) + d), true, true); }
void Inside::mouseDown(const juce::MouseEvent& e) {
    mouseMove(e); moved = false; if (e.mods.isPopupMenu()) return; heldPart = heldBead = from = moving = -1;
    if (overBead >= 0) { heldBead = overBead; startValue = proc.get(nib::Clip0 + heldBead); turn(nib::Clip0 + heldBead, startValue, true); return; }
    if (over >= 0) { from = finger = over; proc.lastTouched = over; proc.engine.touch = over; repaint(); return; }
    if (overPart >= 0) { heldPart = overPart; startValue = knob(heldPart); turn(nib::Part0 + ring * nib::kParts + heldPart, startValue, true); return; }
    if (e.position.y > kStripY - 28 && e.position.y < kStripY + 48) if (const int r = (int) (e.position.x / 76); juce::isPositiveAndBelow(r, 8) && wantsRing) wantsRing(r);
}
void Inside::mouseDrag(const juce::MouseEvent& e) {
    mouse = e.position; const float up = (float) -e.getDistanceFromDragStartY() / 220 * (e.mods.isShiftDown() ? .2f : 1.f); if (!moved && e.getDistanceFromDragStart() < 5) return;
    if (heldBead >= 0) { moved = true; turn(nib::Clip0 + heldBead, juce::jlimit(0.f, 1.f, startValue + up)); }
    else if (heldPart >= 0) { moved = true; const float v = juce::jlimit(0.f, 1.f, startValue + up); if (fit(heldPart)) turn(nib::Fit0 + ring * nib::kParts + heldPart, 0); turn(nib::Part0 + ring * nib::kParts + heldPart, std::abs(v - .5f) < .012f ? .5f : v); }
    else if (from >= 0) {
        if (!moved) { moved = true; lift(); carrying = true; handMid = mouse; handSpeed = {};     // the wire that ends here comes along; on a free point a new one starts
            const auto c = proc.clips(); for (int i = nib::kClips; --i >= 0;) if (c[(size_t) i].a == from || c[(size_t) i].b == from) { if (e.mods.isAltDown()) break; moving = i; from = c[(size_t) i].a == from ? c[(size_t) i].b : c[(size_t) i].a; handMid = wires[(size_t) i].mid; setClip(i, {}); break; } }
        const int o = pointNear(mouse, 16); over = o; repaint();
    }
}
void Inside::mouseUp(const juce::MouseEvent& e) {
    mouse = e.position; lift();
    if (heldBead >= 0) turn(nib::Clip0 + heldBead, proc.get(nib::Clip0 + heldBead), false, true);
    if (heldPart >= 0) { const int id = nib::Part0 + ring * nib::kParts + heldPart; turn(id, proc.get(id), false, true); if (!moved) turn(nib::Fit0 + ring * nib::kParts + heldPart, (float) ((fit(heldPart) + 1) % 3), true, true); }
    if (carrying) { const int to = pointNear(mouse, 20); int slot = moving; if (slot < 0) { const auto c = proc.clips(); for (int i = 0; i < nib::kClips; ++i) if (c[(size_t) i].a < 0) { slot = i; break; } if (slot >= 0) proc.setParam(nib::Clip0 + slot, .75f); } if (to >= 0 && to != from && slot >= 0) { wires[(size_t) slot] = { true, handMid, handSpeed }; setClip(slot, { from, to }); } }
    carrying = false; heldPart = heldBead = from = moving = -1; repaint();
}
void Inside::tick() {
    bool stir = false; auto hang = [&](Pt a, Pt b, Pt& m, Pt& v) { const Pt to = (a + b) * .5f + Pt(0, 26 + a.getDistanceFrom(b) * .09f); v = (v + (to - m) * .16f) * .78f; m += v; if (v.getDistanceFromOrigin() > .05f) stir = true; };
    const auto c = proc.clips(); for (int i = 0; i < nib::kClips; ++i) { auto& w = wires[(size_t) i]; const bool there = c[(size_t) i].a >= 0; if (there != w.there) { w.there = there; stir = true; if (there) { w.mid = (point(c[(size_t) i].a) + point(c[(size_t) i].b)) * .5f; w.speed = {}; } } if (there) hang(point(c[(size_t) i].a), point(c[(size_t) i].b), w.mid, w.speed); }
    if (carrying) { hang(point(from), over >= 0 ? point(over) : mouse, handMid, handSpeed); stir = true; }
    for (int i = 0; i < 8 * nib::kPoints; ++i) { const float v = juce::jlimit(0.f, 1.f, .3f * std::log10(1 + 1000 * std::abs(proc.engine.light[i].load()))), to = proc.engine.glow[i / nib::kPoints] > 1e-6f || finger >= 0 ? juce::jmax(v, lit[i] * .85f) : lit[i] * .85f; if (std::abs(to - lit[i]) > .02f) { lit[i] = to; stir = true; } }
    if (stir && isVisible()) repaint();
}
String Inside::hint() const {
    if (carrying) return pointName(from) + " to " + (over >= 0 && over != from ? pointName(over) : String("... drop it on any point, or let go to drop it")); if (finger >= 0) return "Your finger is on the " + pointName(finger) + ".";
    const int b = heldBead >= 0 ? heldBead : overBead; if (b >= 0) return "This wire: " + sized(nib::clipOhms(proc.get(nib::Clip0 + b)), 'R') + ". Drag up for a stronger grip.";
    if (over >= 0) return pointName(over) + (over < nib::oPlus ? ": press to touch it, drag to clip a wire." : ": drag a wire from here.");
    if (const int p = heldPart >= 0 ? heldPart : overPart; p >= 0) return nib::kPart[ring][p].job; return "Drag a part to swap it. Click to pull it, again to short it.";
}
void Inside::drawWire(Graphics& g, Pt a, Pt b, Pt m, Colour c, float strength, bool bead) const {
    const Pt q = m * 2.f - (a + b) * .5f; Path p; p.startNewSubPath(a); p.quadraticTo(q, b); auto pen = [](float w) { return juce::PathStrokeType(w, juce::PathStrokeType::curved, juce::PathStrokeType::rounded); };
    g.setColour(juce::Colours::black.withAlpha(.4f)); g.strokePath(p, pen(4), juce::AffineTransform::translation(2, 6)); g.setColour(c.darker(.8f)); g.strokePath(p, pen(4.2f)); g.setColour(c); g.strokePath(p, pen(2.6f));
    for (const auto& end : { a, b }) { auto d = q - end; d = d / juce::jmax(1.f, d.getDistanceFromOrigin()); const auto t = juce::AffineTransform::rotation(std::atan2(d.y, d.x)).translated(end); Path jaw; jaw.startNewSubPath(-3, -1.5f); jaw.lineTo(9, -5); jaw.lineTo(20, -4.5f); jaw.lineTo(20, 4.5f); jaw.lineTo(9, 5); jaw.lineTo(-3, 1.5f); jaw.closeSubPath(); g.setColour(kSteel); g.fillPath(jaw, t); Path boot; boot.addRoundedRectangle(8, -5, 15, 10, 3); g.setColour(c); g.fillPath(boot, t); g.setColour(c.darker(.8f)); g.strokePath(boot, juce::PathStrokeType(1), t); }
    if (bead) { g.setColour(kInk); g.fillEllipse(around(m, 9)); g.setColour(c.withAlpha(.25f)); g.drawEllipse(around(m, 7), 2.6f); Path v; v.addCentredArc(m.x, m.y, 7, 7, 0, 0, strength * juce::MathConstants<float>::twoPi, true); g.setColour(c); g.strokePath(v, juce::PathStrokeType(2.6f)); }
}
void Inside::drawPart(Graphics& g, int p, Colour c) {
    const auto& s = kSpot[ring][p]; const auto& info = nib::kPart[ring][p]; const int f = fit(p); const float v = knob(p); const bool changed = f || std::abs(v - .5f) > 1e-3f, lies = s.way == 0 || s.way == 3; const Pt m = part(p), d = lies ? Pt(1, 0) : Pt(0, 1), n(-d.y, d.x); const float h = 20; const auto ink = changed ? kCream : c;
    if (p == overPart || p == heldPart) { g.setColour(c.withAlpha(.2f)); g.fillRoundedRectangle(Rectangle<float>(lies ? 50.f : 30.f, lies ? 30.f : 50.f).withCentre(m), 6); }
    Path q; auto at = [&](float along, float side) { return m + d * along + n * side; };
    if (f == nib::Shorted) { q.startNewSubPath(at(-h, 0)); q.lineTo(at(h, 0)); g.setColour(kCream); g.fillEllipse(around(at(-h, 0), 3.5f)); g.fillEllipse(around(at(h, 0), 3.5f)); }
    else if (f == nib::Pulled) { g.setColour(kCream); g.drawEllipse(around(at(-h + 4, 0), 3.2f), 1.5f); g.drawEllipse(around(at(h - 4, 0), 3.2f), 1.5f); }
    else if (info.unit == 'R') { q.startNewSubPath(at(-h, 0)); q.lineTo(at(-15, 0)); for (int i = 0; i < 6; ++i) q.lineTo(at(-12.5f + 5 * (float) i, i % 2 ? 7.f : -7.f)); q.lineTo(at(15, 0)); q.lineTo(at(h, 0)); }
    else if (info.unit == 'F') { q.startNewSubPath(at(-h, 0)); q.lineTo(at(-4, 0)); q.startNewSubPath(at(-4, -10)); q.lineTo(at(-4, 10)); q.startNewSubPath(at(4, -10)); q.lineTo(at(4, 10)); q.startNewSubPath(at(4, 0)); q.lineTo(at(h, 0)); }
    else { q.startNewSubPath(at(-h, 0)); for (int i = 0; i < 4; ++i) { const float a = -h + (float) i * h * .5f, k = h * .5f; q.cubicTo(at(a, 11), at(a + k, 11), at(a + k, 0)); } }
    g.setColour(ink); g.strokePath(q, juce::PathStrokeType(2.2f, juce::PathStrokeType::mitered)); const String value = f == nib::Pulled ? "pulled" : f == nib::Shorted ? "shorted" : sized(nib::partValue(ring, p, v, 0), info.unit);
    if (lies) { text(g, info.name, m.x, m.y - 20, 10, kDim, 120, 0); text(g, value, m.x, m.y + 20, 12, changed ? kCream : c, 90, 0); } else { text(g, info.name, m.x + 16, m.y - 8, 10, kDim, 110, 0, Justification::centredLeft); text(g, value, m.x + 16, m.y + 7, 12, changed ? kCream : c, 90, 0, Justification::centredLeft); }
}
void Inside::paint(Graphics& g) {
    const auto c = kRingColour[ring]; g.setColour(kInk.withAlpha(.72f)); g.fillRoundedRectangle(getLocalBounds().toFloat().reduced(1), 10); g.setColour(c.withAlpha(.6f)); g.drawRoundedRectangle(getLocalBounds().toFloat().reduced(1.5f), 10, 1.4f);
    text(g, String("INSIDE THE ") + nib::kRingName[ring], 18, 23, 15, kCream, 300, .06f, Justification::centredLeft); rune(g, ring, { 26, 52 }, 22, c, 2.6f); text(g, String(nib::kRune[ring].name) + ", " + nib::kRune[ring].means, 42, 52, 10.5f, kDim, 250, 0, Justification::centredLeft);
    text(g, "BATTERY", 569, 64, 10, kCream, 80, .01f);
    // wires and amplifiers, leaving room for the parts that lie in them
    g.setColour(c.withAlpha(.85f)); auto run = [&](float x0, float x1, float y) { std::vector<std::pair<float, float>> gap; for (auto& s : kSpot[ring]) if (s.way == 0 && std::abs(s.y - y) < 1) gap.push_back({ s.x - 20, s.x + 20 }); std::sort(gap.begin(), gap.end()); float x = x0; for (auto& q : gap) if (q.first > x0 && q.second < x1) { g.drawLine(x, y, q.first, y, 2); x = q.second; } g.drawLine(x, y, x1, y, 2); };
    run(18, 268, kSig); run(18, 268, kCar); g.drawLine(268, kSig, 268, 190, 2); g.drawLine(268, 190, 284, 190, 2); g.drawLine(268, kCar, 268, 230, 2); g.drawLine(268, 230, 284, 230, 2); run(384, kPad[ring][3].x, kMid);
    for (auto& s : kSpot[ring]) { g.setColour(c.withAlpha(.85f));
        if (s.way == 1) { g.drawLine(s.x, s.y, s.x, s.y + 14, 2); g.drawLine(s.x, s.y + 54, s.x, s.y + 62, 2); ground(g, { s.x, s.y + 62 }, false); } if (s.way == 4) { g.drawLine(s.x, s.y, s.x, s.y + 14, 2); g.drawLine(s.x, s.y + 54, s.x, s.y + 62, 2); } if (s.way == 2) { g.drawLine(s.x, s.y, s.x, s.y - 14, 2); g.drawLine(s.x, s.y - 54, s.x, s.y - 62, 2); ground(g, { s.x, s.y - 62 }, true); }
        if (s.way == 3) { const float y = s.y < 120 ? kSig : kMid, w = s.x < 130 ? 30.f : 34.f; g.drawLine(s.x - w, y, s.x - w, s.y, 2); g.drawLine(s.x - w, s.y, s.x - 20, s.y, 2); g.drawLine(s.x + 20, s.y, s.x + w, s.y, 2); g.drawLine(s.x + w, s.y, s.x + w, y, 2); amplifier(g, { s.x, y }, 17); g.setColour(c); Path t; t.addTriangle(Pt(s.x - 17, y - 17), Pt(s.x - 17, y + 17), Pt(s.x + 17, y)); g.strokePath(t, juce::PathStrokeType(2.2f)); }
        if (s.way != 0 && s.way != 3) { g.setColour(c); g.fillEllipse(around({ s.x, s.y }, 3)); } }
    if (ring == nib::Maestro) { g.setColour(c.withAlpha(.85f)); g.drawLine(372, 292, 520, 292, 2); g.drawLine(450, kMid, 450, 292, 1.2f); text(g, "GATE", 352, 292, 10, kDim, 50, 0); }
    g.setGradientFill(ColourGradient(c.withAlpha(.2f + .4f * juce::jmin(1.f, std::sqrt(proc.engine.glow[ring].load()))), 334, kMid, kInk, 334, kMid + 56, true)); g.fillEllipse(around({ 334, kMid }, 52)); g.setColour(c); g.drawEllipse(around({ 334, kMid }, 52), 2); emblem(g, ring, { 334, kMid }, 31, c);
    text(g, "signal", 18, kSig + 37, 10.5f, kDim, 60, 0, Justification::centredLeft); text(g, "carrier", 18, kCar + 37, 10.5f, kDim, 60, 0, Justification::centredLeft); for (int p = 0; p < nib::kParts; ++p) drawPart(g, p, c);
    // outside points, and the other rings
    g.setColour(c.withAlpha(.25f)); g.drawLine(14, 366, 594, 366, 1); g.drawLine(14, kStripY - 30, 594, kStripY - 30, 1);
    for (int r = 0; r < nib::kRings; ++r) { const Pt m(38 + 76 * (float) r, kStripY); const bool on = r == ring; if (on) { g.setColour(kRingColour[r].withAlpha(.14f)); g.fillRoundedRectangle(m.x - 36, kStripY - 26, 72, 138, 6); } g.setColour(kRiver); g.fillEllipse(around(m, 22)); g.setColour(on ? kCream : kGoldDark); g.drawEllipse(around(m, 22), 1.6f); emblem(g, r, m, 12, kRingColour[r]); text(g, nib::kRingName[r], m.x, kStripY + 34, 9.5f, on ? kCream : kDim, 76, 0); if (on) text(g, "OPEN", m.x, kStripY + 80, 10, kRingColour[r], 60); }
    text(g, "S signal     C carrier     K core     O out          Press a point to touch it. Drag between two points to clip a wire.", 304, 579, 10.5f, kDim, 600, 0);
    for (int i = 0; i < nib::kAllPoints; ++i) { const auto p = point(i); const bool out = i >= nib::oPlus; const auto col = out ? kGold : kRingColour[i / nib::kPoints]; const float v = out ? .5f : lit[i]; if (v > .05f && !out) { g.setGradientFill(ColourGradient(col.withAlpha(.6f * v), p.x, p.y, col.withAlpha(0.f), p.x + 19, p.y, true)); g.fillEllipse(around(p, 19)); }
        g.setColour(kInk); g.fillEllipse(around(p, kPin + 1)); g.setColour(col.interpolatedWith(kInk, .35f - .35f * v)); g.fillEllipse(around(p, kPin)); g.setColour(i == over || i == finger ? kCream : kInk); g.drawEllipse(around(p, i == over || i == finger ? kPin + 2 : kPin - 2), i == over || i == finger ? 2.f : 1.f); static const char* letter[] = { "S", "C", "K", "O" }; if (!out) text(g, letter[i % nib::kPoints], p.x, p.y, 11, kInk, 20, 0); else text(g, nib::kOutsideName[i - nib::oPlus], p.x, p.y + 17, 9.5f, kGold, 76, 0); }
    if (finger >= 0) { const auto p = point(finger); g.setColour(Colour(0xfff0c8a8).withAlpha(.55f)); g.fillEllipse(around(p, 20)); }
    const auto w = proc.clips(); for (int i = 0; i < nib::kClips; ++i) if (w[(size_t) i].a >= 0 && wires[(size_t) i].there) drawWire(g, point(w[(size_t) i].a), point(w[(size_t) i].b), wires[(size_t) i].mid, kWire[i], proc.get(nib::Clip0 + i), true); if (carrying) drawWire(g, point(from), over >= 0 ? point(over) : mouse, handMid, moving >= 0 ? kWire[moving] : kCream, 1, false);
}

// ---- panel ----
void Panel::knob(int id, Rectangle<int> r, const String& caption, const String& tip, int ring) {
    auto* s = new learn::Slider(juce::Slider::RotaryHorizontalVerticalDrag, juce::Slider::NoTextBox); owned.add(s); const auto pid = String(nib::kParam[id].id); s->setTitle(nib::kParam[id].name); s->setTooltip(tip); s->setPopupDisplayEnabled(true, true, this); s->setRotaryParameters(juce::MathConstants<float>::pi * 1.2f, juce::MathConstants<float>::pi * 2.8f, true); s->setColour(juce::Slider::rotarySliderFillColourId, ring >= 0 ? kRingColour[ring] : kGold);
    s->setBounds(r); addAndMakeVisible(s); links.add(*s, { pid }); sliders.add(new juce::AudioProcessorValueTreeState::SliderAttachment(proc.apvts, pid, *s)); s->setDoubleClickReturnValue(true, nib::kParam[id].def); items.push_back({ s, id, ring, caption });
}
void Panel::list(int id, Rectangle<int> r, const String& tip, int ring) {
    auto* b = new learn::ComboBox(); owned.add(b); b->addItemList(juce::StringArray::fromTokens(nib::kParam[id].choices, "|", ""), 1); b->setTitle(nib::kParam[id].name); b->setTooltip(tip); b->setBounds(r); addAndMakeVisible(b); links.add(*b, { nib::kParam[id].id }); lists.add(new juce::AudioProcessorValueTreeState::ComboBoxAttachment(proc.apvts, nib::kParam[id].id, *b)); items.push_back({ b, id, ring, {} });
}
Panel::Panel(NibelungProcessor& p) : proc(p), band(p), stone(p), diodes1(p, 0), diodes2(p, 1), cables(p), inside(p) {
    using namespace nib; setLookAndFeel(&look); const int k = 62;
    { const auto b = kBoxes[0]; knob(Drive, { b.getX() + 12, b.getY() + 26, k, k }, "DRIVE", "How hard the sound hits every ring. Turn it up for dirt."); knob(Return, { b.getX() + 84, b.getY() + 26, k, k }, "RETURN", "Feeds the blended rings back into the input, so the ring bites its own tail. Plug something else into RETURN to feed that back instead."); knob(EchoTime, { b.getX() + 156, b.getY() + 26, k, k }, "ECHO", "Delays what comes back. At 0 it bites at once. With the shifter plugged into RETURN, every echo climbs or falls."); }
    for (int c = 0; c < 2; ++c) { const auto b = kBoxes[1 + c]; const int o = c ? Freq2 - Freq1 : 0, x = b.getX(), y = b.getY(); knob(Freq1 + o, { x + 12, y + 30, 112, 112 }, "FREQUENCY", "The pitch the rings multiply with. Below about 20 Hz you hear tremolo, above it new tones.");
        knob(Ratio1 + o, { x + 140, y + 30, k, k }, "RATIO", "When the carrier follows the keys or the input's pitch: how many times that pitch. 0.5, 1, 1.5 and 2 stay in tune, odd numbers ring like bells."); knob(ModAmt1 + o, { x + 214, y + 30, k, k }, "MODULATION", c ? "How far the follower moves this carrier, up to one and a half octaves. Plug anything into MOD to use that instead." : "How far the LFO moves this carrier, three octaves from end to end at full. Plug anything into MOD to use that instead.");
        list(Wave1 + o, { x + 140, y + 128, 160, 24 }, "The carrier's shape. Moog, Maestro and Analyzer are the not quite perfect sines of those three machines. Sidechain uses another track."); list(Follow1 + o, { x + 140, y + 158, 160, 24 }, "What sets the pitch: the big knob, MIDI notes, or the note you play into it."); }
    { const auto b = kBoxes[3]; const int x = b.getX(), y = b.getY(); knob(LfoRate, { x + 12, y + 26, k, k }, "RATE", "Speed of the slow oscillator, from one turn in 20 seconds to 30 a second."); knob(Spin, { x + 84, y + 26, k, k }, "SPIN", "The LFO swings the gold stone around the circle, from ring to ring. It does nothing while the stone sits in the middle."); list(LfoShape, { x + 158, y + 32, 84, 24 }, "Shape of the slow oscillator. Runes plays the inscription round the stone as a tune: one rune a turn, and with MODULATION full up, one place in the runic row is one semitone."); }
    { const auto b = kBoxes[4]; const int x = b.getX(), y = b.getY(); knob(EnvSens, { x + 12, y + 22, 54, 54 }, "SENSITIVITY", "How strongly your playing level drives the follower."); knob(EnvRelease, { x + 100, y + 22, 54, 54 }, "RELEASE", "How slowly the follower falls after a note."); }
    { const auto b = kBoxes[5]; const int x = b.getX(), y = b.getY(); knob(DownLevel, { x + 12, y + 22, 54, 54 }, "DOWN", "Bode's frequency shifter: everything moved down by the frequency of carrier 2. Only the lower half of a ring modulator's sound."); knob(UpLevel, { x + 78, y + 22, 54, 54 }, "UP", "Everything moved up by the frequency of carrier 2."); }
    { const auto b = kBoxes[6]; const int x = b.getX(), y = b.getY(); knob(BlendLevel, { x + 12, y + 26, k, k }, "RINGS", "How much of the eight rings you hear, next to the shifter."); knob(Tone, { x + 84, y + 26, k, k }, "TONE", "Takes the top off."); knob(Squelch, { x + 156, y + 26, k, k }, "SQUELCH", "Shuts the output while you are not playing, so no carrier whines through."); knob(StereoPhase, { x + 12, y + 118, k, k }, "STEREO", "Turns the carriers on the right side by up to half a cycle. With slow carriers the sound moves from side to side."); knob(Mix, { x + 84, y + 118, k, k }, "MIX", "Dry on the left, rings on the right, both full in the middle."); knob(Output, { x + 156, y + 118, k, k }, "LEVEL", "Output level."); }
    for (int r = 0; r < kRings; ++r) {
        const auto& s = kStory[r]; const int y = kBenchY + 36; int x = 452; auto add = [&](int id, const String& c, const String& t) { knob(id, { x, y, 66, 66 }, c, t, r); x += 90; };
        add(Level0 + r, "LEVEL", "How loud this ring is, in the blend and at its own output."); add(Sig0 + r, "SIGNAL", "How hard the signal drives this circuit."); add(Car0 + r, "CARRIER", "How hard the carrier drives this circuit."); add(TrimA0 + r, s.trimA, s.tipA); add(TrimB0 + r, s.trimB, s.tipB);
        if (r == Maestro) add(MaestroSquelch, "SQUELCH", "How loud you have to play before the output opens. 0 leaves it open."); if (r == Serge) add(SergeAmp, "INITIAL AMP", "0 is a ring modulator. Turning it up brings the signal back, until it is plain tremolo.");
        if (r < 2) list(Metal0 + r, { 1148, y + 2, 112, 24 }, "What the four rectifiers are made of. Copper oxide is from 1934, germanium is what Bode chose.", r); if (r == Arp) list(ArpDc, { 912, y + 21, 100, 24 }, "Switch S2 of the ARP 2600. DC lets very slow voltages through.", r);
    }
    filter.setClickingTogglesState(true); filter.setTooltip("The pedal's filter switch. In, it keeps only the lowest tones."); filter.setBounds(912, kBenchY + 57, 100, 26); addAndMakeVisible(filter); buttons.add(new juce::AudioProcessorValueTreeState::ButtonAttachment(proc.apvts, "afilter", filter)); links.add(filter, { "afilter" }); items.push_back({ &filter, AnalyzerFilter, Analyzer, {} });
    diodes1.setBounds(880, kBenchY + 12, 264, 126); diodes2.setBounds(diodes1.getBounds()); for (auto* d : { &diodes1, &diodes2 }) { d->setTooltip("Click a diode to turn it round, again to pull it out, again to put it back."); addAndMakeVisible(d); links.add(*d, [d] { return d->spots(); }); } items.push_back({ &diodes1, 0, Telephone, {} }); items.push_back({ &diodes2, 0, Bode, {} });
    stone.setBounds(around({ kCx, kCy }, kPool).toNearestInt()); stone.setTooltip("Drag the stone towards the rings you want to hear. The middle is all eight. Double-click to go back there."); addAndMakeVisible(stone); links.add(stone, { "x", "y" });
    band.setBounds(around({ kCx, kCy }, kBandOut + 2).toNearestInt()); addAndMakeVisible(band); band.pen.setBounds((int) kCx - 110, (int) kCy + 50, 220, 32); addChildComponent(band.pen);
    bypass.setClickingTogglesState(true); bypass.setBounds(1182, 15, 84, 26); bypass.setTooltip("Lets the sound through untouched."); addAndMakeVisible(bypass); buttons.add(new juce::AudioProcessorValueTreeState::ButtonAttachment(proc.apvts, "bypass", bypass)); links.add(bypass, { "bypass" });
    pull.setBounds(1062, 15, 112, 26); pull.setTooltip("Pulls every cable. Click again to put them back."); pull.onClick = [this] { const auto now = proc.patch(); if (pulledVersion == proc.patchVersion) { proc.rewire(pulled); pulledVersion = -1; } else if (now != NibelungProcessor::Patch {}) { pulled = now; proc.rewire({}); pulledVersion = proc.patchVersion; } }; addAndMakeVisible(pull); links.add(pull, { "!pull" });
    String group; int i = 1; for (auto& pr : presets()) { if (group != pr.group) { group = pr.group; presetBox.addSectionHeading(group); } presetBox.addItem(pr.name, i++); }
    presetBox.setTitle("Preset"); presetBox.setBounds(450, 14, 280, 28); presetBox.onChange = [this] { if (const int n = presetBox.getSelectedId(); n > 0 && n - 1 != proc.getCurrentProgram()) proc.setCurrentProgram(n - 1); }; presetBox.setSelectedId(proc.getCurrentProgram() + 1, juce::dontSendNotification); addAndMakeVisible(presetBox); links.add(presetBox, { "@sound", "@back", "@next" });
    back.setBounds(416, 14, 30, 28); next.setBounds(734, 14, 30, 28); back.setTitle("Previous preset"); next.setTitle("Next preset"); back.onClick = [this] { proc.setCurrentProgram((proc.getCurrentProgram() + proc.getNumPrograms() - 1) % proc.getNumPrograms()); }; next.onClick = [this] { proc.setCurrentProgram((proc.getCurrentProgram() + 1) % proc.getNumPrograms()); }; for (auto* b : { &back, &next }) addAndMakeVisible(b); links.add(back, { "@back" }); links.add(next, { "@next" });
    // sockets
    auto& o = cables.out; auto& n = cables.in; o[Normal] = { -999, -999 }; auto right = [](int box, int slot) { return Pt((float) kBoxes[box].getRight() - 56, (float) kBoxes[box].getY() + 22 + (float) slot * 34); };
    o[sInput] = right(0, 0); o[sSide] = right(0, 1); n[dReturn] = right(0, 2); for (int c = 0; c < 2; ++c) { const auto b = kBoxes[1 + c]; n[(size_t) (dMod1 + c)] = { (float) b.getX() + 30, (float) b.getBottom() - 26 }; o[(size_t) (sCar1 + c)] = { (float) b.getX() + 118, (float) b.getBottom() - 26 }; }
    o[sLfo] = right(3, 0); n[dSpin] = right(3, 1); o[sEnv] = right(4, 1); n[dShift] = right(5, 0); o[sDown] = right(5, 1); o[sUp] = right(5, 2); o[sBlend] = right(6, 0); n[dOut] = right(6, 2);
    for (int r = 0; r < kRings; ++r) { const auto c = coinPlace(r); double x, y; ringPlace(r, x, y); const float a = (float) std::atan2(x, y); auto at = [&](float off) { return c + Pt(std::sin(a + off), -std::cos(a + off)) * (kCoin + 21); }; n[(size_t) (dSig0 + r)] = at(-.62f); o[(size_t) (sRing0 + r)] = at(0); n[(size_t) (dCar0 + r)] = at(.62f); }
    cables.setBounds(0, 0, W, H); addAndMakeVisible(cables); cables.sync();
    inside.setBounds(336, 56, 608, 594); addChildComponent(inside); inside.wantsRing = [this](int r) { choose(r); }; links.add(inside, [this] { return inside.spots(); });
    lid.setBounds(316, kBenchY + 11, 122, 26); lid.setTooltip("Shows this ring's circuit. Swap its parts, pull them, short them, clip wires between any two points, or put a finger on it. The button is gold while anything is bent."); lid.onClick = [this] { open(!opened); }; addAndMakeVisible(lid); links.add(lid, { "!open" });
    chance.setBounds(662, 66, 112, 26); chance.setTooltip("Puts this ring back to stock, then bends it at random."); chance.onClick = [this] { inside.surprise(); }; addChildComponent(chance); links.add(chance, { "!surprise" });
    stock.setBounds(780, 66, 82, 26); stock.setTooltip("Every part back to its true value, every wire off, a fresh battery. Click again to bring the bends back."); addChildComponent(stock); links.add(stock, { "!stock" });
    stock.onClick = [this] { if (unbentVersion == proc.clipVersion && inside.stock()) { for (int k = Battery; k < kParams; ++k) proc.setParam(k, unbent[k]); proc.clip(unbent.clips); unbentVersion = -1; } else if (!inside.stock()) { unbent = proc.read(); inside.toStock(); unbentVersion = proc.clipVersion; } };
    knob(Battery, { 878, 58, 54, 54 }, "", "Every circuit runs from it. Below full, things clip early and the carriers sink. Below a third it starts to sputter."); battery = dynamic_cast<learn::Slider*>(owned.getLast()); battery->setVisible(false);
    setSize(W, H); choose(0); startTimerHz(40); timerCallback();
}
Panel::~Panel() { setLookAndFeel(nullptr); }
void Panel::choose(int r) { chosen = r; for (auto& i : items) if (i.ring >= 0) i.c->setVisible(i.ring == r); inside.choose(r); repaint(0, kBenchY, W, H - kBenchY); repaint(340, 50, 600, 606); }
void Panel::open(bool o) { opened = o; inside.setVisible(o); stone.setVisible(!o); band.setVisible(!o); band.pen.setVisible(false); cables.setVisible(!o); for (juce::Component* c : { (juce::Component*) &chance, (juce::Component*) &stock, (juce::Component*) battery }) { c->setVisible(o); c->toFront(false); } links.toFront(false); lid.setButtonText(o ? "CLOSE THE CASE" : "OPEN THE CASE"); repaint(); }
int Panel::coinAt(juce::Point<int> p) const { if (opened) return -1; for (int k = 0; k < nib::kRings; ++k) if (p.toFloat().getDistanceFrom(coinPlace(k)) < kCoin) return k; return -1; }
void Panel::mouseDown(const juce::MouseEvent& e) { if (e.eventComponent == this && !e.mods.isPopupMenu()) if (const int k = coinAt(e.getPosition()); k >= 0) choose(k); }
void Panel::mouseMove(const juce::MouseEvent& e) { const int k = coinAt(e.getPosition()); if (k != hovered) { hovered = k; setMouseCursor(k >= 0 ? juce::MouseCursor::PointingHandCursor : juce::MouseCursor::NormalCursor); repaint(340, 50, 600, 606); } }
void Panel::timerCallback() {
    cables.tick(); stone.tick(); for (int k = 0; k < nib::kRings; ++k) { const float v = juce::jmin(1.f, std::sqrt(proc.engine.glow[k].load()) * 1.1f), to = juce::jmax(v, glow[k] * .88f); if (std::abs(to - glow[k]) > .01f) { glow[k] = to; repaint(around(coinPlace(k), kCoin + 12).toNearestInt()); } }
    const float l[4] = { proc.engine.inLight, .5f + .5f * proc.engine.lfoLight, proc.engine.envLight, proc.engine.outLight }; static const int box[4] = { 0, 3, 4, 6 }; for (int i = 0; i < 4; ++i) if (std::abs(l[i] - lamps[i]) > .02f) { lamps[i] = l[i]; repaint(kBoxes[box[i]].withHeight(24)); }
    if (const bool b = !inside.stock(); b != lid.getToggleState()) lid.setToggleState(b, juce::dontSendNotification);
    if (opened) { inside.tick(); const bool back2 = unbentVersion == proc.clipVersion && inside.stock(); if (back2 != (stock.getButtonText() != "STOCK")) stock.setButtonText(back2 ? "PUT BACK" : "STOCK"); }
    band.tick(); String t = opened ? inside.hint() : cables.hint(); if (t.isEmpty() && !opened) t = band.hint(); if (t.isEmpty() && hovered >= 0) t = String(nib::kRingName[hovered]) + ". Its rune is " + nib::kRune[hovered].name + ", " + nib::kRune[hovered].means + "."; if (t.isEmpty()) if (const char* q = nib::presets()[(size_t) proc.getCurrentProgram()].tale) t = q; if (t != hintText) { hintText = t; repaint(772, 6, 286, 44); } if (!presetBox.isPopupActive() && presetBox.getSelectedId() != proc.getCurrentProgram() + 1) presetBox.setSelectedId(proc.getCurrentProgram() + 1, juce::dontSendNotification);
    const bool canPut = pulledVersion == proc.patchVersion; if (canPut != (pull.getButtonText() != "PULL CABLES")) pull.setButtonText(canPut ? "PUT BACK" : "PULL CABLES");
}
void Panel::coin(Graphics& g, int k) {
    const auto c = coinPlace(k); const float v = glow[k], r = kCoin; const auto col = kRingColour[k]; const bool on = k == chosen; if (v > .02f) { g.setGradientFill(ColourGradient(col.withAlpha(.55f * v), c.x, c.y, col.withAlpha(0.f), c.x + r + 12, c.y, true)); g.fillEllipse(around(c, r + 12)); }
    g.setGradientFill(ColourGradient(Colour(0xfff6dc92), c.x - r * .6f, c.y - r * .8f, Colour(0xff6f4f17), c.x + r * .6f, c.y + r * .8f, false)); g.fillEllipse(around(c, r)); for (int i = 0; i < 16; ++i) { const float a = (float) i * .3927f - .17f; cell(g, c, r - 7.5f, r - 2, a, a + .34f, i % 4 == 0 ? kTurquoise : kGarnet, v); } g.setGradientFill(ColourGradient(Colour(0xff3a2c27).interpolatedWith(col, .28f * v), c.x, c.y - r, kInk, c.x, c.y + r, false)); g.fillEllipse(around(c, r - 9)); if (on || k == hovered) { g.setColour(on ? kCream : kCream.withAlpha(.5f)); g.drawEllipse(around(c, r + 1.5f), 2.4f); }
    rune(g, k, c + Pt(0, -13), 27, col.interpolatedWith(juce::Colours::white, .35f * v), 3.2f); text(g, nib::kRingName[k], c.x, c.y + 11, 9.5f, kCream, 74, 0); text(g, k == nib::Serge ? "1970s" : nib::kRingYear[k], c.x, c.y + 23, 9.5f, kDim, 60, 0);
}
void Panel::metalwork(Graphics& g) {                               // everything that never moves: iron plates with bosses, and the gold ring with its garnets
    g.setGradientFill(ColourGradient(kRiver, (float) W / 2, 260, kDeep, 0, (float) H, true)); g.fillAll(); juce::Random grain(436); for (int i = 0; i < 5200; ++i) { const float x = grain.nextFloat() * W, y = grain.nextFloat() * H; g.setColour((grain.nextBool() ? juce::Colours::white : juce::Colours::black).withAlpha(.025f + .03f * grain.nextFloat())); g.drawLine(x, y, x + 2 + 12 * grain.nextFloat(), y + 1.5f * grain.nextFloat(), .8f); }
    g.setColour(kGold); g.setFont(font(27, .16f)); g.drawText("NIBELUNG", 16, 8, 220, 36, Justification::centredLeft); const auto w = nib::carve("nibelung"); for (int i = 0; i < nib::lettersIn(w); ++i) rune(g, w[(size_t) i], { 232 + 17 * (float) i, 19 }, 16, kGold, 1.9f); text(g, "RING OF THE BURGUNDIANS", 225, 38, 8.5f, kDim, 200, .02f, Justification::centredLeft);
    for (float x : { 14.f, 954.f }) steps(g, { x + 2, 50, 308, 6 }, kGold.withAlpha(.5f));
    auto plate = [&](Rectangle<float> b, Colour line) { g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillRoundedRectangle(b.translated(1, 3), 7); g.setGradientFill(ColourGradient(Colour(0xff221c19), b.getX(), b.getY(), Colour(0xff0f0c0b), b.getX(), b.getBottom(), false)); g.fillRoundedRectangle(b, 7); g.setColour(line); g.drawRoundedRectangle(b.reduced(.8f), 7, 1.5f); g.setColour(kSteel.withAlpha(.16f)); g.drawRoundedRectangle(b.reduced(4), 5, 1); for (float x : { b.getX() + 5.5f, b.getRight() - 5.5f }) for (float y : { b.getY() + 5.5f, b.getBottom() - 5.5f }) boss(g, { x, y }, 3.6f); };
    for (int i = 0; i < 7; ++i) { const auto b = kBoxes[i].toFloat(); plate(b, kGold.withAlpha(.55f)); text(g, kBoxName[i], b.getX() + 16, b.getY() + 14, 12.5f, kGold, 130, .08f, Justification::centredLeft); } plate({ 14, (float) kBenchY, (float) W - 28, 142 }, kGold.withAlpha(.3f));
}
void Panel::paint(Graphics& g) {
    using namespace nib; if (backdrop.isNull()) { backdrop = juce::Image(juce::Image::RGB, 2 * W, 2 * H, true); Graphics q(backdrop); q.addTransform(juce::AffineTransform::scale(2)); metalwork(q); }
    g.setImageResamplingQuality(Graphics::mediumResamplingQuality); g.setOpacity(1); g.drawImage(backdrop, getLocalBounds().toFloat());
    if (hintText.isNotEmpty()) { g.setColour(kGold); g.setFont(font(11.5f, 0)); g.drawFittedText(hintText, 776, 8, 278, 42, Justification::centredLeft, 3, .9f); }
    auto lamp = [&](int b, float v, Colour c) { const Pt p((float) kBoxes[b].getX() + 126, (float) kBoxes[b].getY() + 13); g.setColour(kInk); g.fillEllipse(around(p, 6)); g.setColour(c.withAlpha(.15f + .85f * juce::jlimit(0.f, 1.f, v))); g.fillEllipse(around(p, 4.5f)); };
    lamp(0, lamps[0] * 1.6f, lamps[0] > .8f ? Colour(0xffff4a2e) : lamps[0] > .35f ? Colour(0xffffc13d) : Colour(0xff6fe07a)); lamp(3, lamps[1], sourceColour(sLfo)); lamp(4, lamps[2], sourceColour(sEnv)); lamp(6, lamps[3] * 1.6f, lamps[3] > .99f ? Colour(0xffff4a2e) : Colour(0xff6fe07a));
    if (!opened) {
    // the great ring, and its eight coins
    const Pt c(kCx, kCy); if (ringArt.isNull()) { ringArt = juce::Image(juce::Image::ARGB, 960, 960, true); Graphics q(ringArt); q.addTransform(juce::AffineTransform::scale(2)); const Pt m(240, 240); q.setColour(juce::Colours::black.withAlpha(.35f)); q.drawEllipse(around(m + Pt(3, 7), kOrbit), 20); q.setGradientFill(ColourGradient(Colour(0xfff8de96), m.x - 150, m.y - 180, Colour(0xff77541a), m.x + 150, m.y + 200, false)); q.drawEllipse(around(m, kOrbit), 20);
        for (int i = 0; i < 96; ++i) { const float a = (float) i * .0654498f + .0045f; cell(q, m, kOrbit - 6, kOrbit + 6, a, a + .0564f, i % 6 == 2 || i % 6 == 3 ? kTurquoise : kGarnet, 0); } q.setColour(Colour(0xff4d3510)); for (float r : { 10.f, -10.f }) q.drawEllipse(around(m, kOrbit + r), 1.2f); for (int i = 0; i < 180; ++i) { const float a = (float) i * .0349066f; for (float r : { kOrbit - 8, kOrbit + 8 }) { q.setColour(Colour(0xfffff0c0).withAlpha(.55f)); q.fillEllipse(around(m + Pt(std::sin(a), -std::cos(a)) * r, 1)); } } }
    g.setOpacity(1); g.drawImage(ringArt, Rectangle<float>(480, 480).withCentre(c));
    for (int k = 0; k < kRings; ++k) coin(g, k); }
    // sockets: outputs are gold, inputs are steel
    auto socket = [&](Pt p, bool out, const String& s, Pt label) { g.setColour(juce::Colours::black.withAlpha(.5f)); g.fillEllipse(around(p + Pt(1, 2), 10)); g.setColour(out ? kGold : kSteel); g.fillEllipse(around(p, 9)); g.setColour(out ? kGoldDark : Colour(0xff4f5a5d)); g.drawEllipse(around(p, 7), 1.3f); g.setColour(kInk); g.fillEllipse(around(p, 5)); if (s.isNotEmpty()) text(g, s, label.x, label.y, 9.5f, out ? kGold : kSteel, 64, .02f); };
    if (!opened) for (int k = 0; k < kRings; ++k) { const auto m = coinPlace(k); auto lab = [&](Pt p) { const auto d = p - m; return p + d * (14.5f / d.getDistanceFromOrigin()) + Pt(d.x > 30 ? 2.f : d.x < -30 ? -2.f : 0.f, 0); }; const auto s = cables.in[(size_t) (dSig0 + k)], q = cables.in[(size_t) (dCar0 + k)], o = cables.out[(size_t) (sRing0 + k)]; socket(s, false, "S", lab(s)); socket(q, false, "C", lab(q)); socket(o, true, "OUT", lab(o) + (std::abs(o.x - m.x) > 30 ? Pt(o.x > m.x ? 6.f : -6.f, 0) : Pt())); }
    struct L { bool out; int i; const char* s; }; for (auto& l : { L { true, sInput, "INPUT" }, L { true, sSide, "SIDE" }, L { false, dReturn, "RETURN" }, L { true, sLfo, "OUT" }, L { false, dSpin, "SPIN" }, L { true, sEnv, "OUT" }, L { false, dShift, "IN" }, L { true, sDown, "DOWN" }, L { true, sUp, "UP" }, L { true, sBlend, "RINGS" }, L { false, dOut, "HEAR" }, L { false, dMod1, "MOD" }, L { false, dMod2, "MOD" }, L { true, sCar1, "OUT" }, L { true, sCar2, "OUT" } }) { const auto p = l.out ? cables.out[(size_t) l.i] : cables.in[(size_t) l.i]; const bool car = l.i == (l.out ? (int) sCar1 : (int) dMod1) || l.i == (l.out ? (int) sCar2 : (int) dMod2); socket(p, l.out, l.s, car ? p + Pt(0, 17) : p + Pt(31, 0)); }
    if (!opened) text(g, "S  signal in     C  carrier in", 442, 636, 9.5f, kDim, 200, 0);
    // the bench
    const auto& s = kStory[chosen]; const auto col = kRingColour[chosen]; const Rectangle<float> b(14, (float) kBenchY, (float) W - 28, 142); g.setColour(col.withAlpha(.7f)); g.drawRoundedRectangle(b.reduced(.8f), 7, 1.5f); emblem(g, chosen, { 56, (float) kBenchY + 40 }, 25, col);
    text(g, kRingName[chosen], 100, (float) kBenchY + 24, 19, kCream, 330, .06f, Justification::centredLeft); text(g, s.full, 100, (float) kBenchY + 46, 12, col, 340, 0, Justification::centredLeft); g.setColour(kDim); g.setFont(font(12.5f, 0)); g.drawFittedText(s.about, 30, kBenchY + 62, 396, 50, Justification::topLeft, 3, 1.f); rune(g, chosen, { 36, (float) kBenchY + 125 }, 15, kGold, 1.9f); text(g, String("Its rune is ") + kRune[chosen].name + ": " + kRune[chosen].means, 50, (float) kBenchY + 125, 11.5f, kGold, 360, 0, Justification::centredLeft);
    for (auto& i : items) if (i.caption.isNotEmpty() && i.c->isVisible()) text(g, i.caption, (float) i.c->getBounds().getCentreX(), (float) i.c->getBottom() + 8, i.ring >= 0 ? 10.f : 10.5f, kCream, 120, .01f);
    if (chosen < 2) { text(g, "SIGNAL", 910, (float) kBenchY + 8, 8.5f, kDim, 60); text(g, chosen ? "CARRIER" : "OUT", 1114, (float) kBenchY + 8, 8.5f, kDim, 60); text(g, "RECTIFIERS", 1204, (float) kBenchY + 76, 10, kCream, 120, .01f); g.setColour(kDim); g.setFont(font(10.5f, 0)); g.drawFittedText("Click a diode to flip it or pull it out", 1150, kBenchY + 88, 108, 44, Justification::centredTop, 3); }
}
NibelungEditor::NibelungEditor(NibelungProcessor& p) : AudioProcessorEditor(p), panel(p) { addAndMakeVisible(panel); setResizable(true, true); getConstrainer()->setFixedAspectRatio((double) Panel::W / Panel::H); setResizeLimits(Panel::W / 2, Panel::H / 2, Panel::W * 2, Panel::H * 2); setSize(Panel::W, Panel::H); }
