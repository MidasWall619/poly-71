#include "PluginEditor.h"
#include "BinaryData.h"

namespace {
using juce::Colour; using juce::Justification; using juce::Rectangle;
const Colour kCase { 0xff2b2e33 }, kBlue { 0xff24507f }, kBlue2 { 0xff1c4068 }, kSilver { 0xffd5dbe0 }, kBlack { 0xff0d0f12 }, kWhite { 0xfff4f6f7 }, kLed { 0xffff4a2e }, kAmber { 0xffffb13d };
juce::Font font(float h, float track = .04f) { static const auto t = juce::Typeface::createSystemTypefaceFor(BinaryData::MontserratSemiBold_ttf, BinaryData::MontserratSemiBold_ttfSize); return juce::Font(juce::FontOptions(t).withHeight(h)).withExtraKerningFactor(track); }
void text(juce::Graphics& g, const juce::String& s, float cx, float cy, float h, Colour c = kWhite, float width = 240, float track = .04f) { g.setColour(c); g.setFont(font(h, track)); g.drawText(s, Rectangle<float>(width, h + 6).withCentre({cx, cy}), Justification::centred, false); }
void wave(juce::Graphics& g, Rectangle<float> r, bool square) {
    juce::Path p; const float x = r.getX(), w = r.getWidth(), t = r.getY(), b = r.getBottom(), m = r.getCentreY();
    if (square) { p.startNewSubPath(x, b); p.lineTo(x, t); p.lineTo(x + w * .5f, t); p.lineTo(x + w * .5f, b); p.lineTo(x + w, b); p.lineTo(x + w, t); }
    else { p.startNewSubPath(x, m); p.cubicTo(x + w * .2f, t - 3, x + w * .3f, t - 3, x + w * .5f, m); p.cubicTo(x + w * .7f, b + 3, x + w * .8f, b + 3, x + w, m); }
    g.strokePath(p, juce::PathStrokeType(2.f));
}
// Panel geometry. The Bi-Phase view keeps the proportions of the panel drawing in the owner's manual.
constexpr int kTop = 58, kFoot = 668;
Rectangle<int> genBox(bool quad, int i) { if (quad) return {16 + i * 288, kTop + 8, 280, 172}; return i == 0 ? Rectangle<int>(16, kTop + 8, 690, 172) : Rectangle<int>(720, kTop + 8, 444, 172); }
Rectangle<int> phBox(bool quad, int p) { if (quad) return {16 + p * 288, kTop + 190, 280, 412}; return p == 0 ? Rectangle<int>(16, kTop + 190, 438, 412) : Rectangle<int>(468, kTop + 190, 696, 412); }
const char* kLetters[] = {"A", "B", "C", "D"};
}

Look::Look() {
    setColour(juce::ComboBox::backgroundColourId, kBlack); setColour(juce::ComboBox::textColourId, kWhite); setColour(juce::ComboBox::outlineColourId, kSilver.withAlpha(.5f)); setColour(juce::ComboBox::arrowColourId, kSilver);
    setColour(juce::PopupMenu::backgroundColourId, kBlack); setColour(juce::PopupMenu::textColourId, kWhite); setColour(juce::PopupMenu::highlightedBackgroundColourId, kBlue); setColour(juce::PopupMenu::highlightedTextColourId, kWhite); setColour(juce::PopupMenu::headerTextColourId, kAmber);
}
juce::Typeface::Ptr Look::getTypefaceForFont(const juce::Font& f) { return f.getTypefaceName() == juce::Font::getDefaultSansSerifFontName() ? font(12).getTypefacePtr() : LookAndFeel_V4::getTypefaceForFont(f); }
juce::Font Look::getComboBoxFont(juce::ComboBox&) { return font(14, 0); }
juce::Font Look::getPopupMenuFont() { return font(14.5f, 0); }

void Look::drawRotarySlider(juce::Graphics& g, int x, int y, int w, int h, float pos, float a0, float a1, juce::Slider& s) {
    const auto area = Rectangle<int>(x, y, w, h).toFloat(); const float cx = area.getCentreX(), cy = area.getCentreY(), r = juce::jmin(area.getWidth(), area.getHeight()) * .5f, a = a0 + pos * (a1 - a0);
    const bool big = r > 40; const float k = r * (big ? .62f : .74f);
    if (big) {                                                  // numbered like the original dials: 1 to 10, or 0 to 10
        const int lo = juce::roundToInt(s.getMinimum()), n = 10 - lo; g.setFont(font(12.5f, 0));
        for (int i = 0; i <= n; ++i) { const float t = a0 + (float)i / (float)n * (a1 - a0), sx = std::sin(t), sy = -std::cos(t); g.setColour(kWhite); g.drawLine(cx + sx * r * .69f, cy + sy * r * .69f, cx + sx * r * .77f, cy + sy * r * .77f, 1.6f); g.drawText(juce::String(lo + i), Rectangle<float>(22, 14).withCentre({cx + sx * r * .9f, cy + sy * r * .9f}), Justification::centred, false); }
    } else { g.setColour(kSilver.withAlpha(.35f)); juce::Path p; p.addCentredArc(cx, cy, r * .92f, r * .92f, 0, a0, a1, true); g.strokePath(p, juce::PathStrokeType(2)); g.setColour(kAmber); juce::Path q; const float z = s.getMinimum() < 0 ? .5f * (a0 + a1) : a0; q.addCentredArc(cx, cy, r * .92f, r * .92f, 0, juce::jmin(z, a), juce::jmax(z, a), true); g.strokePath(q, juce::PathStrokeType(2)); }
    g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillEllipse(cx - k + 2, cy - k + 5, 2 * k, 2 * k);
    juce::Path skirt; for (int i = 0; i < 72; ++i) { const float t = (float)i / 72 * juce::MathConstants<float>::twoPi + a, q = i % 2 ? k : k * .965f; const juce::Point<float> pt(cx + std::sin(t) * q, cy - std::cos(t) * q); i ? skirt.lineTo(pt) : skirt.startNewSubPath(pt); } skirt.closeSubPath();
    g.setColour(kBlack); g.fillPath(skirt);
    g.setGradientFill(juce::ColourGradient(Colour(0xff42474e), cx, cy - k, Colour(0xff17191d), cx, cy + k, false)); g.fillEllipse(cx - k * .8f, cy - k * .8f, k * 1.6f, k * 1.6f);
    g.setColour(kWhite); g.drawLine(cx + std::sin(a) * k * .15f, cy - std::cos(a) * k * .15f, cx + std::sin(a) * k * .94f, cy - std::cos(a) * k * .94f, big ? 4.f : 2.6f);
    if (s.hasKeyboardFocus(false)) { g.setColour(kAmber); g.drawEllipse(cx - k, cy - k, 2 * k, 2 * k, 1.5f); }
}
void Look::drawLinearSlider(juce::Graphics& g, int x, int y, int w, int h, float pos, float, float, juce::Slider::SliderStyle, juce::Slider&) {
    const auto t = Rectangle<int>(x - 8, y + h / 2 - 4, w + 16, 8).toFloat(); g.setColour(kBlack); g.fillRoundedRectangle(t, 4);
    const auto b = Rectangle<float>(26, (float)h - 6).withCentre({pos, (float)y + (float)h * .5f}); g.setGradientFill(juce::ColourGradient(Colour(0xff6a717a), 0, b.getY(), Colour(0xff30343a), 0, b.getBottom(), false)); g.fillRoundedRectangle(b, 4);
    g.setColour(kWhite); g.fillRect(b.withSizeKeepingCentre(2, b.getHeight() - 8));
}

Selector::Selector(juce::RangedAudioParameter& p, Style st, std::vector<Option> o, const juce::String& title) : style(st), options(std::move(o)), att(p, [this, &p](float v) { juce::ignoreUnused(p); value = juce::roundToInt(v); repaint(); }) {
    setTitle(title); setWantsKeyboardFocus(true); setMouseCursor(juce::MouseCursor::PointingHandCursor); att.sendInitialUpdate();
}
int Selector::index() const {                      // nearest option at or below: the Bi-Phase view folds the extra positions
    int best = 0; for (int i = 0; i < (int)options.size(); ++i) { if (options[(size_t)i].value == value) return i; if (options[(size_t)i].value < value) best = i; } return best;
}
void Selector::choose(int i) { att.setValueAsCompleteGesture((float)options[(size_t)juce::jlimit(0, (int)options.size() - 1, i)].value); }
bool Selector::keyPressed(const juce::KeyPress& k) {
    const int n = (int)options.size();
    if (k == juce::KeyPress::spaceKey || k == juce::KeyPress::returnKey) { choose((index() + 1) % n); return true; }
    if (k == juce::KeyPress::rightKey || k == juce::KeyPress::upKey) { choose(index() + 1); return true; }
    if (k == juce::KeyPress::leftKey || k == juce::KeyPress::downKey) { choose(index() - 1); return true; }
    return false;
}
std::vector<learn::Spot> Selector::spots(const juce::String& id) const {
    if (style != Row || options.size() < 3) return {{getLocalBounds(), {id}}};
    std::vector<learn::Spot> v; const int n = (int)options.size(); for (int i = 0; i < n; ++i) { const int x = i * getWidth() / n; v.push_back({{x, 0, (i + 1) * getWidth() / n - x, getHeight()}, {id + "=" + juce::String(options[(size_t)i].value), id}}); } return v;
}
void Selector::mouseDown(const juce::MouseEvent& e) {
    if (e.mods.isPopupMenu()) return;
    const int n = (int)options.size();
    if (style == Rocker) { choose(1 - index()); return; }
    if (style == Row) { choose(e.x * n / juce::jmax(1, getWidth())); return; }
    const float dx = (float)e.x - (float)getWidth() * .5f; const bool label = (float)e.y < (float)getHeight() * .42f;
    choose(label ? (dx < -(float)getWidth() * .17f ? 0 : dx > (float)getWidth() * .17f ? n - 1 : 1) : (index() + 1) % n);
}
void Selector::paint(juce::Graphics& g) {
    const auto r = getLocalBounds().toFloat(); const int n = (int)options.size(), at = index(); const bool focus = hasKeyboardFocus(false);
    if (style == Rocker) {
        const float w = 30, h = 62; const auto b = Rectangle<float>(w, h).withCentre(r.getCentre());
        auto label = [&](int i, float cy) { const auto& s = options[(size_t)i].text; g.setColour(kWhite); if (s == "~" || s == "#") wave(g, Rectangle<float>(20, 9).withCentre({r.getCentreX(), cy}), s == "#"); else text(g, s, r.getCentreX(), cy, 12); };
        label(0, b.getY() - 12); label(1, b.getBottom() + 12);
        g.setColour(kSilver); g.fillRoundedRectangle(b.expanded(2.5f), 4); g.setColour(kBlack); g.fillRoundedRectangle(b, 3);
        const auto press = at == 0 ? b.withHeight(h / 2) : b.withTop(b.getCentreY()), up = at == 0 ? b.withTop(b.getCentreY()) : b.withHeight(h / 2);
        g.setColour(Colour(0xff4b5159)); g.fillRoundedRectangle(up.reduced(2), 2); g.setColour(Colour(0xff1a1d21)); g.fillRoundedRectangle(press.reduced(2), 2);
        g.setColour(kAmber); g.fillEllipse(Rectangle<float>(6, 6).withCentre(press.getCentre()));
        if (focus) { g.setColour(kAmber); g.drawRoundedRectangle(b.expanded(3), 4, 1.5f); }
    } else if (style == Pointer) {
        const float k = 31, cx = r.getCentreX(), cy = r.getBottom() - k - 8;
        for (int i = 0; i < n; ++i) { const float a = (float)(i - 1) * .62f, sx = std::sin(a), sy = -std::cos(a); g.setColour(kWhite); g.drawLine(cx + sx * (k + 4), cy + sy * (k + 4), cx + sx * (k + 10), cy + sy * (k + 10), 1.6f); text(g, options[(size_t)i].text, cx + (float)(i - 1) * r.getWidth() * .335f, cy + sy * (k + 10) - (i == 1 ? 12.f : 6.f), 12, i == at ? kAmber : kWhite, 70); }
        g.setColour(juce::Colours::black.withAlpha(.35f)); g.fillEllipse(cx - k + 2, cy - k + 4, 2 * k, 2 * k); g.setColour(Colour(0xff050607)); g.fillEllipse(cx - k, cy - k, 2 * k, 2 * k); g.setGradientFill(juce::ColourGradient(Colour(0xff4a4f57), cx, cy - k, Colour(0xff1a1c20), cx, cy + k, false)); g.fillEllipse(cx - k * .8f, cy - k * .8f, k * 1.6f, k * 1.6f);
        const float a = (float)(at - 1) * .62f; g.setColour(kWhite); g.drawLine(cx, cy, cx + std::sin(a) * k * .94f, cy - std::cos(a) * k * .94f, 4); if (focus) { g.setColour(kAmber); g.drawEllipse(cx - k, cy - k, 2 * k, 2 * k, 1.5f); }
    } else {
        const float w = r.getWidth() / (float)n;
        for (int i = 0; i < n; ++i) { const auto b = Rectangle<float>(r.getX() + (float)i * w, r.getY(), w, r.getHeight()).reduced(1.5f, 1); const bool lit = i == at; g.setColour(lit ? kAmber : Colour(0xff2a2e34)); g.fillRoundedRectangle(b, 3); const auto& s = options[(size_t)i].text; g.setColour(lit ? kBlack : kWhite); if (s == "~" || s == "#") wave(g, Rectangle<float>(22, 9).withCentre(b.getCentre()), s == "#"); else { g.setFont(font(12, .01f)); g.drawFittedText(s, b.toNearestInt().reduced(2, 0), Justification::centred, 1, .8f); } }
        if (focus) { g.setColour(kWhite); g.drawRoundedRectangle(r.reduced(.7f), 3, 1.2f); }
    }
}

juce::Slider& Panel::knob(const juce::String& id, const juce::String& tip) {
    auto* s = sliders.add(new learn::Slider(juce::Slider::RotaryHorizontalVerticalDrag, juce::Slider::NoTextBox)); s->setTitle(proc.apvts.getParameter(id)->getName(64)); s->setTooltip(tip); s->setPopupDisplayEnabled(true, true, this);
    s->setRotaryParameters(juce::MathConstants<float>::pi * 1.17f, juce::MathConstants<float>::pi * 2.83f, true); addAndMakeVisible(s); links.add(*s, {id}); atts.add(new juce::AudioProcessorValueTreeState::SliderAttachment(proc.apvts, id, *s)); return *s;
}
Selector& Panel::pick(const juce::String& id, Selector::Style st, std::vector<Selector::Option> o, const juce::String& title, const juce::String& tip) {
    auto* s = selectors.add(new Selector(*proc.apvts.getParameter(id), st, std::move(o), title)); s->setTooltip(tip); addAndMakeVisible(s); links.add(*s, [s, id] { return s->spots(id); }); return *s;
}

Panel::Panel(QuadPhaseProcessor& p) : proc(p), quadAtt(*p.apvts.getParameter("quad"), [this](float v) { quad = v > .5f; arrange(); }) {
    setLookAndFeel(&look);
    const juce::String srcTip = "Which sweep moves this phasor: one of the sweep generators, or the PEDAL slider.", syncTip = "Where this phasor sits in the sweep. 180 is the original REV switch. 90 and 270 are new in the Quad-Phase.";
    for (int i = 0; i < 4; ++i) {
        const auto n = juce::String(i + 1);
        rate[i] = &knob("rate" + n, "Sweep speed, from about ten seconds a cycle to 20 cycles a second.");
        shape[i] = &pick("shape" + n, Selector::Rocker, {{"~", 0}, {"#", 1}}, "Shape " + n, "Smooth sweep, or a jump between the two ends.");
    }
    rateCtl = &pick("ratectl", Selector::Rocker, {{"MAN", 0}, {"PED", 1}}, "Rate 1 control", "PED: the PEDAL slider sets the speed of generator 1.");
    for (int i = 0; i < 4; ++i) {
        const juce::String l = kLetters[i];
        depth[i] = &knob("depth" + l, "How far the sweep travels. The manual finds slow sweeps smoothest at about 8."); fb[i] = &knob("fb" + l, "Turns the dips into singing peaks. At 0 it is a plain phaser.");
        foot[i] = &pick("on" + l, Selector::Row, {{"OFF", 0}, {"ON", 1}}, "Phasor " + l + " footswitch", "Footswitch for phasor " + l + ". It fades in and out, because the original switches with a photocell.");
        qSrc[i] = &pick("src" + l, Selector::Row, {{"1", 0}, {"2", 1}, {"3", 2}, {"4", 3}, {"PED", 4}}, "Sweep " + l, srcTip);
        qSync[i] = &pick("sync" + l, Selector::Row, {{"0", 0}, {"90", 1}, {"180", 2}, {"270", 3}}, "Sweep sync " + l, syncTip);
        qIn[i] = i ? &pick("in" + l, Selector::Row, {{"IN A", 0}, {"OUT " + juce::String(kLetters[i - 1]), 1}, {"IN B", 2}}, "Phasor " + l + " input", "IN A: the track. OUT: chained after the phasor before. IN B: the right side of a stereo track, while IN A becomes the left side.") : nullptr;
    }
    biSrcA = &pick("srcA", Selector::Rocker, {{"GEN 1", 0}, {"PED", 4}}, "Sweep A", "Sweep phasor A from generator 1 or from the PEDAL slider.");
    biSrcB = &pick("srcB", Selector::Pointer, {{"GEN 1", 0}, {"GEN 2", 1}, {"PED", 4}}, "Sweep B", "Sweep phasor B from either generator or from the PEDAL slider.");
    biSync = &pick("syncB", Selector::Rocker, {{"NORM", 0}, {"REV", 2}}, "Sweep sync", "REV: phasor B sweeps down while A sweeps up.");
    biIn = &pick("inB", Selector::Pointer, {{"IN A", 0}, {"OUT A", 1}, {"IN B", 2}}, "Phasor B input", "IN A: both phasors get the track, A comes out left and B right. OUT A: B follows A, for the deepest phasing. IN B: left side through A, right side through B.");
    mode = &pick("quad", Selector::Row, {{"BI-PHASE", 0}, {"QUAD-PHASE", 1}}, "Bi-Phase or Quad-Phase", "Bi-Phase: the original two phasors and two sweep generators. Quad-Phase: four of each.");
    bypass = &pick("bypass", Selector::Row, {{"EFFECT", 0}, {"BYPASS", 1}}, "Bypass", "BYPASS returns the track untouched. The footswitches still pass sound through the circuit's own clean path.");
    pedal = &knob("pedal", "The foot pedal. It works wherever a switch says PED. Automate it from Ableton."); pedal->setSliderStyle(juce::Slider::LinearHorizontal);
    spread = &knob("spread", "How unevenly matched the photocells and capacitors are. 0 is a perfect unit, about 3 is a normal one."); input = &knob("input", "How hard the track drives the circuit. Turn it down if loud, resonant settings distort."); output = &knob("output", "Output level.");
    pedal->setBounds(150, 700, 300, 34); spread->setBounds(560, 688, 54, 54); input->setBounds(690, 688, 54, 54); output->setBounds(820, 688, 54, 54); bypass->setBounds(966, 703, 190, 28);
    mode->setBounds(400, 15, 250, 28); int i = 1; bool wasQuad = false; presetBox.getRootMenu()->addSectionHeader("BI-PHASE");
    for (auto& pr : qp::presets()) { const juce::String s = pr.name; if (s.startsWith("Quad") && !wasQuad) { presetBox.getRootMenu()->addSectionHeader("QUAD-PHASE"); wasQuad = true; } presetBox.addItem(s, i++); }
    presetBox.setSelectedId(proc.getCurrentProgram() + 1, juce::dontSendNotification); presetBox.setTitle("Preset"); presetBox.setBounds(850, 15, 306, 28); presetBox.onChange = [this] { proc.setCurrentProgram(presetBox.getSelectedId() - 1); }; addAndMakeVisible(presetBox); links.add(presetBox, {"@sound", "@back", "@next"});
    setSize(W, H); quadAtt.sendInitialUpdate(); startTimerHz(30); timerCallback();
}
Panel::~Panel() { setLookAndFeel(nullptr); }

void Panel::arrange() {
    const int k = 128;
    for (int i = 0; i < 4; ++i) {
        const bool show = quad || i < 2; const auto b = genBox(quad, i), q = phBox(quad, i);
        for (auto* c : std::initializer_list<juce::Component*>{rate[i], shape[i], depth[i], fb[i], foot[i]}) c->setVisible(show);
        for (auto* c : std::initializer_list<juce::Component*>{qSrc[i], qSync[i], qIn[i]}) if (c) c->setVisible(quad);
        if (!show) continue;
        if (quad) {
            rate[i]->setBounds(b.getX() + 8, b.getY() + 28, k, k); shape[i]->setBounds(b.getX() + (i ? 170 : 204), b.getY() + 46, 60, 100);
            depth[i]->setBounds(q.getX() + 6, q.getY() + 44, k, k); fb[i]->setBounds(q.getX() + 146, q.getY() + 44, k, k);
            foot[i]->setBounds(q.getRight() - 92, q.getY() + 11, 80, 23);
            if (qIn[i]) qIn[i]->setBounds(q.getX() + 14, q.getY() + 228, 252, 26);
            qSrc[i]->setBounds(q.getX() + 14, q.getY() + 288, 252, 26); qSync[i]->setBounds(q.getX() + 14, q.getY() + 348, 252, 26);
        } else {
            rate[i]->setBounds(i ? b.getRight() - 164 : b.getX() + 36, b.getY() + 26, k, k); shape[i]->setBounds(i ? b.getX() + 60 : b.getX() + 430, b.getY() + 46, 60, 100);
            depth[i]->setBounds(i ? q.getRight() - 164 : q.getX() + 36, q.getY() + 50, k, k); fb[i]->setBounds(i ? q.getRight() - 164 : q.getX() + 36, q.getY() + 236, k, k);
            foot[i]->setBounds(i ? q.getX() + 224 : q.getRight() - 120, q.getY() + 14, 80, 23);
        }
    }
    rateCtl->setBounds(quad ? genBox(true, 0).getX() + 142 : genBox(false, 0).getX() + 290, genBox(quad, 0).getY() + 46, 60, 100);
    for (auto* c : {biSrcA, biSrcB, biSync, biIn}) c->setVisible(!quad);
    const auto a = phBox(false, 0), b = phBox(false, 1);
    biSrcA->setBounds(a.getRight() - 128, a.getY() + 268, 90, 100); biIn->setBounds(b.getX() + 22, b.getY() + 258, 190, 112); biSrcB->setBounds(b.getX() + 262, b.getY() + 258, 190, 112); biSync->setBounds(b.getX() + 312, b.getY() + 76, 90, 100);
    timerCallback(); repaint();
}

void Panel::timerCallback() {
    const auto s = proc.read(); bool dirty = false;
    for (int p = 0; p < 4; ++p) {
        const float v = proc.engine.glow[p]; if (std::abs(v - glow[p]) > .01f) { glow[p] = v; repaint(phBox(quad, p).withHeight(48)); }
        juce::String r; if (p < s.phasors()) { const double at = s.pan(p); r = !s.isOutput(p) ? "INTO " + juce::String(kLetters[p + 1]) : at < -.9 ? "OUT LEFT" : at > .9 ? "OUT RIGHT" : at < -.1 ? "OUT MID-LEFT" : at > .1 ? "OUT MID-RIGHT" : "OUT CENTER"; }
        if (r != route[p] || on[p] != s.ph[p].on) { route[p] = r; on[p] = s.ph[p].on; dirty = true; }
    }
    if (dirty) repaint();
    if (!presetBox.isPopupActive() && presetBox.getSelectedId() != proc.getCurrentProgram() + 1) presetBox.setSelectedId(proc.getCurrentProgram() + 1, juce::dontSendNotification);
}

void Panel::paint(juce::Graphics& g) {
    g.setGradientFill(juce::ColourGradient(Colour(0xff3a3e44), 0, 0, kCase, 0, (float)H, false)); g.fillAll();
    const auto face = Rectangle<int>(6, kTop, W - 12, kFoot - kTop).toFloat(); g.setGradientFill(juce::ColourGradient(kBlue, 0, face.getY(), kBlue2, 0, face.getBottom(), false)); g.fillRoundedRectangle(face, 8);
    g.setColour(kWhite); g.setFont(font(28, .1f)); g.drawText(quad ? "QUAD-PHASE" : "BI-PHASE", 22, 12, 340, 34, Justification::centredLeft);
    g.setFont(font(11)); g.setColour(kSilver); g.drawText("PRESET", 780, 20, 62, 18, Justification::centredRight);
    auto outline = [&](Rectangle<int> r, float w = 2.2f, float c = 11) { g.setColour(kSilver); g.drawRoundedRectangle(r.toFloat().reduced(1), c, w); };
    auto black = [&](Rectangle<int> r) { g.setColour(kBlack); g.fillRoundedRectangle(r.toFloat(), 8); };
    auto lamp = [&](float x, float y, float v, bool lit) { const auto r = Rectangle<float>(11, 11).withCentre({x, y}); if (lit) { g.setColour(kLed.withAlpha(.1f + .4f * v)); g.fillEllipse(r.expanded(2 + 5 * v)); } g.setColour(lit ? Colour(0xff7a1c10).interpolatedWith(kLed, .35f + .65f * v) : Colour(0xff3a1512)); g.fillEllipse(r); g.setColour(kBlack); g.drawEllipse(r, 1.3f); };
    for (int i = 0; i < (quad ? 4 : 2); ++i) {
        const auto b = genBox(quad, i), q = phBox(quad, i); outline(b); outline(q);
        const float ky = (float)rate[i]->getBounds().getCentreX();
        g.setColour(kWhite); g.setFont(font(quad ? 14.5f : 19, .05f));
        const juce::String gt = quad ? "SWEEP GEN " + juce::String(i + 1) : i ? "SWEEP GEN 2" : "SWEEP GENERATOR 1", pt = juce::String("PHASOR ") + kLetters[i];
        g.drawText(gt, b.withHeight(30).reduced(16, 0).translated(0, 6), !quad && i ? Justification::centred : Justification::centredLeft, false);
        text(g, "RATE", ky, (float)b.getBottom() - 14, 13); text(g, "SHAPE", (float)shape[i]->getBounds().getCentreX() + (quad ? 0.f : 62.f), quad ? (float)b.getBottom() - 14 : (float)shape[i]->getBounds().getCentreY(), 13);
        if (quad) g.drawText(pt, q.withHeight(30).reduced(16, 0).translated(0, 6), Justification::centredLeft, false); else { g.setFont(font(19, .05f)); g.drawText(pt, q.withHeight(30).reduced(16, 0).translated(0, 10), i ? Justification::centredRight : Justification::centredLeft, false); }
        text(g, "DEPTH", (float)depth[i]->getBounds().getCentreX(), (float)depth[i]->getBottom() + 6, 13); text(g, "FEEDBACK", (float)fb[i]->getBounds().getCentreX(), (float)fb[i]->getBottom() + 6, 13);
        lamp((float)foot[i]->getX() - 16, (float)foot[i]->getBounds().getCentreY(), glow[i], on[i]);
        if (quad) {
            black({q.getX() + 6, q.getY() + 204, q.getWidth() - 12, 180}); const float cx = (float)q.getCentreX(), y = (float)q.getY();
            text(g, "INPUT", cx, y + 217, 11.5f); text(g, "SWEEP", cx, y + 277, 11.5f); text(g, "SWEEP SYNC", cx, y + 337, 11.5f); if (i == 0) text(g, "IN A", cx, y + 241, 13, kSilver);
            text(g, route[i], cx, y + 396, 12.5f, kAmber);
        }
    }
    text(g, quad ? "RATE 1 BY" : "RATE CONTROL", (float)rateCtl->getBounds().getCentreX() - (quad ? 0.f : 86.f), quad ? (float)genBox(true, 0).getBottom() - 14 : (float)rateCtl->getBounds().getCentreY(), quad ? 11.f : 13.f, kWhite, 130, .0f);
    if (!quad) {
        const auto a = phBox(false, 0), b = phBox(false, 1);
        const Rectangle<int> sa(a.getRight() - 150, a.getY() + 240, 136, 160), sb(b.getX() + 250, b.getY() + 48, 214, 352), ib(b.getX() + 12, b.getY() + 240, 214, 160);
        // the drawn panel has black blocks for the sweep switches; the input switch has its own outline
        black(sa); black(sb); g.setColour(kBlack); g.drawRoundedRectangle(ib.toFloat(), 8, 3.5f);
        text(g, "SWEEP", (float)sa.getCentreX(), (float)sa.getBottom() - 14, 13); text(g, "SWEEP SYNC", (float)sb.getCentreX(), (float)sb.getY() + 146, 13); text(g, "SWEEP", (float)sb.getCentreX(), (float)sb.getBottom() - 14, 13); text(g, "PHASOR B INPUT", (float)ib.getCentreX(), (float)ib.getBottom() - 14, 13);
        text(g, route[0], (float)a.getRight() - 82, (float)a.getY() + 58, 12.5f, kAmber); text(g, route[1], (float)ib.getCentreX(), (float)b.getY() + 58, 12.5f, kAmber);
    }
    g.setColour(kSilver); g.setFont(font(13)); g.drawText("PEDAL", 24, 706, 70, 22, Justification::centredLeft); g.setFont(font(10.5f, .02f)); g.drawText("HEEL", 88, 708, 46, 18, Justification::centredRight); g.drawText("TOE", 466, 708, 40, 18, Justification::centredLeft);
    text(g, "SPREAD", 587, 679, 11, kSilver); text(g, "INPUT", 717, 679, 11, kSilver); text(g, "OUTPUT", 847, 679, 11, kSilver);
}

QuadPhaseEditor::QuadPhaseEditor(QuadPhaseProcessor& p) : AudioProcessorEditor(p), panel(p) {
    addAndMakeVisible(panel);
    setResizable(true, true);
    getConstrainer()->setFixedAspectRatio((double)Panel::W / Panel::H);
    setResizeLimits(Panel::W * 6 / 10, Panel::H * 6 / 10, Panel::W * 2, Panel::H * 2);
    setSize(Panel::W * 9 / 10, Panel::H * 9 / 10);
}
