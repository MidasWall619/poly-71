#include "PluginEditor.h"

namespace {
const juce::Colour kInk { 0xffe6e2d8 }, kPanel { 0xff1d1e20 }, kDark { 0xff0b0b0c }, kLine { 0xff5b5c60 };
const juce::Colour kOrange { 0xffe8762c }, kYellow { 0xffe9c13b }, kGreen { 0xff5fa65a }, kWhite { 0xffe9e6dd }, kBlue { 0xff5fa9c9 }, kLed { 0xffff4030 };
juce::Font font(float size, bool bold = false) { return juce::Font(juce::FontOptions(size, bold ? juce::Font::bold : juce::Font::plain)); }
}

Look::Look() {
    setColour(juce::ComboBox::backgroundColourId, juce::Colour(0xff2b2c30));
    setColour(juce::ComboBox::textColourId, kInk);
    setColour(juce::ComboBox::outlineColourId, kLine);
    setColour(juce::ComboBox::arrowColourId, kInk);
    setColour(juce::PopupMenu::backgroundColourId, juce::Colour(0xff25262a));
    setColour(juce::PopupMenu::textColourId, kInk);
    setColour(juce::PopupMenu::highlightedBackgroundColourId, kOrange);
}

void Look::drawLinearSlider(juce::Graphics& g, int x, int y, int w, int h, float pos, float, float, juce::Slider::SliderStyle style, juce::Slider& s) {
    const auto cap = s.findColour(juce::Slider::thumbColourId);
    const bool horizontal = style == juce::Slider::LinearHorizontal;
    const float cx = (float)x + (float)w * 0.5f, cy = (float)y + (float)h * 0.5f;
    g.setColour(kInk.withAlpha(0.45f));
    for (int i = 0; i <= 10; ++i) {
        const float len = i % 5 == 0 ? 7.f : 4.f, t = (float)i * 0.1f;
        if (horizontal) { const float tx = (float)x + (float)w * t; g.drawLine(tx, cy - 9.f - len, tx, cy - 9.f, 1.f); }
        else { const float ty = (float)(y + h) - (float)h * t; g.drawLine(cx - 10.f - len, ty, cx - 10.f, ty, 1.f); g.drawLine(cx + 10.f, ty, cx + 10.f + len, ty, 1.f); }
    }
    g.setColour(kDark);
    if (horizontal) g.fillRoundedRectangle((float)x - 4.f, cy - 3.f, (float)w + 8.f, 6.f, 3.f);
    else g.fillRoundedRectangle(cx - 3.f, (float)y - 4.f, 6.f, (float)h + 8.f, 3.f);
    const auto r = horizontal ? juce::Rectangle<float>(pos - 6.f, cy - 10.f, 12.f, 20.f) : juce::Rectangle<float>(cx - 10.f, pos - 6.f, 20.f, 12.f);
    g.setColour(juce::Colours::black.withAlpha(0.5f)); g.fillRoundedRectangle(r.translated(1.f, 2.f), 2.f);
    g.setColour(cap); g.fillRoundedRectangle(r, 2.f);
    g.setColour(kDark);
    if (horizontal) g.fillRect(juce::Rectangle<float>(pos - 0.75f, r.getY() + 2.f, 1.5f, r.getHeight() - 4.f));
    else g.fillRect(juce::Rectangle<float>(r.getX() + 2.f, pos - 0.75f, r.getWidth() - 4.f, 1.5f));
}

void Look::drawRotarySlider(juce::Graphics& g, int x, int y, int w, int h, float pos, float a0, float a1, juce::Slider& s) {
    const auto area = juce::Rectangle<int>(x, y, w, h).toFloat();
    const float r = juce::jmin(area.getWidth(), area.getHeight()) * 0.5f - 1.f, cx = area.getCentreX(), cy = area.getCentreY(), a = a0 + pos * (a1 - a0);
    const auto c = s.findColour(juce::Slider::thumbColourId);
    g.setColour(kInk.withAlpha(0.45f));
    for (int i = 0; i <= 10; ++i) {
        const float t = a0 + (float)i * 0.1f * (a1 - a0);
        g.drawLine(cx + std::sin(t) * r * 0.86f, cy - std::cos(t) * r * 0.86f, cx + std::sin(t) * r, cy - std::cos(t) * r, 1.f);
    }
    const auto def = (float)s.valueToProportionOfLength(juce::jlimit(s.getMinimum(), s.getMaximum(), s.getMinimum() < 0 ? 0.0 : s.getMinimum()));
    if (std::abs(pos - def) > 0.001f) {
        juce::Path arc; arc.addCentredArc(cx, cy, r * 0.82f, r * 0.82f, 0, a0 + def * (a1 - a0), a, true);
        g.setColour(c); g.strokePath(arc, juce::PathStrokeType(2.5f));
    }
    const float k = r * 0.68f;
    g.setGradientFill(juce::ColourGradient(juce::Colour(0xff4a4b50), cx, cy - k, juce::Colour(0xff101012), cx, cy + k, false));
    g.fillEllipse(cx - k, cy - k, 2 * k, 2 * k);
    g.setColour(kDark); g.drawEllipse(cx - k, cy - k, 2 * k, 2 * k, 1.f);
    g.setColour(juce::Colours::white);
    g.drawLine(cx + std::sin(a) * k * 0.25f, cy - std::cos(a) * k * 0.25f, cx + std::sin(a) * k * 0.92f, cy - std::cos(a) * k * 0.92f, 2.f);
}

void Look::drawButtonBackground(juce::Graphics& g, juce::Button& b, const juce::Colour&, bool over, bool down) {
    auto r = b.getLocalBounds().toFloat().reduced(1.f);
    const auto c = b.findColour(juce::TextButton::buttonColourId);
    g.setColour(kDark); g.fillRoundedRectangle(r, 3.f);
    r = r.reduced(1.5f); if (down || b.getToggleState()) r = r.withTrimmedTop(1.5f);
    g.setGradientFill(juce::ColourGradient(c.brighter(over ? 0.25f : 0.1f), 0, r.getY(), c.darker(0.25f), 0, r.getBottom(), false));
    g.fillRoundedRectangle(r, 2.5f);
    const float d = juce::jmin(8.f, r.getHeight() * 0.35f);
    const juce::Rectangle<float> led(r.getCentreX() - d / 2, r.getY() + r.getHeight() * 0.16f, d, d);
    if (b.getToggleState()) { g.setColour(kLed.withAlpha(0.35f)); g.fillEllipse(led.expanded(3.f)); }
    g.setColour(b.getToggleState() ? kLed : juce::Colour(0xff45120d)); g.fillEllipse(led);
    g.setColour(juce::Colours::black.withAlpha(0.6f)); g.drawEllipse(led, 0.8f);
}

void Lamps::paint(juce::Graphics& g) {
    const bool wide = getWidth() > getHeight();
    const float s = (float)(wide ? getWidth() : getHeight()) / (float)count;
    for (int i = 0; i < count; ++i) {
        const auto on = i < lit; const auto c = i >= count - 1 ? kLed : (i >= count - 3 ? kYellow : kGreen.brighter(0.4f));
        g.setColour(on ? c : c.withMultipliedBrightness(0.22f));
        g.fillRect(wide ? juce::Rectangle<float>((float)i * s, 0, s - 1.5f, (float)getHeight()) : juce::Rectangle<float>(0, (float)getHeight() - (float)(i + 1) * s, (float)getWidth(), s - 1.5f));
    }
}

//==============================================================================
Panel::Panel(VocProcessor& p) : proc(p) {
    setLookAndFeel(&look);
    int i = 1; for (auto& pr : params::presets()) presetBox.addItem(pr.name, i++);
    presetBox.setSelectedId(proc.getCurrentProgram() + 1, juce::dontSendNotification);
    presetBox.setTooltip("Factory presets. Each one resets the whole panel.");
    presetBox.setTitle("Preset");
    presetBox.onChange = [this] { proc.setCurrentProgram(presetBox.getSelectedId() - 1); };
    addAndMakeVisible(presetBox); links.add(presetBox, {"@sound", "@back", "@next"});
    if (VOC_RACK) buildRack(); else buildSynth();
    addAndMakeVisible(micLamp); addAndMakeVisible(carLamp);
    setSize(designW, designH);
    startTimerHz(24);
}
Panel::~Panel() { setLookAndFeel(nullptr); }

void Panel::timerCallback() {
    auto& m = proc.engine.meters;
    auto level = [](float v) { return v < 0.01f ? 0.f : juce::jlimit(0.f, 1.f, 1.f + juce::Decibels::gainToDecibels(v / 13.f) / 40.f); };
    micLamp.set(level(m.mic)); carLamp.set(level(m.car));
    for (int i = 0; i < bandLamps.size(); ++i) bandLamps[i]->set(std::sqrt(m.band[(size_t)i].load()));
    if (!presetBox.isPopupActive() && presetBox.getSelectedId() != proc.getCurrentProgram() + 1) presetBox.setSelectedId(proc.getCurrentProgram() + 1, juce::dontSendNotification);
}

juce::Slider& Panel::slider(const juce::String& id, juce::Slider::SliderStyle style, R r) {
    auto* s = new learn::Slider(style, juce::Slider::NoTextBox);
    controls.add(s); addAndMakeVisible(s); s->setBounds(r); links.add(*s, {id});
    s->setPopupDisplayEnabled(true, true, this);
    if (auto* p = proc.apvts.getParameter(id)) { s->setTitle(p->getName(64)); s->setTooltip(p->getName(64)); }
    sa.add(new juce::AudioProcessorValueTreeState::SliderAttachment(proc.apvts, id, *s));
    return *s;
}
void Panel::fader(const juce::String& id, const juce::String& label, int x, int y, int w, int h, juce::Colour cap) {
    slider(id, juce::Slider::LinearVertical, {x, y, w, h}).setColour(juce::Slider::thumbColourId, cap);
    text(label, {x - 6, y + h + 2, w + 12, 26});
}
void Panel::knob(const juce::String& id, const juce::String& label, int cx, int y, int size, juce::Colour c) {
    slider(id, juce::Slider::RotaryHorizontalVerticalDrag, {cx - size / 2, y, size, size}).setColour(juce::Slider::thumbColourId, c);
    if (label.isNotEmpty()) text(label, {cx - 40, y + size, 80, 14});
}
void Panel::tablet(const juce::String& id, const juce::String& label, int x, int y, int w, int h, juce::Colour c) {
    auto* b = new learn::TextButton(); controls.add(b); addAndMakeVisible(b); b->setBounds(x, y, w, h); links.add(*b, {id});
    b->setClickingTogglesState(true); b->setColour(juce::TextButton::buttonColourId, c);
    if (auto* p = proc.apvts.getParameter(id)) { b->setTitle(p->getName(64)); b->setTooltip(p->getName(64)); }
    ba.add(new juce::AudioProcessorValueTreeState::ButtonAttachment(proc.apvts, id, *b));
    text(label, {x - 8, y + h + 2, w + 16, 26});
}
void Panel::choice(const juce::String& id, const juce::String& label, R r) {
    auto* c = new learn::ComboBox(); controls.add(c); addAndMakeVisible(c); c->setBounds(r); links.add(*c, {id});
    if (auto* p = dynamic_cast<juce::AudioParameterChoice*>(proc.apvts.getParameter(id))) { c->addItemList(p->choices, 1); c->setTitle(p->getName(64)); c->setTooltip(p->getName(64)); }
    ca.add(new juce::AudioProcessorValueTreeState::ComboBoxAttachment(proc.apvts, id, *c));
    text(label, {r.getX(), r.getBottom() + 1, r.getWidth(), 14});
}

// The rack's eleven sliders, with a lamp chain showing what each band hears in the voice.
void Panel::character(int x, int y, int step, int h) {
    static const char* hz[] = {"200", "290", "420", "620", "930", "1.4k", "2k", "2.9k", "4.2k", "6k", "S / T"};
    for (int i = 0; i < 11; ++i) {
        fader("char" + juce::String(i + 1), hz[i], x + i * step, y + 14, step, h);
        text(juce::String(i + 1), {x + i * step, y - 12, step, 13}, 10.5f, true);
        if (i < 10) { auto* l = bandLamps.add(new Lamps(8)); addAndMakeVisible(l); l->setBounds(x + (i + 1) * step - 3, y + 14, 4, h); }
    }
}

// Two rows of level controls: which sources speak, and which sources are spoken through.
void Panel::routing(int x, int y, int step, const juce::StringArray& names) {
    text("VOICE", {x, y + 28, 104, 16}, 14.f, true, kOrange); text("what does the talking", {x, y + 44, 104, 14}, 10.f);
    text("SOUND", {x, y + 84, 104, 16}, 14.f, true, kBlue); text("what gets shaped", {x, y + 100, 104, 14}, 10.f);
    for (int i = 0; i < names.size(); ++i) {
        const int cx = x + 108 + step / 2 + i * step;
        text(names[i], {cx - step / 2, y, step, 16}, 11.5f, true);
        knob("mod" + juce::String(i + 1), "", cx, y + 20, 46, kOrange);
        knob("car" + juce::String(i + 1), "", cx, y + 76, 46, kBlue);
    }
}

void Panel::buildSynth() {
    designW = 1290; designH = 760;
    presetBox.setBounds(500, 11, 290, 26);
    int x = 12, y = 54; const int H = 190, fy = y + 34, fh = 118, F = 49, T = 47, ty = y + 62, th = 62;
    auto open = [&](const char* title, int w, bool added = false) { box(title, {x, y, w, H}, added); const int at = x + 8; x += w + 6; return at; };
    { int a = open("BALANCE", 3 * F + 16); fader("balDirect", "DIRECT\nMIC", a, fy, F, fh); fader("balHuman", "HUMAN\nVOICE", a + F, fy, F, fh); fader("balStrings", "STRINGS", a + 2 * F, fy, F, fh); }
    { int a = open("VIBRATO", 3 * F + 16); fader("vibRate", "RATE", a, fy, F, fh); fader("vibDelay", "DELAY\nTIME", a + F, fy, F, fh); fader("vibDepth", "DEPTH", a + 2 * F, fy, F, fh); }
    { int a = open("VOCODER", 2 * F + 3 * (T + 6) + 20); fader("vocTone", "TONE", a, fy, F, fh); fader("micLevel", "MIC\nLEVEL", a + F, fy, F, fh); a += 2 * F + 4;
      tablet("vocLower", "LOWER", a, ty, T, th, kOrange); tablet("vocUpper", "UPPER", a + T + 6, ty, T, th, kOrange); tablet("vocEnsemble", "ENSEMBLE", a + 2 * (T + 6), ty, T, th, kYellow); }
    { int a = open("HUMAN VOICE", 5 * (T + 6) + F + 16);
      const char* id[] = {"hvMale8L", "hvMale4L", "hvMale8U", "hvFemale4U", "hvEnsemble"}; const char* lb[] = {"MALE\n8'", "MALE\n4'", "MALE\n8'", "FEMALE\n4'", "ENSEMBLE"};
      for (int i = 0; i < 5; ++i) tablet(id[i], lb[i], a + i * (T + 6), ty, T, th, i < 4 ? kWhite : kYellow);
      text("LOWER", {a, ty - 18, 2 * T + 6, 14}); text("UPPER", {a + 2 * (T + 6), ty - 18, 2 * T + 6, 14});
      fader("hvAttack", "ATTACK", a + 5 * (T + 6), fy, F, fh); }
    { int a = open("RELEASE", F + 20); fader("release", "", a + 2, fy, F, fh); }
    { int a = open("STRINGS", designW - 12 - x); fader("strAttack", "ATTACK", a, fy, F, fh); fader("strTone", "TONE", a + F, fy, F, fh); a += 2 * F + 2;
      tablet("strLower", "LOWER", a, ty, T, th, kGreen); tablet("strUpper", "UPPER", a + T + 6, ty, T, th, kGreen); }

    x = 12; y += H + 8; const int H2 = 214, gy = y + 48, gh = 112;
    auto open2 = [&](const char* title, int w, bool added) { box(title, {x, y, w, H2}, added); const int at = x + 8; x += w + 6; return at; };
    { int a = open2("PITCH SHIFT / TUNE", 232, false);
      knob("pitchTime", "TIME", a + 34, y + 26, 48); knob("pitchSet", "PITCH SET", a + 34, y + 92, 48); knob("tune", "TUNE", a + 108, y + 26, 48); knob("bendRange", "WHEEL RANGE", a + 182, y + 26, 48); knob("volume", "MASTER VOL", a + 162, y + 88, 64);
      auto& s = slider("pitchShift", juce::Slider::LinearHorizontal, {a + 2, y + 168, 104, 30}); s.setColour(juce::Slider::thumbColourId, kWhite); text("NORMAL", {a - 4, y + 196, 50, 13}, 9.f); text("DOWN", {a + 66, y + 196, 50, 13}, 9.f);
      choice("pitchMode", "", {a + 118, y + 172, 96, 24}); }
    { int a = open2("VOICE CHARACTER", 11 * 37 + 92, true); character(a, y + 34, 37, gh);
      fader("balVocoder", "LEVEL", a + 11 * 37 + 26, gy, 48, 60); knob("bandShift", "SHIFT", a + 11 * 37 + 40, y + 142, 44); }
    { int a = open2("DIVIDE-DOWN ORGAN", 1290 - 12 - x, true); const int S = 32;
      const char* bars[] = {"16'", "8'", "5 1/3'", "4'", "2 2/3'", "2'"};
      const juce::Colour caps[] = {juce::Colour(0xff8c5a3a), kWhite, juce::Colour(0xff8c5a3a), kWhite, juce::Colour(0xff555555), kWhite};
      for (int i = 0; i < 6; ++i) fader("draw" + juce::String(i + 1), bars[i], a + i * S, gy, S + 4, gh, caps[i]);
      a += 6 * S + 8; fader("orgBright", "BRIGHT", a, gy, 40, gh); fader("orgSustain", "SUSTAIN", a + 42, gy, 40, gh); fader("balOrgan", "LEVEL", a + 84, gy, 40, gh, kOrange);
      a += 134; const int W = 38, G = 45; tablet("orgLower", "LOWER", a, y + 32, W, 34, kBlue); tablet("orgUpper", "UPPER", a + G, y + 32, W, 34, kBlue);
      choice("orgMode", "", {a + 2 * G - 2, y + 36, 88, 24}); text("EFFECT", {a + 2 * G - 2, y + 68, 88, 14});
      tablet("perc2", "2ND", a, y + 122, W, 34, kWhite); tablet("perc3", "3RD", a + G, y + 122, W, 34, kWhite); tablet("percSoft", "SOFT", a + 2 * G, y + 122, W, 34, kWhite); tablet("percFast", "FAST", a + 3 * G, y + 122, W, 34, kWhite);
      text("PERCUSSION", {a, y + 102, 4 * G - 10, 14}); }

    x = 12; y += H2 + 8;
    box("ROUTING", {x, y, 1290 - 24, 160}, true);
    routing(x + 6, y + 22, 96, {"IN 1 LEFT", "IN 1 RIGHT", "IN 2 LEFT", "IN 2 RIGHT", "KEYS", "STRINGS", "HUMAN VOICE", "ORGAN", "NOISE"});
    const int rx = 1010;
    text("VOICE LEVEL", {rx, y + 26, 120, 14}); micLamp.setBounds(rx, y + 44, 150, 8);
    text("SOUND LEVEL", {rx, y + 64, 120, 14}); carLamp.setBounds(rx, y + 82, 150, 8);
    text("In Live, pick your voice track under this device's\nSidechain > Audio From. It arrives at IN 1.", {rx - 6, y + 100, 266, 44}, 10.5f);
    tablet("hold", "HOLD", 1200, y + 34, 44, 40, kWhite);

    y += 168;
    keys = std::make_unique<juce::MidiKeyboardComponent>(proc.keyboardState, juce::MidiKeyboardComponent::horizontalKeyboard);
    keys->setAvailableRange(36, 84); keys->setOctaveForMiddleC(3); keys->setScrollButtonsVisible(false); addAndMakeVisible(*keys);
    keys->setBounds(12, y, 1290 - 24, designH - y - 12); keys->setKeyWidth((1290.f - 24.f) / 29.f);
}

void Panel::buildRack() {
    designW = 1200; designH = 470;
    presetBox.setBounds(470, 11, 290, 26);
    const int y = 54, H = 222; int x = 46;
    auto open = [&](const char* title, int w, bool added = false) { box(title, {x, y, w, H}, added); const int at = x + 8; x += w + 6; return at; };
    { int a = open("REMOTE", 76); tablet("hold", "HOLD", a + 8, y + 26, 44, 36, kWhite); tablet("direct", "DIRECT", a + 8, y + 88, 44, 36, kOrange); tablet("ensemble", "ENSEMBLE", a + 8, y + 150, 44, 36, kYellow); }
    { int a = open("MICROPHONE", 120); knob("micLevel", "LEVEL", a + 52, y + 40, 76); micLamp.setBounds(a + 2, y + 152, 100, 8); text("LEVEL LAMPS", {a, y + 164, 104, 14}); }
    { int a = open("INSTRUMENT / GUITAR", 180); knob("carLevel", "LEVEL", a + 42, y + 40, 76); knob("harmonics", "HARMONICS", a + 126, y + 28, 60); tablet("guitar", "GUITAR", a + 104, y + 112, 44, 36, kGreen); carLamp.setBounds(a + 2, y + 152, 84, 8); text("LEVEL LAMPS", {a, y + 164, 88, 14}); }
    { int a = open("VOICE CHARACTER", 11 * 48 + 16); character(a, y + 36, 48, 120); text("LOW", {a, y + 200, 48, 14}, 10.f); text("FREQUENCY", {a + 4 * 48, y + 200, 3 * 48, 14}, 10.f); text("HIGH", {a + 9 * 48, y + 200, 48, 14}, 10.f); }
    { int a = open("OUTPUT", designW - 46 - x); knob("balance", "BALANCE", a + 58, y + 26, 66); text("DIRECT", {a - 2, y + 90, 40, 12}, 8.5f); text("VOCODER", {a + 80, y + 90, 46, 12}, 8.5f); knob("volume", "VOLUME", a + 58, y + 122, 66); }

    const int y2 = y + H + 12;
    box("ROUTING", {46, y2, 730, 160}, true);
    routing(52, y2 + 22, 100, {"TRACK LEFT", "TRACK RIGHT", "SIDE LEFT", "SIDE RIGHT", "TONE", "NOISE"});
    box("BUILT-IN TONE", {782, y2, 372, 160}, true);
    choice("toneRoot", "ROOT", {794, y2 + 30, 80, 26}); choice("toneChord", "CHORD", {882, y2 + 30, 104, 26});
    knob("tune", "TUNE", 1028, y2 + 26, 52); knob("bandShift", "FORMANT SHIFT", 1106, y2 + 26, 52);
    text("In Live, put this on your voice track and pick the synth\ntrack under Sidechain > Audio From. It arrives at SIDE.\nTurn TONE down if you only want to hear the sidechain.", {790, y2 + 100, 356, 52}, 10.5f);
}

void Panel::paint(juce::Graphics& g) {
    g.fillAll(juce::Colour(VOC_RACK ? 0xff0e0f10 : 0xff141416));
    if (VOC_RACK) {
        for (auto r : {juce::Rectangle<int>(4, 50, 1192, 230), juce::Rectangle<int>(4, 284, 1192, 172)}) {
            g.setColour(kPanel); g.fillRoundedRectangle(r.toFloat(), 4.f);
            g.setColour(kLine.withAlpha(0.5f)); g.drawRoundedRectangle(r.toFloat(), 4.f, 1.f);
            for (int sx : {r.getX() + 12, r.getRight() - 30}) for (int sy : {r.getY() + 16, r.getBottom() - 28}) {
                g.setColour(kDark); g.fillRoundedRectangle((float)sx, (float)sy, 18.f, 11.f, 5.f);
                g.setColour(juce::Colour(0xff8a8b90)); g.fillEllipse((float)sx + 4.5f, (float)sy + 1.f, 9.f, 9.f);
            }
        }
    }
    g.setColour(kInk); g.setFont(font(23.f, true)); g.drawText(VOC_RACK ? "CHORALE 350" : "CHORALE 330", 16, 8, 200, 32, juce::Justification::centredLeft);
    g.setFont(font(13.f)); g.setColour(kInk.withAlpha(0.75f)); g.drawText(VOC_RACK ? "rack vocoder" : "vocoder, human voice, strings, organ", 182, 11, 270, 30, juce::Justification::centredLeft);
    for (auto& b : boxes) {
        const auto r = b.r.toFloat();
        g.setColour(b.added ? juce::Colour(0xff232a30) : juce::Colour(0xff202123)); g.fillRoundedRectangle(r, 4.f);
        g.setColour(b.added ? kBlue.withAlpha(0.45f) : kLine.withAlpha(0.8f)); g.drawRoundedRectangle(r.reduced(0.5f), 4.f, 1.f);
        g.setColour(kInk); g.setFont(font(11.5f, true)); g.drawFittedText(b.title, b.r.withHeight(20).reduced(4, 0), juce::Justification::centred, 1);
    }
    for (auto& t : texts) { g.setColour(t.c); g.setFont(font(t.size, t.bold)); g.drawFittedText(t.s, t.r, juce::Justification::centredTop, 3, 0.8f); }
}

//==============================================================================
VocEditor::VocEditor(VocProcessor& p) : AudioProcessorEditor(p), panel(p) {
    addAndMakeVisible(panel);
    setResizable(true, true);
    getConstrainer()->setFixedAspectRatio((double)panel.designW / panel.designH);
    setResizeLimits(panel.designW * 6 / 10, panel.designH * 6 / 10, panel.designW * 2, panel.designH * 2);
    setSize(panel.designW, panel.designH);
}
void VocEditor::resized() { panel.setTransform(juce::AffineTransform::scale((float)getWidth() / (float)panel.designW)); }
