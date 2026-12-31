#include "Editor.h"
using namespace juce;

Font uiFont(float size, bool bold) {
    static const String f = [] { // the retro face first, then whatever this computer has
        auto have = Font::findAllTypefaceNames();
        for (auto* n : { "Lucida Grande", "Lucida Sans Unicode", "Segoe UI", "Open Sans", "Tahoma", "Arial", "Helvetica" }) if (have.contains(n)) return String(n);
        return Font::getDefaultSansSerifFontName();
    }();
    return Font(FontOptions(f, size * 1.18f, bold ? Font::bold : Font::plain));
}
Tint tintFor(float a) {
    static const uint32 T[3][3] = { { 0xffe9eef4, 0xff929eae, 0xff465263 }, { 0xfff8d9fb, 0xffbb72d8, 0xff6b2093 }, { 0xffc4f0ff, 0xff3a9cf2, 0xff0a48a8 } };
    int i = a < 0.5f ? 0 : 1; float t = jlimit(0.f, 1.f, a * 2 - (float) i);
    auto m = [&](int k) { return Colour(T[i][k]).interpolatedWith(Colour(T[i + 1][k]), t); };
    return { m(0), m(1), m(2) };
}
static void gel(Graphics& g, Rectangle<float> r, float rad, Colour base, Colour edge) {
    g.setColour(Colours::black.withAlpha(0.25f)); g.fillRoundedRectangle(r.translated(0, 1.5f), rad);
    g.setGradientFill(ColourGradient(base.interpolatedWith(Colours::white, 0.35f), 0, r.getY(), base.interpolatedWith(Colours::white, 0.65f), 0, r.getBottom(), false));
    g.fillRoundedRectangle(r, rad);
    g.setGradientFill(ColourGradient(base, 0, r.getCentreY(), base.withAlpha(0.f), 0, r.getBottom(), false));
    g.fillRoundedRectangle(r.withTop(r.getCentreY()), rad * 0.6f);
    g.setGradientFill(ColourGradient(Colours::white.withAlpha(0.95f), 0, r.getY(), Colours::white.withAlpha(0.3f), 0, r.getCentreY(), false));
    g.fillRoundedRectangle(r.reduced(rad * 0.35f, 1.f).withBottom(r.getCentreY()), rad * 0.55f);
    g.setColour(edge); g.drawRoundedRectangle(r, rad, 1.f);
}

// ------------------------------------------------------------------ controls
AquaLook::AquaLook() {
    setColour(TextButton::textColourOffId, Colour(0xff111111)); setColour(TextButton::textColourOnId, Colour(0xff111111));
    setColour(ComboBox::textColourId, Colour(0xff111111)); setColour(PopupMenu::backgroundColourId, Colour(0xfff5f6f7));
    setColour(PopupMenu::textColourId, Colour(0xff111111)); setColour(PopupMenu::highlightedBackgroundColourId, Colour(0xff2f6fd6));
    setColour(PopupMenu::highlightedTextColourId, Colours::white);
}
void AquaLook::drawRotarySlider(Graphics& g, int x, int y, int w, int h, float pos, float a0, float a1, Slider& s) {
    auto r = Rectangle<int>(x, y, w, h).toFloat(); float R = jmin(r.getWidth(), r.getHeight()) / 2, k = R / 100; auto c = r.getCentre();
    auto disc = [&](float q, float dy = 0) { return Rectangle<float>(2 * q * k, 2 * q * k).withCentre({ c.x, c.y + dy * k }); };
    for (int i = 0; i <= 30; i++) {
        float a = a0 + (a1 - a0) * (float) i / 30; bool big = i % 15 == 0;
        g.setColour(Colours::white.withAlpha(big ? 1.f : 0.75f));
        g.drawLine(Line<float>(c.getPointOnCircumference((big ? 83.f : 87.f) * k, a), c.getPointOnCircumference(94 * k, a)), big ? 2.5f : 1.2f);
    }
    g.setColour(Colours::black.withAlpha(0.16f)); for (int i = 0; i < 4; i++) g.fillEllipse(disc(78.f + (float) i * 1.6f, 5));
    auto ring = [&](float q, uint32 t, uint32 m, uint32 b) { auto d = disc(q); ColourGradient f(Colour(t), 0, d.getY(), Colour(b), 0, d.getBottom(), false); f.addColour(0.5, Colour(m)); g.setGradientFill(f); g.fillEllipse(d); };
    ring(78, 0xfffdfdfd, 0xffb9bdc2, 0xffe6e8ea); g.setColour(Colour(0xff6d7279)); g.drawEllipse(disc(78), 1); ring(58, 0xff8e949b, 0xffc6cacd, 0xffffffff);
    auto p = c.getPointOnCircumference(68 * k, a0 + pos * (a1 - a0)); auto dot = Rectangle<float>(14 * k, 14 * k).withCentre(p);
    g.setColour(tint.c); g.fillEllipse(dot); g.setColour(Colours::white); g.drawEllipse(dot, 1.6f);
    auto o = disc(53); ColourGradient f(tint.a, c.x, o.getBottom() - 4, tint.c, c.x, o.getBottom() - o.getHeight() * 1.05f, true); f.addColour(0.55, tint.b);
    g.setGradientFill(f); g.fillEllipse(o); g.setColour(tint.c); g.drawEllipse(o, 1);
    Rectangle<float> hi(74 * k, 42 * k); hi.setCentre(c.x, c.y - 27 * k);
    g.setGradientFill(ColourGradient(Colours::white.withAlpha(0.95f), 0, hi.getY(), Colours::white.withAlpha(0.12f), 0, hi.getBottom(), false)); g.fillEllipse(hi);
    GlyphArrangement ga; ga.addFittedText(uiFont(32 * k, true), String(roundToInt(s.getValue())), c.x - 60 * k, c.y - 16 * k, 120 * k, 48 * k, Justification::centred, 1);
    Path t; ga.createPath(t); g.setColour(tint.c); g.strokePath(t, PathStrokeType(5 * k, PathStrokeType::curved)); g.setColour(Colours::white); g.fillPath(t);
    if (s.hasKeyboardFocus(true)) { g.setColour(Colours::white.withAlpha(0.8f)); g.drawEllipse(disc(98), 2); }
}
void AquaLook::drawLinearSlider(Graphics& g, int x, int y, int w, int h, float pos, float, float, Slider::SliderStyle, Slider& s) {
    auto t = Rectangle<int>(x, y, w, h).toFloat().withSizeKeepingCentre((float) w + 14, 7);
    g.setGradientFill(ColourGradient(Colour(0xff7d838a), 0, t.getY(), Colour(0xfff4f5f6), 0, t.getBottom(), false)); g.fillRoundedRectangle(t, 3.5f);
    auto b = Rectangle<float>(22, 22).withCentre({ pos, t.getCentreY() });
    g.setColour(Colours::black.withAlpha(0.3f)); g.fillEllipse(b.translated(0, 1.5f));
    ColourGradient f(tint.a, b.getCentreX(), b.getBottom(), tint.b, b.getCentreX(), b.getY() + 6, true); g.setGradientFill(f); g.fillEllipse(b);
    auto hi = b.reduced(4.5f, 0).withHeight(11).translated(0, 1.5f); g.setGradientFill(ColourGradient(Colours::white, 0, hi.getY(), Colours::white.withAlpha(0.15f), 0, hi.getBottom(), false)); g.fillEllipse(hi);
    g.setColour(tint.c); g.drawEllipse(b, s.hasKeyboardFocus(true) ? 2.4f : 1.f);
}
void AquaLook::drawButtonBackground(Graphics& g, Button& b, const Colour&, bool, bool down) {
    auto r = b.getLocalBounds().toFloat().reduced(1.5f, 2.f); bool on = b.getToggleState();
    auto base = on ? tint.b : Colour(0xffc6cbd1); gel(g, r, r.getHeight() / 2, down ? base.darker(0.25f) : base, on || b.hasKeyboardFocus(true) ? tint.c : Colour(0xff6f757c));
}
void AquaLook::drawComboBox(Graphics& g, int w, int h, bool, int, int, int, int, ComboBox& c) {
    auto r = Rectangle<int>(w, h).toFloat().reduced(1.5f, 2.f); gel(g, r, 6, Colour(0xffc6cbd1), c.hasKeyboardFocus(true) ? tint.c : Colour(0xff6f757c));
    auto cap = r.removeFromRight(24); { Graphics::ScopedSaveState ss(g); g.reduceClipRegion(cap.getSmallestIntegerContainer()); gel(g, cap.withLeft(cap.getX() - 10), 6, tint.b, tint.c); }
    g.setColour(tint.c); g.drawVerticalLine((int) cap.getX(), cap.getY(), cap.getBottom());
    float x = cap.getCentreX(), y = cap.getCentreY(); Path p; p.addTriangle(x - 4, y - 2, x + 4, y - 2, x, y - 8); p.addTriangle(x - 4, y + 2, x + 4, y + 2, x, y + 8);
    g.setColour(Colour(0xff111111)); g.fillPath(p);
}
void AquaLook::positionComboBoxText(ComboBox& c, Label& l) { l.setBounds(8, 1, c.getWidth() - 36, c.getHeight() - 2); l.setFont(uiFont(14)); }

// ------------------------------------------------------------------ window
static const char* KN[4] = { "Robot", "Vocode", "Wear", "Throat" };
static const char* KID[4] = { "robot", "vocode", "wear", "throat" };
static const Rectangle<int> LCD { 14, 42, 772, 164 }, STAGE { 14, 216, 440, 286 }, PANE { 14, 512, 772, 80 };

Face::Face(StaircaseProcessor& p) : proc(p) {
    setLookAndFeel(&look); setOpaque(true);
    auto add = [&](Slider& s, Slider::SliderStyle st, const String& name, double def) {
        s.setSliderStyle(st); s.setTextBoxStyle(Slider::NoTextBox, false, 0, 0); s.setTitle(name); s.setDoubleClickReturnValue(true, def); s.setWantsKeyboardFocus(true); addAndMakeVisible(s);
    };
    add(age, Slider::RotaryHorizontalVerticalDrag, "Age", 100);
    age.setRotaryParameters(-2.35619f, 2.35619f, true); age.setTooltip("Which machine: now to 1997");
    const char* tips[4] = { "How hard it pulls to the note", "Irons out the human wobble and breath", "How often the tracking slips", "Smaller or larger singer, same notes" };
    for (int i = 0; i < 4; i++) { add(knobs[i], Slider::LinearHorizontal, KN[i], i == 0 ? 100 : 0); knobs[i].setTooltip(tips[i]); aKnobs[i] = std::make_unique<APVTS::SliderAttachment>(p.state, KID[i], knobs[i]); }
    aAge = std::make_unique<APVTS::SliderAttachment>(p.state, "age", age);
    auto box = [&](ComboBox& c, const char* id, const char* name, std::unique_ptr<APVTS::ComboBoxAttachment>& a) {
        c.addItemList(dynamic_cast<AudioParameterChoice*>(p.state.getParameter(id))->choices, 1); c.setTitle(name); addAndMakeVisible(c); a = std::make_unique<APVTS::ComboBoxAttachment>(p.state, id, c);
    };
    box(key, "key", "Key", aKey); box(scale, "scale", "Scale", aScale); box(range, "range", "Voice", aRange);
    range.setTooltip("High voice halves the delay, but can't follow notes below about E3");
    ab.setClickingTogglesState(true); addAndMakeVisible(ab); aAb = std::make_unique<APVTS::ButtonAttachment>(p.state, "bypass", ab);
    metal = Image(Image::RGB, W, H, false, SoftwareImageType()); { Random rn(7); Image::BitmapData d(metal, Image::BitmapData::writeOnly);
        for (int y = 0; y < H; y++) { float line = rn.nextFloat() * 9, v = 0; for (int x = 0; x < W; x++) { v = v * 0.97f + (rn.nextFloat() - 0.5f) * 1.3f; float s = 204 + 20 * std::sin((float) (x + y * 0.3f) * 0.0085f) + line + v * 1.4f; auto q = (uint8) jlimit(0.f, 255.f, s); d.setPixelColour(x, y, Colour(q, (uint8) jmin(255, q + 1), (uint8) jmin(255, q + 4))); } } }
    setSize(W, H); startTimerHz(30);
}
Face::~Face() { stopTimer(); setLookAndFeel(nullptr); }

void Face::resized() {
    age.setBounds(Rectangle<int>(248, 248).withCentre(STAGE.getCentre()));
    int x = 470, w = 314; key.setBounds(x, 366, 78, 32); scale.setBounds(x + 86, 366, w - 86, 32); range.setBounds(x, 406, 150, 32); ab.setBounds(x, 458, 170, 36);
    for (int i = 0; i < 4; i++) knobs[i].setBounds(PANE.getX() + 12 + i * 190, PANE.getY() + 34, 178, 36);
}
void Face::timerCallback() {
    StaircaseProcessor::Point p; int n = 0; while (n < 2000 && proc.readPoint(p)) { hist[head] = p; head = (head + 1) % HIST; n++; }
    quiet = n ? 0 : quiet + 1;
    look.tint = tintFor((float) age.getValue() / 100);
    int note = -1; if (quiet < 6 && !ab.getToggleState()) { float o = hist[(head + HIST - 1) % HIST].out; if (o > 0) note = roundToInt(o); }
    bool st = note != stairNote || roundToInt(age.getValue()) != stairAge;
    if (st) { stairNote = note; stairAge = roundToInt(age.getValue()); stairs = {}; repaint(); }
    else if (n) repaint(LCD);
}
void Face::paint(Graphics& g) {
    auto& t = look.tint; t = tintFor((float) age.getValue() / 100);
    g.drawImageAt(metal, 0, 0); g.setColour(Colours::white.withAlpha(0.7f)); g.fillRect(0, 0, W, 1);
    const uint32 tl[3] = { 0xfff0483e, 0xfff5b32c, 0xff58bf3a };
    for (int i = 0; i < 3; i++) { auto b = Rectangle<float>(14, 14).withPosition(16.f + (float) i * 21, 13); g.setGradientFill(ColourGradient(Colour(tl[i]).brighter(0.8f), b.getCentreX(), b.getBottom(), Colour(tl[i]), b.getCentreX(), b.getY() + 3, true)); g.fillEllipse(b);
        g.setColour(Colours::white.withAlpha(0.75f)); g.fillEllipse(b.reduced(3.5f, 0).withHeight(5.5f).translated(0, 1)); g.setColour(Colours::black.withAlpha(0.5f)); g.drawEllipse(b, 1); }
    Path ic; ic.startNewSubPath(0, 20); for (int i = 0; i < 4; i++) { ic.lineTo((float) i * 5.5f, 15 - (float) i * 5); ic.lineTo((float) (i + 1) * 5.5f, 15 - (float) i * 5); } ic.lineTo(22, 20); ic.closeSubPath();
    ic.applyTransform(AffineTransform::translation(342, 10)); g.setColour(t.b); g.fillPath(ic); g.setColour(t.c); g.strokePath(ic, PathStrokeType(1));
    auto text = [&](const String& s, Rectangle<int> r, float size, bool bold, Justification j, bool emboss = true) { g.setFont(uiFont(size, bold)); if (emboss) { g.setColour(Colours::white.withAlpha(0.8f)); g.drawFittedText(s, r.translated(0, 1), j, 3, 1.f); } g.setColour(Colour(0xff1c1c1c)); g.drawFittedText(s, r, j, 3, 1.f); };
    text("Staircase", { 372, 4, 200, 34 }, 16, true, Justification::centredLeft);

    drawTrace(g, LCD);
    { float s = g.getInternalContext().getPhysicalPixelScaleFactor(); if (stairs.isNull() || std::abs(s - stairScale) > 0.01f) { stairScale = s; stairs = Image(Image::RGB, jmax(1, roundToInt((float) STAGE.getWidth() * s)), jmax(1, roundToInt((float) STAGE.getHeight() * s)), true, SoftwareImageType()); Graphics ig(stairs); ig.addTransform(AffineTransform::scale(s)); drawStairs(ig, STAGE.withZeroOrigin(), stairNote); }
      Graphics::ScopedSaveState ss(g); Path c; c.addRoundedRectangle(STAGE.toFloat(), 8); g.reduceClipRegion(c); g.drawImage(stairs, STAGE.toFloat()); }
    g.setColour(Colour(0xff4b5055)); g.drawRoundedRectangle(STAGE.toFloat(), 8, 1);
    for (int i = 0; i < 2; i++) { GlyphArrangement ga; ga.addFittedText(uiFont(13, true), i ? "'97" : "now", (float) STAGE.getCentreX() + (i ? 74.f : -124.f), (float) STAGE.getBottom() - 34, 50, 20, Justification::centred, 1); Path q; ga.createPath(q); g.setColour(t.c.darker(0.4f)); g.strokePath(q, PathStrokeType(4, PathStrokeType::curved)); g.setColour(Colours::white); g.fillPath(q); }

    float a = (float) age.getValue() / 100; const char* e[3][2] = { { "Modern", "Smooth corners. Vibrato and slides stay alive, and the voice keeps its own throat." }, { "Golden", "Shiny and liquid. It still snaps, but it follows the singer more closely." }, { "Vintage", "Hard, glassy steps. Slides become staircases and vibrato goes flat." } };
    int i = a < 0.3f ? 0 : a < 0.72f ? 1 : 2; text(String(e[i][0]) + ", about " + String(roundToInt(2026 - a * 29)), { 470, 224, 314, 32 }, 20, true, Justification::centredLeft);
    text(e[i][1], { 470, 258, 314, 66 }, 14, false, Justification::topLeft); text("Set these to match your song", { 470, 336, 314, 24 }, 13, false, Justification::centredLeft);

    auto pane = PANE.toFloat(); { Graphics::ScopedSaveState ss(g); Path c; c.addRoundedRectangle(pane, 7); g.reduceClipRegion(c); g.fillAll(Colour(0xfff7f8f9)); g.setColour(Colour(0xffe8ebee)); for (int y = PANE.getY(); y < PANE.getBottom(); y += 4) g.fillRect(PANE.getX(), y + 2, PANE.getWidth(), 2); }
    g.setColour(Colour(0xff9a9fa5)); g.drawRoundedRectangle(pane, 7, 1);
    for (int k = 0; k < 4; k++) { Rectangle<int> r(PANE.getX() + 18 + k * 190, PANE.getY() + 10, 166, 22); text(KN[k], r, 14, false, Justification::centredLeft, false); double v = knobs[k].getValue(); text(k == 3 ? (v > 0.05 ? "+" : "") + String(v, 1) + " st" : String(roundToInt(v)), r, 14, false, Justification::centredRight, false); }
}

void Face::drawTrace(Graphics& g, Rectangle<int> R) {
    Graphics::ScopedSaveState ss(g); Path c; c.addRoundedRectangle(R.toFloat(), 8); g.reduceClipRegion(c);
    g.setGradientFill(ColourGradient(Colour(0xffdfe5c6), 0, (float) R.getY(), Colour(0xfff3f6e0), 0, (float) R.getBottom(), false)); g.fillRect(R);
    g.setGradientFill(ColourGradient(Colours::black.withAlpha(0.28f), 0, (float) R.getY(), Colours::transparentBlack, 0, (float) R.getY() + 8, false)); g.fillRect(R.withHeight(8));
    const Colour ink(0xff2b3022); auto plot = R.withTrimmedLeft(40).withTrimmedRight(10).withTrimmedTop(10).withTrimmedBottom(28).toFloat();
    const int n = jlimit(16, HIST - 1, (int) (8.0 / proc.pointSeconds())); float mn = 999, mx = 0; bool any = false;
    for (int i = 0; i < n; i++) { float v = hist[(head + HIST - 1 - i) % HIST].in; if (v > 0) { any = true; mn = jmin(mn, v); mx = jmax(mx, v); } }
    if (any) { float m = (mn + mx) / 2, h = jlimit(5.f, 14.f, (mx - mn) / 2 + 1.5f); lo += (m - h - lo) * 0.12f; hi += (m + h - hi) * 0.12f; }
    auto Y = [&](float v) { return plot.getBottom() - (v - lo) / (hi - lo) * plot.getHeight(); };
    static const char* N[] = { "C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B" }; int mask = proc.currentMask(); g.setFont(uiFont(12)); float last = 1e4f;
    for (int k = (int) std::ceil(lo); k <= (int) hi; k++) if (mask >> (((k % 12) + 12) % 12) & 1) { g.setColour(ink.withAlpha(0.2f)); g.drawHorizontalLine(roundToInt(Y((float) k)), plot.getX(), plot.getRight()); if (last - Y((float) k) >= 13) { last = Y((float) k); g.setColour(ink); g.drawText(N[((k % 12) + 12) % 12], R.getX() + 10, roundToInt(last) - 8, 28, 16, Justification::centredLeft); } }
    if (!any) { g.setColour(ink); g.setFont(uiFont(14)); g.drawText("Play a dry vocal through this track", plot, Justification::centred); }
    { Graphics::ScopedSaveState s2(g); g.reduceClipRegion(plot.getSmallestIntegerContainer());
      auto line = [&](bool out, Colour col, float w) { Path p; bool on = false; float prev = 0; for (int i = n - 1; i >= 0; i--) { auto& q = hist[(head + HIST - 1 - i) % HIST]; float v = out ? q.out : q.in; if (v > 0 && !(on && !out && std::abs(v - prev) > 9)) { Point<float> pt(plot.getRight() - (float) i / (float) n * plot.getWidth(), Y(v)); on ? p.lineTo(pt) : p.startNewSubPath(pt); on = true; prev = v; } else on = false; } g.setColour(col); g.strokePath(p, PathStrokeType(w, PathStrokeType::curved)); };
      line(false, Colour(0xff98a184), 3); if (!ab.getToggleState()) line(true, look.tint.c, 3); }
    g.setFont(uiFont(12)); int y = R.getBottom() - 22; g.setColour(Colour(0xff98a184)); g.fillRoundedRectangle((float) R.getX() + 42, (float) y + 6, 18, 4, 2); g.setColour(look.tint.c); g.fillRoundedRectangle((float) R.getX() + 104, (float) y + 6, 18, 4, 2);
    g.setColour(ink); g.drawText("sung", R.getX() + 65, y - 1, 40, 18, Justification::centredLeft); g.drawText("comes out", R.getX() + 127, y - 1, 90, 18, Justification::centredLeft);
    g.setColour(Colour(0xff6a6f60)); g.drawRoundedRectangle(R.toFloat(), 8, 1);
}

// Original isometric stairs: every flight treats a different axis as "up"
void Face::drawStairs(Graphics& g, Rectangle<int> R, int note) {
    static const int WAYS[8][3] = { { 0, 1, 2 }, { 1, 1, 2 }, { 2, 1, 0 }, { 1, -1, 2 }, { 0, -1, 1 }, { 2, 1, 1 }, { 1, 1, 0 }, { 0, -1, 2 } };
    static const float AX[3][2] = { { .866f, .5f }, { -.866f, .5f }, { 0, -1 } }; auto& t = look.tint; float W_ = (float) R.getWidth(), H_ = (float) R.getHeight(), u = 15;
    g.setGradientFill(ColourGradient(t.c.interpolatedWith(Colours::black, .45f), 0, 0, t.b, 0, H_, false)); g.fillRect(R);
    Colour shade[3] = { t.b.interpolatedWith(t.c, .35f), t.c.interpolatedWith(Colours::black, .25f), t.a.interpolatedWith(Colours::white, .35f) }, hot[3] = { Colour(0xffffd23c), Colour(0xffe8961e), Colour(0xfffff3a8) }, edge = t.c.interpolatedWith(Colours::black, .3f);
    struct Box { std::array<float, 3> p, d; bool h; };
    int cols = 4, rows = 3, m = 0; float cw = W_ / (float) cols, ch = H_ / (float) rows;
    for (int j = 0; j < rows; j++) for (int i = 0; i < cols; i++, m++) {
        auto* q = WAYS[(i * 3 + j * 5) % 8]; int run = q[0], up = q[2], side = 3 - run - up; float sg = (float) q[1], ox = ((float) i + .5f + (j % 2 ? .25f : -.2f)) * cw, oy = ((float) j + .55f) * ch; const int N = 7; std::vector<Box> B;
        for (int k = 0; k < N; k++) { Box b { { 0, 0, 0 }, { 1, 1, 1 }, note >= 0 && (note + m) % N == k }; b.p[(size_t) run] = sg * ((float) k - 3.5f); b.p[(size_t) up] = (float) k - 3.5f; b.p[(size_t) side] = -1.5f; b.d[(size_t) side] = 3; B.push_back(b); }
        Box e { { 0, 0, 0 }, { 1, 1, 1 }, false }; e.p[(size_t) run] = sg > 0 ? 3.5f : -5.5f; e.p[(size_t) up] = 2.5f; e.p[(size_t) side] = -1.5f; e.d[(size_t) run] = 3; e.d[(size_t) side] = 3; B.push_back(e);
        std::stable_sort(B.begin(), B.end(), [](const Box& a, const Box& b) { return a.p[0] + a.p[1] + a.p[2] < b.p[0] + b.p[1] + b.p[2]; });
        for (auto& b : B) for (size_t f = 0; f < 3; f++) {
            size_t x = (f + 1) % 3, y = (f + 2) % 3; auto c0 = b.p; c0[f] += b.d[f]; auto c1 = c0, c2 = c0, c3 = c0; c1[x] += b.d[x]; c2[x] += b.d[x]; c2[y] += b.d[y]; c3[y] += b.d[y];
            auto S = [&](const std::array<float, 3>& v) { return Point<float>(ox + u * (v[0] * AX[0][0] + v[1] * AX[1][0]), oy + u * (v[0] * AX[0][1] + v[1] * AX[1][1] + v[2] * AX[2][1])); };
            Path p; p.startNewSubPath(S(c0)); p.lineTo(S(c1)); p.lineTo(S(c2)); p.lineTo(S(c3)); p.closeSubPath(); g.setColour((b.h ? hot : shade)[f]); g.fillPath(p); g.setColour(edge); g.strokePath(p, PathStrokeType(.8f));
        }
    }
}

StaircaseEditor::StaircaseEditor(StaircaseProcessor& p) : AudioProcessorEditor(p), face(p) {
    addAndMakeVisible(face); setResizable(true, true); getConstrainer()->setFixedAspectRatio((double) Face::W / Face::H);
    setResizeLimits(560, 560 * Face::H / Face::W, 1600, 1600 * Face::H / Face::W); setSize(Face::W, Face::H);
}
void StaircaseEditor::resized() { face.setTransform(AffineTransform::scale((float) getWidth() / Face::W)); }
