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
    if (b.getRadioGroupId() != 0) {           // page tabs light up instead of showing an LED
        if (b.getToggleState()) { g.setColour(kAccent.withAlpha(0.85f)); g.fillRoundedRectangle(r, 3.f); }
        return;
    }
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

//==============================================================================
// Patch bay

namespace {
constexpr int kNumAudioSrc = poly::SrcNoise;      // DIRECT..MIX are audio outputs
constexpr int kNumAudioDst = poly::DstShIn;       // VCF IN..RING B are audio inputs
constexpr float kJackR = 11.f;
}

PatchBay::PatchBay(PolyEmuProcessor& p) : proc(p) {
    for (auto& l : last) l = -2;
    startTimerHz(15);
}

juce::Colour PatchBay::cableColour(int src) {
    static const juce::uint32 c[] = { 0xffd83a2e, 0xffe8862a, 0xffe8c62a, 0xff3aa34a, 0xff2a8fd8,
                                      0xff8a4ad8, 0xffd84aa8, 0xffe8e4d8, 0xff8c8c8c, 0xff2ad8c6 };
    return juce::Colour(c[src % 10]);
}

void PatchBay::resized() {
    const float w = (float)getWidth(), h = (float)getHeight();
    const float topY = 62.f, botY = h - 66.f;
    // outputs: audio group then modulation group, one row across the top
    const float pitchO = (w - 60.f) / (poly::kNumSrc + 1);
    float x = 30.f + pitchO * 0.5f;
    for (int i = 0; i < poly::kNumSrc; ++i) {
        if (i == kNumAudioSrc) x += pitchO;
        srcPos[i] = { x, topY }; x += pitchO;
    }
    const float pitchI = std::min(86.f, (w - 60.f) / (poly::kNumDst + 1));
    const float rowW = pitchI * (poly::kNumDst + 1);
    x = (w - rowW) * 0.5f + pitchI * 0.5f;
    for (int i = 0; i < poly::kNumDst; ++i) {
        if (i == kNumAudioDst) x += pitchI;
        dstPos[i] = { x, botY }; x += pitchI;
    }
    auto box = [](juce::Point<float> a, juce::Point<float> b, float pitch) {
        return juce::Rectangle<float>(a.x - pitch * 0.5f + 4.f, a.y - 40.f, b.x - a.x + pitch - 8.f, 82.f);
    };
    groups[0] = box(srcPos[0], srcPos[kNumAudioSrc - 1], pitchO);
    groups[1] = box(srcPos[kNumAudioSrc], srcPos[poly::kNumSrc - 1], pitchO);
    groups[2] = box(dstPos[0], dstPos[kNumAudioDst - 1], pitchI);
    groups[3] = box(dstPos[kNumAudioDst], dstPos[poly::kNumDst - 1], pitchI);
}

int PatchBay::srcAt(juce::Point<float> p) const {
    for (int i = 0; i < poly::kNumSrc; ++i) if (p.getDistanceFrom(srcPos[i]) < kJackR + 5.f) return i;
    return -1;
}

int PatchBay::dstAt(juce::Point<float> p) const {
    for (int i = 0; i < poly::kNumDst; ++i) if (p.getDistanceFrom(dstPos[i]) < kJackR + 5.f) return i;
    return -1;
}

void PatchBay::drawJack(juce::Graphics& g, juce::Point<float> c, const char* label, bool lit, bool hover) const {
    g.setColour(juce::Colour(hover ? 0xff8a8a90 : 0xff5c5c62));
    g.fillEllipse(c.x - kJackR, c.y - kJackR, 2 * kJackR, 2 * kJackR);
    g.setColour(juce::Colour(0xff0a0a0a));
    g.fillEllipse(c.x - 5.f, c.y - 5.f, 10.f, 10.f);
    if (lit) { g.setColour(kAccent); g.drawEllipse(c.x - kJackR - 2.f, c.y - kJackR - 2.f, 2 * kJackR + 4.f, 2 * kJackR + 4.f, 1.5f); }
    g.setColour(kText);
    g.setFont(juce::FontOptions(10.f, juce::Font::bold));
    g.drawFittedText(label, juce::Rectangle<int>((int)c.x - 40, (int)c.y - 36, 80, 20), juce::Justification::centred, 2, 0.8f);
}

void PatchBay::drawCable(juce::Graphics& g, juce::Point<float> a, juce::Point<float> b, juce::Colour col) const {
    const float dist = a.getDistanceFrom(b);
    const float sag = 30.f + dist * 0.22f;
    juce::Path p;
    p.startNewSubPath(a);
    p.cubicTo(a.translated(0, sag), b.translated(0, sag), b);
    g.setColour(juce::Colours::black.withAlpha(0.45f));
    g.strokePath(p, juce::PathStrokeType(7.f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded),
                 juce::AffineTransform::translation(2.f, 4.f));
    g.setColour(col.darker(0.5f));
    g.strokePath(p, juce::PathStrokeType(6.f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
    g.setColour(col);
    g.strokePath(p, juce::PathStrokeType(3.5f, juce::PathStrokeType::curved, juce::PathStrokeType::rounded));
    for (auto e : { a, b }) {
        g.setColour(col.darker(0.3f));
        g.fillEllipse(e.x - 7.f, e.y - 7.f, 14.f, 14.f);
        g.setColour(juce::Colour(0xffcfcfcf));
        g.fillEllipse(e.x - 3.f, e.y - 3.f, 6.f, 6.f);
    }
}

void PatchBay::paint(juce::Graphics& g) {
    g.setColour(kPanel);
    g.fillRoundedRectangle(getLocalBounds().toFloat(), 5.f);
    g.setColour(juce::Colour(0xff3a3a3e));
    g.drawRoundedRectangle(getLocalBounds().toFloat().reduced(0.5f), 5.f, 1.f);

    static const char* names[4] = { "AUDIO OUT", "MODULATION OUT", "AUDIO IN", "CONTROL IN" };
    for (int i = 0; i < 4; ++i) {
        g.setColour(juce::Colour(0xff26262a));
        g.fillRoundedRectangle(groups[i], 4.f);
        g.setColour(kAccent);
        g.setFont(juce::FontOptions(10.5f, juce::Font::bold));
        const auto r = groups[i].toNearestInt();
        if (i < 2) g.drawText(names[i], r.getX(), r.getY() - 16, r.getWidth(), 14, juce::Justification::centred);
        else g.drawText(names[i], r.getX(), r.getBottom() + 2, r.getWidth(), 14, juce::Justification::centred);
    }

    bool srcUsed[poly::kNumSrc] {};
    for (int d = 0; d < poly::kNumDst; ++d) if (proc.getPatch(d) >= 0) srcUsed[proc.getPatch(d)] = true;
    for (int i = 0; i < poly::kNumSrc; ++i) drawJack(g, srcPos[i], poly::srcInfo(i).label, srcUsed[i], i == hoverSrc);
    for (int i = 0; i < poly::kNumDst; ++i) drawJack(g, dstPos[i], poly::dstInfo(i).label, proc.getPatch(i) >= 0, i == hoverDst);

    for (int d = 0; d < poly::kNumDst; ++d) {
        const int s = proc.getPatch(d);
        if (s >= 0) drawCable(g, srcPos[s], dstPos[d], cableColour(s));
    }
    if (dragSrc >= 0) drawCable(g, srcPos[dragSrc], dragPt, cableColour(dragSrc));
    if (dragDst >= 0) drawCable(g, dragPt, dstPos[dragDst], kText);

    // info line: what is under the mouse, or the normal connection
    juce::String info = "Drag from an output to an input. An empty input carries its normal Polymoog signal. "
                        "Drag a plugged cable away, or double-click an input, to unplug.";
    if (hoverSrc >= 0) info = juce::String(poly::srcInfo(hoverSrc).label) + ":  " + poly::srcInfo(hoverSrc).tip;
    if (hoverDst >= 0) {
        info = juce::String(poly::dstInfo(hoverDst).label) + ":  " + poly::dstInfo(hoverDst).tip;
        if (proc.getPatch(hoverDst) >= 0) info << "   [patched from " << poly::srcInfo(proc.getPatch(hoverDst)).label << "]";
    }
    const juce::FontOptions f(12.f);
    const auto tw = juce::GlyphArrangement::getStringWidthInt(juce::Font(f), info) + 24;
    const juce::Rectangle<float> strip((getWidth() - tw) * 0.5f, getHeight() * 0.5f - 12.f, (float)tw, 24.f);
    g.setColour(juce::Colour(0xe0111113));
    g.fillRoundedRectangle(strip, 4.f);
    g.setColour(kText.withAlpha(0.85f));
    g.setFont(f);
    g.drawText(info, strip, juce::Justification::centred);
}

void PatchBay::mouseDown(const juce::MouseEvent& e) {
    const auto p = e.position;
    dragPt = p;
    if (const int s = srcAt(p); s >= 0) { dragSrc = s; }
    else if (const int d = dstAt(p); d >= 0) {
        if (proc.getPatch(d) >= 0) { dragSrc = proc.getPatch(d); proc.setPatch(d, -1); proc.updateHostDisplay(); }
        else dragDst = d;
    }
    repaint();
}

void PatchBay::mouseDrag(const juce::MouseEvent& e) {
    dragPt = e.position;
    hoverSrc = dragDst >= 0 ? srcAt(e.position) : -1;
    hoverDst = dragSrc >= 0 ? dstAt(e.position) : -1;
    repaint();
}

void PatchBay::mouseUp(const juce::MouseEvent& e) {
    if (dragSrc >= 0) { if (const int d = dstAt(e.position); d >= 0) proc.setPatch(d, dragSrc); }
    if (dragDst >= 0) { if (const int s = srcAt(e.position); s >= 0) proc.setPatch(dragDst, s); }
    if (dragSrc >= 0 || dragDst >= 0) proc.updateHostDisplay();
    dragSrc = dragDst = -1;
    mouseMove(e);
}

void PatchBay::mouseDoubleClick(const juce::MouseEvent& e) {
    if (const int d = dstAt(e.position); d >= 0) { proc.setPatch(d, -1); proc.updateHostDisplay(); repaint(); }
}

void PatchBay::mouseMove(const juce::MouseEvent& e) {
    const int s = srcAt(e.position), d = dstAt(e.position);
    if (s != hoverSrc || d != hoverDst) { hoverSrc = s; hoverDst = d; repaint(); }
}

void PatchBay::mouseExit(const juce::MouseEvent&) { hoverSrc = hoverDst = -1; repaint(); }

juce::String PatchBay::getTooltip() {
    if (hoverSrc >= 0) return poly::srcInfo(hoverSrc).tip;
    if (hoverDst >= 0) return poly::dstInfo(hoverDst).tip;
    return {};
}

void PatchBay::clearAll() {
    for (int d = 0; d < poly::kNumDst; ++d) proc.setPatch(d, -1);
    proc.updateHostDisplay();
    repaint();
}

void PatchBay::timerCallback() {
    // repaint when the patch changes from outside (session recall, preset load)
    bool changed = false;
    for (int d = 0; d < poly::kNumDst; ++d)
        if (last[d] != proc.getPatch(d)) { last[d] = proc.getPatch(d); changed = true; }
    if (changed) repaint();
}

//==============================================================================

PolyEmuEditor::PolyEmuEditor(PolyEmuProcessor& p)
    : AudioProcessorEditor(p), proc(p),
      keyboard(p.keyboardState, juce::MidiKeyboardComponent::horizontalKeyboard), bay(p) {
    setLookAndFeel(&look);
    auto build = [&](const std::vector<std::pair<const char*, std::vector<pdefs::Def>>>& defs, int pg) {
      for (auto& sec : defs) {
        Section s; s.title = sec.first; s.page = pg;
        for (auto& d : sec.second) {
            Control c; c.def = &d;
            c.label = std::make_unique<juce::Label>(juce::String(), d.label);
            c.label->setJustificationType(juce::Justification::centred);
            c.label->setFont(juce::FontOptions(10.5f, juce::Font::bold));
            if (d.kind == pdefs::Kind::Slider) {
                auto sl = std::make_unique<learn::Slider>(juce::Slider::LinearVertical, juce::Slider::NoTextBox);
                sl->setPopupDisplayEnabled(true, true, this);
                sl->setTooltip(d.name);
                c.sa = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(proc.apvts, d.id, *sl);
                c.comp = std::move(sl);
            } else if (d.kind == pdefs::Kind::Toggle) {
                auto b = std::make_unique<learn::TextButton>();
                b->setClickingTogglesState(true);
                b->setTooltip(d.name);
                c.ba = std::make_unique<juce::AudioProcessorValueTreeState::ButtonAttachment>(proc.apvts, d.id, *b);
                c.comp = std::move(b);
            } else {
                auto cb = std::make_unique<learn::ComboBox>();
                cb->addItemList(juce::StringArray::fromTokens(d.choices, "|", ""), 1);
                cb->setTooltip(d.name);
                c.ca = std::make_unique<juce::AudioProcessorValueTreeState::ComboBoxAttachment>(proc.apvts, d.id, *cb);
                c.comp = std::move(cb);
            }
            addChildComponent(*c.comp);
            links.add(*c.comp, { d.id });
            addChildComponent(*c.label);
            s.controls.push_back(std::move(c));
        }
        sections.push_back(std::move(s));
      }
    };
    build(pdefs::sections(), 0);
    build(pdefs::patchSections(), 1);

    keyboard.setAvailableRange(28, 98);   // the 71 Polymoog keys, E to D
    keyboard.setKeyWidth(kWidth / 42.f * 0.98f);
    addAndMakeVisible(keyboard);
    addChildComponent(bay);

    for (auto* b : std::initializer_list<juce::TextButton*> { &panelBtn, &patchBtn }) {
        b->setClickingTogglesState(true);
        b->setColour(juce::TextButton::textColourOnId, juce::Colour(0xff111113));
        b->setRadioGroupId(71);
        addAndMakeVisible(*b);
    }
    panelBtn.onClick = [this] { if (panelBtn.getToggleState()) showPage(0); };
    patchBtn.onClick = [this] { if (patchBtn.getToggleState()) showPage(1); };
    clearBtn.onClick = [this] { bay.clearAll(); };
    addChildComponent(clearBtn);
    links.add(panelBtn, { "!panel" }); links.add(patchBtn, { "!patch" }); links.add(clearBtn, { "@cables" });

    // lay page-1 sections into rows to find the height
    int x = kMargin;
    for (auto& s : sections) {
        if (s.page != 0) continue;
        const int w = sectionWidth(s);
        if (x + w > kWidth - kMargin) { x = kMargin; ++rows; }
        x += w + 8;
    }
    setSize(kWidth, 56 + rows * (kRowH + 8) + kKeyboardH + kMargin);
    panelBtn.setToggleState(true, juce::dontSendNotification);
    showPage(0);
}

PolyEmuEditor::~PolyEmuEditor() { setLookAndFeel(nullptr); }

void PolyEmuEditor::showPage(int p) {
    page = p;
    for (auto& s : sections)
        for (auto& c : s.controls) { c.comp->setVisible(s.page == p); c.label->setVisible(s.page == p); }
    bay.setVisible(p == 1);
    clearBtn.setVisible(p == 1);
    repaint();
}

void PolyEmuEditor::paint(juce::Graphics& g) {
    g.fillAll(kWood);
    g.setColour(juce::Colour(0xff111113));
    g.fillRect(getLocalBounds().reduced(6));
    g.setColour(kText);
    g.setFont(juce::FontOptions(24.f, juce::Font::bold));
    g.drawText("GOOM", 20, 12, 300, 32, juce::Justification::left);
    g.setFont(juce::FontOptions(12.f));
    g.setColour(kAccent);
    g.drawText("71-key divide-down polyphonic synthesizer  -  circuit emulation", 170, 20, 600, 20,
               juce::Justification::left);
    for (auto& s : sections) {
        if (s.page != page) continue;
        g.setColour(kPanel);
        g.fillRoundedRectangle(s.bounds.toFloat(), 5.f);
        g.setColour(juce::Colour(0xff3a3a3e));
        g.drawRoundedRectangle(s.bounds.toFloat(), 5.f, 1.f);
        g.setColour(kAccent);
        g.setFont(juce::FontOptions(11.5f, juce::Font::bold));
        g.drawText(s.title, s.bounds.withHeight(22), juce::Justification::centred);
    }
    if (page == 1 && !helpBox.isEmpty()) {
        g.setColour(kPanel);
        g.fillRoundedRectangle(helpBox.toFloat(), 5.f);
        g.setColour(juce::Colour(0xff3a3a3e));
        g.drawRoundedRectangle(helpBox.toFloat(), 5.f, 1.f);
        g.setColour(kAccent);
        g.setFont(juce::FontOptions(11.5f, juce::Font::bold));
        g.drawText("THE MODS", helpBox.withHeight(22), juce::Justification::centred);
        g.setColour(kText.withAlpha(0.85f));
        g.setFont(juce::FontOptions(11.f));
        g.drawFittedText(
            "SELF OSC: emphasis trimmer removed, the ladder screams on its own.\n"
            "DRIVE: VCF input gain hot-wired, Moog-ladder saturation.\n"
            "FEEDBK: output looped back into the VCF, the Minimoog headphone trick.\n"
            "DIV ROT: tired divider chips. Dropped divisions, wrong octaves, crackle.\n"
            "CLOCK: loosened master-clock PLL. Drift, warble and tape-like flutter.\n"
            "SAG: starved power supply. Pitch droop, squash and 120 Hz hum.\n"
            "RAIL: Mode-board op-amps pushed into the rails.\n"
            "BLEED: leaky key VCAs. Every key whispers all the time.",
            helpBox.reduced(12, 0).withTrimmedTop(26).withTrimmedBottom(8), juce::Justification::topLeft, 12, 1.f);
    }
}

void PolyEmuEditor::layoutSection(Section& s, int x, int y) {
    const int w = sectionWidth(s);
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
}

void PolyEmuEditor::resized() {
    panelBtn.setBounds(kWidth - 330, 14, 110, 28);
    patchBtn.setBounds(kWidth - 214, 14, 130, 28);
    clearBtn.setBounds(kWidth - 520, 14, 150, 28);

    // page 1: front panel
    int x = kMargin, y = 56;
    for (auto& s : sections) {
        if (s.page != 0) continue;
        const int w = sectionWidth(s);
        if (x + w > kWidth - kMargin) { x = kMargin; y += kRowH + 8; }
        layoutSection(s, x, y);
        x += w + 8;
    }
    // page 2: patch bay fills all rows but the last, attenuators and mods below it
    const int lastRowY = 56 + (rows - 1) * (kRowH + 8);
    bay.setBounds(kMargin, 56, kWidth - 2 * kMargin, lastRowY - 8 - 56);
    x = kMargin;
    for (auto& s : sections) {
        if (s.page != 1) continue;
        layoutSection(s, x, lastRowY);
        x += sectionWidth(s) + 8;
    }
    helpBox = { x, lastRowY, kWidth - kMargin - x, kRowH };
    keyboard.setBounds(kMargin, getHeight() - kKeyboardH - kMargin, getWidth() - 2 * kMargin, kKeyboardH);
}
