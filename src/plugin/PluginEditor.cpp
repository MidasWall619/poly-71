#include "PluginEditor.h"

namespace {
const juce::Colour kPanel { 0xff1b1b1d };
const juce::Colour kWood { 0xff5a3a22 };
const juce::Colour kText { 0xffe9e4d8 };
const juce::Colour kAccent { 0xffd8b25a };
const juce::Colour kLed { 0xffff3b30 };
constexpr int kRowH = 206;
constexpr int kSwitchW = 92;
constexpr int kSwitchesPerCol = 3;
constexpr int kKeyboardH = 70;
constexpr int kMargin = 10;
constexpr int kWidth = 1460;
}

PolyLook::PolyLook() {
    setColour(juce::ComboBox::backgroundColourId, juce::Colour(0xff2a2a2d));
    setColour(juce::ComboBox::textColourId, kText);
    setColour(juce::ComboBox::outlineColourId, juce::Colour(0xff444448));
    setColour(juce::PopupMenu::backgroundColourId, juce::Colour(0xff232326));
    setColour(juce::TextButton::textColourOffId, kText);
    setColour(juce::TextButton::textColourOnId, juce::Colours::white);
    setColour(juce::Label::textColourId, kText);
}

void PolyLook::drawLinearSlider(juce::Graphics& g, int x, int y, int w, int h, float pos, float, float,
                                juce::Slider::SliderStyle, juce::Slider&) {
    const float cx = x + w * 0.5f;
    g.setColour(juce::Colour(0xff0c0c0d));
    g.fillRoundedRectangle(cx - 2.5f, (float)y, 5.f, (float)h, 2.f);
    // scale ticks 0..10
    g.setColour(kText.withAlpha(0.35f));
    for (int i = 0; i <= 10; ++i) {
        const float ty = y + h - h * i / 10.f;
        g.drawLine(cx - 11.f, ty, cx - 6.f, ty, i % 5 == 0 ? 1.2f : 0.6f);
    }
    // cap
    juce::Rectangle<float> cap(cx - 11.f, pos - 7.f, 22.f, 14.f);
    g.setColour(juce::Colour(0xffefefef));
    g.fillRoundedRectangle(cap, 2.f);
    g.setColour(juce::Colour(0xff111111));
    g.drawLine(cap.getX() + 2, cap.getCentreY(), cap.getRight() - 2, cap.getCentreY(), 2.f);
}

void PolyLook::drawButtonBackground(juce::Graphics& g, juce::Button& b, const juce::Colour&, bool over, bool down) {
    auto r = b.getLocalBounds().toFloat().reduced(1.5f);
    g.setColour(juce::Colour(down ? 0xff3a3a3e : (over ? 0xff333337 : 0xff2a2a2d)));
    g.fillRoundedRectangle(r, 3.f);
    if (b.getToggleState()) {
        g.setColour(kLed);
        g.fillEllipse(r.getCentreX() - 3.f, r.getY() + 3.f, 6.f, 6.f);
    }
}

int PolyEmuEditor::widthOf(const pdefs::Def& d) {
    switch (d.kind) {
        case pdefs::Kind::Slider: return 50;
        case pdefs::Kind::Toggle: return 54;
        case pdefs::Kind::Choice: return 92;
    }
    return 50;
}

int PolyEmuEditor::sectionWidth(const Section& s) {
    int sliders = 0, switches = 0;
    for (auto& c : s.controls) (c.def->kind == pdefs::Kind::Slider ? sliders : switches)++;
    const int cols = (switches + kSwitchesPerCol - 1) / kSwitchesPerCol;
    return std::max(110, 16 + cols * kSwitchW + sliders * 50);
}

PolyEmuEditor::PolyEmuEditor(PolyEmuProcessor& p)
    : AudioProcessorEditor(p), proc(p),
      keyboard(p.keyboardState, juce::MidiKeyboardComponent::horizontalKeyboard) {
    setLookAndFeel(&look);
    for (auto& sec : pdefs::sections()) {
        Section s; s.title = sec.first;
        for (auto& d : sec.second) {
            Control c; c.def = &d;
            c.label = std::make_unique<juce::Label>(juce::String(), d.label);
            c.label->setJustificationType(juce::Justification::centred);
            c.label->setFont(juce::FontOptions(10.5f, juce::Font::bold));
            if (d.kind == pdefs::Kind::Slider) {
                auto sl = std::make_unique<juce::Slider>(juce::Slider::LinearVertical, juce::Slider::NoTextBox);
                sl->setPopupDisplayEnabled(true, true, this);
                sl->setTooltip(d.name);
                c.sa = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(proc.apvts, d.id, *sl);
                c.comp = std::move(sl);
            } else if (d.kind == pdefs::Kind::Toggle) {
                auto b = std::make_unique<juce::TextButton>();
                b->setClickingTogglesState(true);
                c.ba = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(proc.apvts, d.id, *b);
                c.comp = std::move(b);
            } else {
                auto cb = std::make_unique<juce::ComboBox>();
                cb->addItemList(juce::StringArray::fromTokens(d.choices, "|", ""), 1);
                c.ca = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment>(proc.apvts, d.id, *cb);
                c.comp = std::move(cb);
            }
            addAndMakeVisible(*c.comp);
            addAndMakeVisible(*c.label);
            s.controls.push_back(std::move(c));
        }
        sections.push_back(std::move(s));
    }
    keyboard.setAvailableRange(28, 98);   // the 71 Polymoog keys, E to D
    keyboard.setKeyWidth(kWidth / 42.f * 0.98f);
    addAndMakeVisible(keyboard);

    // lay sections into rows to find the height
    int x = kMargin, rows = 1;
    for (auto& s : sections) {
        const int w = sectionWidth(s);
        if (x + w > kWidth - kMargin) { x = kMargin; ++rows; }
        x += w + 8;
    }
    setSize(kWidth, 56 + rows * (kRowH + 8) + kKeyboardH + kMargin);
}

PolyEmuEditor::~PolyEmuEditor() { setLookAndFeel(nullptr); }

void PolyEmuEditor::paint(juce::Graphics& g) {
    g.fillAll(kWood);
    g.setColour(juce::Colour(0xff111113));
    g.fillRect(getLocalBounds().reduced(6));
    g.setColour(kText);
    g.setFont(juce::FontOptions(24.f, juce::Font::bold));
    g.drawText("OMNI-MOOG", 20, 12, 300, 32, juce::Justification::left);
    g.setFont(juce::FontOptions(12.f));
    g.setColour(kAccent);
    g.drawText("71-key divide-down polyphonic synthesizer  -  circuit emulation", 170, 20, 600, 20,
               juce::Justification::left);
    for (auto& s : sections) {
        g.setColour(kPanel);
        g.fillRoundedRectangle(s.bounds.toFloat(), 5.f);
        g.setColour(juce::Colour(0xff3a3a3e));
        g.drawRoundedRectangle(s.bounds.toFloat(), 5.f, 1.f);
        g.setColour(kAccent);
        g.setFont(juce::FontOptions(11.5f, juce::Font::bold));
        g.drawText(s.title, s.bounds.withHeight(22), juce::Justification::centred);
    }
}

void PolyEmuEditor::resized() {
    int x = kMargin, y = 56;
    for (auto& s : sections) {
        const int w = sectionWidth(s);
        if (x + w > kWidth - kMargin) { x = kMargin; y += kRowH + 8; }
        s.bounds = { x, y, w, kRowH };
        int sliders = 0, switches = 0;
        for (auto& c : s.controls) (c.def->kind == pdefs::Kind::Slider ? sliders : switches)++;
        const int cols = (switches + kSwitchesPerCol - 1) / kSwitchesPerCol;
        int cx = x + (w - cols * kSwitchW - sliders * 50) / 2;
        // switches (buttons and selectors) stacked in columns on the left
        int si = 0;
        for (auto& c : s.controls) {
            if (c.def->kind == pdefs::Kind::Slider) continue;
            const int col = si / kSwitchesPerCol, row = si % kSwitchesPerCol;
            const int bx = cx + col * kSwitchW, by = y + 28 + row * 56;
            c.label->setBounds(bx, by, kSwitchW, 16);
            if (c.def->kind == pdefs::Kind::Toggle) c.comp->setBounds(bx + 18, by + 18, kSwitchW - 36, 26);
            else c.comp->setBounds(bx + 4, by + 18, kSwitchW - 8, 26);
            ++si;
        }
        cx += cols * kSwitchW;
        for (auto& c : s.controls) {
            if (c.def->kind != pdefs::Kind::Slider) continue;
            c.comp->setBounds(cx + 2, y + 30, 46, kRowH - 60);
            c.label->setBounds(cx - 4, y + kRowH - 26, 58, 18);
            cx += 50;
        }
        x += w + 8;
    }
    keyboard.setBounds(kMargin, getHeight() - kKeyboardH - kMargin, getWidth() - 2 * kMargin, kKeyboardH);
}
