#include "PluginEditor.h"

namespace {
const juce::Colour kBody { 0xffc9ccc6 }, kBody2 { 0xffa9ada7 }, kInk { 0xff17211d }, kJade { 0xff1f7a5c }, kDark { 0xff101513 }, kPaper { 0xfff0f1ea }, kLed { 0xffff3b28 };
juce::Font font(float size, bool bold = false) { return juce::Font(juce::FontOptions(size, bold ? juce::Font::bold : juce::Font::plain)); }
void led(juce::Graphics& g, juce::Rectangle<float> r, float level) {
    if (level > 0.02f) { g.setColour(kLed.withAlpha(0.35f * level)); g.fillEllipse(r.expanded(5.f)); }
    g.setColour(juce::Colour(0xff4a1510).interpolatedWith(kLed, level)); g.fillEllipse(r);
    g.setColour(kDark); g.drawEllipse(r, 1.2f);
}
}

Look::Look() {
    setColour(juce::ComboBox::backgroundColourId, kPaper); setColour(juce::ComboBox::textColourId, kInk);
    setColour(juce::ComboBox::outlineColourId, kInk.withAlpha(0.5f)); setColour(juce::ComboBox::arrowColourId, kInk);
    setColour(juce::PopupMenu::backgroundColourId, kPaper); setColour(juce::PopupMenu::textColourId, kInk);
    setColour(juce::PopupMenu::highlightedBackgroundColourId, kJade); setColour(juce::PopupMenu::highlightedTextColourId, juce::Colours::white);
}
juce::Font Look::getComboBoxFont(juce::ComboBox&) { return font(13.f); }

void Look::drawRotarySlider(juce::Graphics& g, int x, int y, int w, int h, float pos, float a0, float a1, juce::Slider& s) {
    const auto area = juce::Rectangle<int>(x, y, w, h).toFloat();
    const float r = juce::jmin(area.getWidth(), area.getHeight()) * 0.5f - 1.f, cx = area.getCentreX(), cy = area.getCentreY(), a = a0 + pos * (a1 - a0);
    const float alpha = s.isEnabled() ? 1.f : 0.35f;
    g.setColour(kInk.withAlpha(0.8f * alpha));
    for (int i = 0; i <= 10; ++i) {
        const float t = a0 + (float)i * 0.1f * (a1 - a0), in = i % 5 == 0 ? 0.84f : 0.9f;
        g.drawLine(cx + std::sin(t) * r * in, cy - std::cos(t) * r * in, cx + std::sin(t) * r, cy - std::cos(t) * r, i % 5 == 0 ? 2.f : 1.2f);
    }
    const float k = r * 0.76f;
    g.setColour(juce::Colours::black.withAlpha(0.25f * alpha)); g.fillEllipse(cx - k + 2, cy - k + 4, 2 * k, 2 * k);
    g.setGradientFill(juce::ColourGradient(juce::Colour(0xff3b4541).withAlpha(alpha), cx, cy - k, kDark.withAlpha(alpha), cx, cy + k, false));
    g.fillEllipse(cx - k, cy - k, 2 * k, 2 * k);
    g.setColour(juce::Colour(0xff56635d).withAlpha(alpha)); g.drawEllipse(cx - k * 0.72f, cy - k * 0.72f, 1.44f * k, 1.44f * k, 1.f);
    g.setColour(juce::Colours::white.withAlpha(alpha));
    g.drawLine(cx + std::sin(a) * k * 0.3f, cy - std::cos(a) * k * 0.3f, cx + std::sin(a) * k * 0.95f, cy - std::cos(a) * k * 0.95f, juce::jmax(2.f, r * 0.06f));
}

void Look::drawButtonBackground(juce::Graphics& g, juce::Button& b, const juce::Colour&, bool over, bool down) {
    auto r = b.getLocalBounds().toFloat().reduced(1.5f);
    if (b.getName() == "foot") {
        const float d = juce::jmin(r.getWidth(), r.getHeight()); r = r.withSizeKeepingCentre(d, d);
        g.setColour(juce::Colour(0xff6e736e)); g.fillEllipse(r);
        r = r.reduced(d * (down ? 0.2f : 0.16f));
        g.setGradientFill(juce::ColourGradient(juce::Colours::white, r.getX(), r.getY(), juce::Colour(0xff8f948f), r.getRight(), r.getBottom(), false)); g.fillEllipse(r);
        g.setColour(kInk.withAlpha(over ? 0.9f : 0.6f)); g.drawEllipse(r, 1.2f);
        return;
    }
    const bool on = b.getToggleState();
    g.setColour(on ? kJade : kPaper.withAlpha(over ? 1.f : 0.75f)); g.fillRoundedRectangle(r, 4.f);
    g.setColour(kInk.withAlpha(0.6f)); g.drawRoundedRectangle(r, 4.f, 1.f);
}
void Look::drawButtonText(juce::Graphics& g, juce::TextButton& b, bool, bool) {
    if (b.getName() == "foot") return;
    g.setColour(b.getToggleState() ? juce::Colours::white : kInk); g.setFont(font(13.f, true));
    g.drawFittedText(b.getButtonText(), b.getLocalBounds().reduced(4, 0), juce::Justification::centred, 1);
}

void Panel::knob(juce::Slider& s, const char* id, juce::Rectangle<int> r) {
    s.setSliderStyle(juce::Slider::RotaryHorizontalVerticalDrag); s.setTextBoxStyle(juce::Slider::NoTextBox, false, 0, 0);
    s.setBounds(r); s.setPopupDisplayEnabled(true, true, this); s.setTitle(proc.apvts.getParameter(id)->getName(64));
    addAndMakeVisible(s); links.add(s, {id});
    sa.add(new juce::AudioProcessorValueTreeState::SliderAttachment(proc.apvts, id, s));
}

Panel::Panel(ShoalProcessor& p) : proc(p),
    modeAtt(*p.apvts.getParameter("mode"), [this](float v) { mode = juce::roundToInt(v); showMode(); }),
    bypassAtt(*p.apvts.getParameter("bypass"), [this](float v) { foot.setToggleState(v < 0.5f, juce::dontSendNotification); repaint(); }) {
    setLookAndFeel(&look);
    knob(rate, "rate", {40, 88, 104, 104}); knob(width, "width", {176, 88, 104, 104}); knob(tune, "tune", {312, 88, 104, 104}); knob(feedback, "feedback", {448, 88, 104, 104});
    rate.setTooltip("Sweep speed, from over a minute to 15 times a second. Works in Chorus and Flange.");
    width.setTooltip("Crossfades from the TUNE setting to the full sweep. At maximum the sweep covers everything and TUNE has no effect.");
    tune.setTooltip("Delay time: up to 102 ms in Double Track and Chorus, 13 ms in Flange and Filter Matrix.");
    feedback.setTooltip("Sends the delayed sound round again. At the very top it can take off and howl.");
    const char* names[] = {"DOUBLE TRACK", "CHORUS", "FLANGE", "FILTER MATRIX"};
    const char* help[] = {"A single echo, no sweep: doubling to slapback.", "The long delay line, swept.", "The short delay line, swept.", "The short delay line held still: tune the comb by hand with TUNE."};
    for (int i = 0; i < 4; ++i) {
        const int pos = 3 - i;
        modes[i].setButtonText(names[i]); modes[i].setTooltip(help[i]); modes[i].setBounds(592, 86 + pos * 28, 128, 25);
        modes[i].onClick = [this, i] { modeAtt.setValueAsCompleteGesture((float)i); }; addAndMakeVisible(modes[i]); links.add(modes[i], {"mode=" + juce::String(i), "mode"});
    }
    filter.setButtonText("SWEEP FILTER"); filter.setClickingTogglesState(true); filter.setBounds(748, 86, 120, 25);
    filter.setTooltip("Rounds off the sweep for a liquid feel. It also narrows fast sweeps, as on the pedal."); addAndMakeVisible(filter); links.add(filter, {"filter"});
    filterAtt = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(proc.apvts, "filter", filter);
    foot.setName("foot"); foot.setTitle("Effect on or bypassed"); foot.setTooltip("Footswitch: effect or bypass"); foot.setBounds(774, 128, 68, 68);
    foot.onClick = [this] { bypassAtt.setValueAsCompleteGesture(foot.getToggleState() ? 1.f : 0.f); }; addAndMakeVisible(foot); links.add(foot, {"bypass"});

    knob(input, "input", {318, 312, 56, 56}); knob(output, "output", {410, 312, 56, 56});
    input.setTooltip("How hard the track drives the pedal. At 0 dB, a -20 dBFS signal is the level the factory tested with."); output.setTooltip("Output level");
    if (auto* c = dynamic_cast<juce::AudioParameterChoice*>(proc.apvts.getParameter("outs"))) outs.addItemList(c->choices, 1);
    outs.setTitle("Outputs"); outs.setBounds(508, 326, 210, 26); addAndMakeVisible(outs); links.add(outs, {"outs"});
    outs.setTooltip("Main left, Stereo right: the pedal's two jacks, dry minus wet and dry plus wet. Two pedals: one on each side, keeping a stereo track stereo.");
    outsAtt = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment>(proc.apvts, "outs", outs);
    int i = 1; for (auto& pr : presets()) presetBox.addItem(pr.name, i++);
    presetBox.setSelectedId(proc.getCurrentProgram() + 1, juce::dontSendNotification); presetBox.setTitle("Preset");
    presetBox.onChange = [this] { proc.setCurrentProgram(presetBox.getSelectedId() - 1); };
    presetBox.setBounds(28, 326, 250, 26); addAndMakeVisible(presetBox); links.add(presetBox, {"@sound", "@back", "@next"});
    modeAtt.sendInitialUpdate(); bypassAtt.sendInitialUpdate();
    setSize(W, H); startTimerHz(24); timerCallback();
}
Panel::~Panel() { setLookAndFeel(nullptr); }

void Panel::showMode() {
    for (int i = 0; i < 4; ++i) modes[i].setToggleState(i == mode, juce::dontSendNotification);
    const bool swept = mode == pc::Chorus || mode == pc::Flange;
    rate.setEnabled(swept); width.setEnabled(swept); repaint();
}

void Panel::timerCallback() {
    const float d = proc.engine.delay * 1000.f, c = proc.engine.clock * 0.001f, l = foot.getToggleState() ? proc.engine.lamp.load() : 0.f;
    const auto t = d <= 0 ? juce::String("DELAY  --") : "DELAY  " + juce::String(d, d < 10 ? 2 : 1) + " ms      CLOCK  " + juce::String(c, c < 100 ? 1 : 0) + " kHz";
    if (t != readout || std::abs(l - lamp) > 0.02f) { readout = t; lamp = l; repaint(40, 226, 830, 44); }
    if (!presetBox.isPopupActive() && presetBox.getSelectedId() != proc.getCurrentProgram() + 1) presetBox.setSelectedId(proc.getCurrentProgram() + 1, juce::dontSendNotification);
}

void Panel::paint(juce::Graphics& g) {
    g.setGradientFill(juce::ColourGradient(kBody, 0, 0, kBody2, 0, (float)H, false)); g.fillAll();
    g.setColour(kJade); g.fillRect(0, 0, W, 56);
    g.setColour(juce::Colours::white); g.setFont(font(32.f, true)); g.drawText("SHOAL", 28, 8, 180, 40, juce::Justification::centredLeft);
    g.setFont(font(14.f)); g.drawText("analog flanger  /  chorus  /  slapback echo", 160, 14, 420, 32, juce::Justification::centredLeft);
    g.setColour(kInk); g.setFont(font(13.f, true));
    auto label = [&](const char* s, int cx, int y) { g.drawText(s, cx - 70, y, 140, 18, juce::Justification::centred); };
    label("RATE", 92, 196); label("WIDTH", 228, 196); label("TUNE / DELAY", 364, 196); label("FEEDBACK", 500, 196); label("MODE", 656, 62); label(foot.getToggleState() ? "EFFECT ON" : "BYPASSED", 808, 200);
    g.setColour(kDark); g.fillRoundedRectangle(40.f, 232.f, 512.f, 32.f, 4.f);
    g.setColour(juce::Colour(0xff8fe0bd)); g.setFont(font(15.f)); g.drawText(readout, 40, 232, 512, 32, juce::Justification::centred);
    led(g, {600.f, 241.f, 14.f, 14.f}, lamp); g.setColour(kInk); g.setFont(font(13.f, true)); g.drawText("OVERLOAD", 624, 239, 100, 18, juce::Justification::centredLeft);
    led(g, {752.f, 241.f, 14.f, 14.f}, foot.getToggleState() ? 1.f : 0.f); g.setColour(kInk); g.drawText("STATUS", 776, 239, 90, 18, juce::Justification::centredLeft);
    g.setColour(kInk.withAlpha(0.35f)); g.drawHorizontalLine(286, 20.f, (float)W - 20.f);
    g.setColour(kInk); g.setFont(font(12.f));
    g.drawText("PRESET", 28, 304, 120, 18, juce::Justification::centredLeft); g.drawText("OUTPUTS", 508, 304, 120, 18, juce::Justification::centredLeft);
    label("INPUT TRIM", 346, 370); label("OUTPUT TRIM", 438, 370);
}

ShoalEditor::ShoalEditor(ShoalProcessor& p) : AudioProcessorEditor(p), panel(p) {
    addAndMakeVisible(panel);
    setResizable(true, true);
    getConstrainer()->setFixedAspectRatio((double)Panel::W / Panel::H);
    setResizeLimits(Panel::W * 6 / 10, Panel::H * 6 / 10, Panel::W * 2, Panel::H * 2);
    setSize(Panel::W, Panel::H);
}
