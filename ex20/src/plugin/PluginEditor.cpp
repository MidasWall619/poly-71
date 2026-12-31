#include "PluginEditor.h"
#include <BinaryData.h>

namespace ui {
using juce::Colour; using juce::Graphics; using juce::Justification; using juce::Rectangle; using juce::String; using ex20::Patch;
namespace {
const Colour kRack { 0xff1d1e21 }, kPrint { 0xffe9e7df }, kLine { 0xff8f9094 }, kRed { 0xffff3a24 }, kKeyGrey { 0xffc9c8c2 }, kKeyLit { 0xfff6f3e8 }, kLcd { 0xff9db32b }, kLcdInk { 0xff17200a };
juce::Font body(float h, float track = .02f) { static const auto t = juce::Typeface::createSystemTypefaceFor(BinaryData::MontserratSemiBold_ttf, BinaryData::MontserratSemiBold_ttfSize); return juce::Font(juce::FontOptions(t).withHeight(h)).withExtraKerningFactor(track); }
void textAt(Graphics& g, const String& s, float cx, float cy, float h, Colour c, float track = .05f, float w = 260) { g.setColour(c); g.setFont(body(h, track)); g.drawText(s, Rectangle<float>(w, h + 6).withCentre({ cx, cy }), Justification::centred, false); }
const Rectangle<float> kLcdBox { 92, 30, 400, 208 }, kBankBox { 504, 30, 520, 208 }, kMatrixBox { 1036, 30, 352, 208 }, kVolBox { 92, 262, 214, 164 }, kVoiceBox { 318, 262, 834, 164 }, kSlotBox { 1164, 262, 224, 164 };

// 5 by 7 dots, one byte a column, for the characters from space to underscore
const unsigned char kDots[64][5] = {
    {0,0,0,0,0},{0,0,0x5f,0,0},{0,7,0,7,0},{0x14,0x7f,0x14,0x7f,0x14},{0x24,0x2a,0x7f,0x2a,0x12},{0x23,0x13,8,0x64,0x62},{0x36,0x49,0x56,0x20,0x50},{0,8,7,3,0},{0,0x1c,0x22,0x41,0},{0,0x41,0x22,0x1c,0},{0x2a,0x1c,0x7f,0x1c,0x2a},{8,8,0x3e,8,8},{0,0x80,0x70,0x30,0},{8,8,8,8,8},{0,0,0x60,0x60,0},{0x20,0x10,8,4,2},
    {0x3e,0x51,0x49,0x45,0x3e},{0,0x42,0x7f,0x40,0},{0x72,0x49,0x49,0x49,0x46},{0x21,0x41,0x49,0x4d,0x33},{0x18,0x14,0x12,0x7f,0x10},{0x27,0x45,0x45,0x45,0x39},{0x3c,0x4a,0x49,0x49,0x31},{0x41,0x21,0x11,9,7},{0x36,0x49,0x49,0x49,0x36},{0x46,0x49,0x49,0x29,0x1e},{0,0,0x14,0,0},{0,0x40,0x34,0,0},{0,8,0x14,0x22,0x41},{0x14,0x14,0x14,0x14,0x14},{0,0x41,0x22,0x14,8},{2,1,0x59,9,6},
    {0x3e,0x41,0x5d,0x59,0x4e},{0x7c,0x12,0x11,0x12,0x7c},{0x7f,0x49,0x49,0x49,0x36},{0x3e,0x41,0x41,0x41,0x22},{0x7f,0x41,0x41,0x41,0x3e},{0x7f,0x49,0x49,0x49,0x41},{0x7f,9,9,9,1},{0x3e,0x41,0x41,0x51,0x73},{0x7f,8,8,8,0x7f},{0,0x41,0x7f,0x41,0},{0x20,0x40,0x41,0x3f,1},{0x7f,8,0x14,0x22,0x41},{0x7f,0x40,0x40,0x40,0x40},{0x7f,2,0x1c,2,0x7f},{0x7f,4,8,0x10,0x7f},{0x3e,0x41,0x41,0x41,0x3e},
    {0x7f,9,9,9,6},{0x3e,0x41,0x51,0x21,0x5e},{0x7f,9,0x19,0x29,0x46},{0x26,0x49,0x49,0x49,0x32},{3,1,0x7f,1,3},{0x3f,0x40,0x40,0x40,0x3f},{0x1f,0x20,0x40,0x20,0x1f},{0x3f,0x40,0x38,0x40,0x3f},{0x63,0x14,8,0x14,0x63},{3,4,0x78,4,3},{0x61,0x59,0x49,0x4d,0x43},{0,0x7f,0x41,0x41,0x41},{2,4,8,0x10,0x20},{0,0x41,0x41,0x41,0x7f},{4,2,1,2,4},{0x40,0x40,0x40,0x40,0x40} };

String seconds(float v) { return v < 1 ? String(juce::roundToInt(v * 1000)) + " MS" : String(v, 1) + " S"; }
std::function<String(float)> list(std::initializer_list<const char*> n) { std::vector<String> v; for (auto* s : n) v.push_back(s); return [v](float x) { return v[(size_t) juce::jlimit(0, (int) v.size() - 1, juce::roundToInt(x))]; }; }
}

const std::vector<Setting>& settings() {
    static const std::vector<Setting> all = [] {
        std::vector<Setting> v; using L = ex20::LayerSettings; using F = ex20::FilterSettings; using E = ex20::EnsembleSettings;
        auto plain = [](int places) { return [places](float x) { return String(x, places); }; };
        auto lay = [&](const char* id, const char* label, const char* name, int page, float lo, float hi, bool whole, auto member, std::function<String(float)> text, float curve = 1) {
            v.push_back({ id, label, name, page, lo, hi, whole, [member](const Patch& p, int l) { return (float) (p.layer[l].*member); }, [member](Patch& p, int l, float x) { auto& r = p.layer[l].*member; r = (std::decay_t<decltype(r)>) x; }, text, curve }); };
        auto fil = [&](const char* id, const char* label, const char* name, float lo, float hi, auto member, std::function<String(float)> text = {}) {
            if (!text) text = [](float x) { return String(juce::roundToInt(x)); };
            v.push_back({ id, label, name, FilterPage, lo, hi, true, [member](const Patch& p, int) { return (float) (p.filter.*member); }, [member](Patch& p, int, float x) { auto& r = p.filter.*member; r = (std::decay_t<decltype(r)>) x; }, text }); };
        auto ens = [&](const char* id, const char* label, const char* name, float hi, auto member, std::function<String(float)> text) {
            v.push_back({ id, label, name, Output, 0, hi, true, [member](const Patch& p, int) { return (float) (p.ensemble.*member); }, [member](Patch& p, int, float x) { auto& r = p.ensemble.*member; r = (std::decay_t<decltype(r)>) x; }, text }); };
        const auto onoff = list({ "OFF", "ON" });
        for (int i = 0; i < 16; ++i) v.push_back({ "bar" + String(i + 1), String(i + 1), "HARMONIC " + String(i + 1), Harmonics, 0, 1, false, [i](const Patch& p, int l) { return p.layer[l].bar[i]; }, [i](Patch& p, int l, float x) { p.layer[l].bar[i] = x; }, [](float x) { return String(juce::roundToInt(x * 100)); } });
        lay("on", "ON", "VOICE LAYER", VoicePage, 0, 1, true, &L::on, onoff);
        lay("level", "LEVEL", "LEVEL", VoicePage, 0, 1, false, &L::level, [](float x) { return String(juce::roundToInt(x * 127)); });
        lay("wave", "WAVE", "WAVE TYPE", VoicePage, 0, 1, true, &L::wave, list({ "HARMONICS", "FIXED FORMANT" }));
        lay("upper", "17-31", "HARMONICS 17 TO 31", VoicePage, 0, 1, false, &L::upper, [](float x) { return String(juce::roundToInt(x * 100)); });
        lay("bright", "BRIGHT", "TONE STAGE", VoicePage, 0, 1, true, &L::bright, list({ "MELLOW, 6 DB PER OCTAVE", "BRIGHT" }));
        lay("route", "ROUTE", "ROUTED TO", VoicePage, 0, 7, true, &L::route, list({ "LEFT", "RIGHT", "LEFT + RIGHT", "FILTER", "ENSEMBLE", "RIGHT + FILTER", "LEFT + ENSEMBLE", "ENSEMBLE + FILTER" }));
        lay("touch", "TOUCH", "TOUCH", VoicePage, 0, 4, true, &L::touch, list({ "FULL", "HALF LEVEL", "OFF", "SOFT NOTES ONLY", "HARD NOTES ONLY" }));
        lay("transpose", "TRANSP", "TRANSPOSE", VoicePage, -24, 24, true, &L::transpose, plain(0));
        lay("detune", "DETUNE", "DETUNE", VoicePage, -40, 40, true, &L::detune, plain(0));
        lay("zone", "ZONE", "KEYBOARD ZONE", VoicePage, 0, 5, true, &L::zone, list({ "ALL KEYS", "C1 TO F#1", "G1 TO F#2", "G2 TO F#3", "G3 TO F#4", "G4 UPWARDS" }));
        lay("attack", "ATTACK", "ATTACK", Envelope, 0, 4, false, &L::attack, seconds, 3); lay("decay", "DECAY", "DECAY (20 DB)", Envelope, .03f, 12, false, &L::decay, seconds, 3);
        lay("sustain", "SUSTAIN", "SUSTAIN", Envelope, 0, 1, false, &L::sustain, [](float x) { return String(juce::roundToInt(x * 100)); }); lay("release", "RELEASE", "RELEASE (20 DB)", Envelope, .02f, 6, false, &L::release, seconds, 3);
        lay("keyfollow", "KEY", "DECAY FOLLOWS KEYBOARD", Envelope, 0, 1, false, &L::keyFollow, [](float x) { return String(juce::roundToInt(x * 100)); });
        lay("tremolo", "TREM", "TREMOLO", Envelope, 0, 1, false, &L::tremolo, [](float x) { return String(juce::roundToInt(x * 100)); }); lay("vibrato", "VIBR", "VIBRATO DEPTH", Envelope, 0, 60, false, &L::vibrato, [](float x) { return String(juce::roundToInt(x)) + " CENTS"; }, 1.5f);
        lay("vibrate", "V RATE", "VIBRATO RATE", Envelope, 1, 10, false, &L::vibRate, [](float x) { return String(x, 1) + " HZ"; }); lay("vibdelay", "V DELAY", "VIBRATO DELAY", Envelope, .01f, .5f, false, &L::vibDelay, seconds);
        lay("scoop", "SCOOP", "STARTS OFF PITCH BY", Envelope, -6, 6, false, &L::scoop, [](float x) { return String(-x, 1) + " SEMITONES"; });
        fil("cut", "FREQ", "FILTER FREQUENCY", -127, 127, &F::cutoff); fil("q", "Q", "FILTER Q", 0, 255, &F::q); fil("fullq", "Q RANGE", "Q RANGE", 0, 1, &F::fullQ, list({ "HALF", "FULL" })); fil("poles", "SLOPE", "FILTER SLOPE", 0, 1, &F::fourPole, list({ "12 DB", "24 DB" }));
        fil("etype", "ENV", "FILTER ENVELOPE", 0, 3, &F::type, list({ "T1", "T1 THEN T2", "T1, T2 ON RELEASE", "T1 AND T2 IN A LOOP" })); fil("t1", "T1", "TIME 1", 0, 255, &F::t1); fil("t2", "T2", "TIME 2", 0, 255, &F::t2);
        fil("from1", "T1 FROM", "T1 STARTS AT", 0, 127, &F::from1); fil("depth1", "T1 BY", "T1 MOVES BY", -127, 127, &F::depth1); fil("from2", "T2 FROM", "T2 STARTS AT", 0, 127, &F::from2); fil("depth2", "T2 BY", "T2 MOVES BY", -127, 127, &F::depth2);
        fil("fvel", "TOUCH", "TOUCH TO FILTER ENVELOPE", 0, 3, &F::velocity, list({ "OFF", "LOW", "MEDIUM", "HIGH" })); fil("track", "TRACK", "FILTER FOLLOWS KEYBOARD", 0, 1, &F::tracking, onoff);
        fil("dist", "DIST", "DISTORTION", 0, 1, &F::distortion, onoff); fil("noise", "NOISE", "NOISE", 0, 1, &F::noise, onoff); fil("ntype", "N TYPE", "NOISE ENVELOPE", 0, 3, &F::noiseType, list({ "BURST", "STEADY", "CHIFF AND BREATH", "LIKE THE VOICE" }));
        auto sw = [&](const char* id, const char* label, const char* name, bool F::* m) { v.push_back({ id, label, name, Output, 0, 1, true, [m](const Patch& p, int) { return (float) (p.filter.*m); }, [m](Patch& p, int, float x) { p.filter.*m = x > .5f; }, list({ "OFF", "ON" }) }); };
        ens("emode", "MODE", "ENSEMBLE", 4, &E::mode, list({ "ROTOR SLOW", "ROTOR FAST", "FLANGER", "STRINGS", "CHORUS" })); ens("eleft", "ENS L", "ENSEMBLE TO LEFT", 1, &E::left, onoff); ens("eright", "ENS R", "ENSEMBLE TO RIGHT", 1, &E::right, onoff);
        ens("eflat", "DRY", "ENSEMBLE DRY SIGNAL", 1, &E::flat, onoff); ens("edeep", "FEEDB", "ENSEMBLE FEEDBACK", 1, &E::deep, onoff);
        sw("fleft", "FILT L", "FILTER TO LEFT", &F::left); sw("fright", "FILT R", "FILTER TO RIGHT", &F::right); sw("fens", "FILT E", "FILTER TO ENSEMBLE", &F::ensemble); sw("retrig", "RETRIG", "FILTER ENVELOPE STARTS ON EACH NOTE", &F::retrigger);
        v.push_back({ "pvol", "VOLUME", "SOUND VOLUME", Output, 0, 4, false, [](const Patch& p, int) { return p.volume; }, [](Patch& p, int, float x) { p.volume = x; }, [](float x) { return String(x, 2); }, 2 });
        return v;
    }();
    return all;
}
namespace { constexpr int kPlayOrder[] = { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 }; const char* const kPlayLabels[16] = { "VOLUME", "FREQ", "Q", "T1", "T2", "ENS", "DRY", "FEEDB", "VIBR", "W VIBR", "W RATE", "W FILT", "AT FILT", "BEND", "CURVE", "TUNE" }; }

Look::Look() {
    setColour(juce::PopupMenu::backgroundColourId, Colour(0xff242528)); setColour(juce::PopupMenu::textColourId, kPrint); setColour(juce::PopupMenu::highlightedBackgroundColourId, Colour(0xffa92c1c)); setColour(juce::PopupMenu::headerTextColourId, kLcd);
    setColour(juce::TooltipWindow::backgroundColourId, kKeyLit); setColour(juce::TooltipWindow::textColourId, kRack); setColour(juce::TooltipWindow::outlineColourId, kRack);
}
juce::Typeface::Ptr Look::getTypefaceForFont(const juce::Font& f) { return f.getTypefaceName() == juce::Font::getDefaultSansSerifFontName() ? body(12).getTypefacePtr() : LookAndFeel_V4::getTypefaceForFont(f); }
juce::Font Look::getPopupMenuFont() { return body(15.f); }

void Display::paint(Graphics& g) {
    const auto r = getLocalBounds().toFloat(); g.setColour(juce::Colours::black); g.fillRoundedRectangle(r, 5);
    const auto s = r.reduced(9, 10); g.setGradientFill(juce::ColourGradient(kLcd.brighter(.22f), s.getX(), s.getY(), kLcd.darker(.12f), s.getX(), s.getBottom(), false)); g.fillRoundedRectangle(s, 2);
    constexpr int cols = 28; const float cw = (s.getWidth() - 16) / cols, dot = cw / 6.4f; const float lh = (s.getHeight() - 10) / 2;
    for (int row = 0; row < 2; ++row) {
        const auto t = (row ? bottom : top).toUpperCase();
        for (int c = 0; c < cols; ++c) {
            const float x = s.getX() + 8 + (float) c * cw, y = s.getY() + 6 + (float) row * lh + (lh - dot * 9.2f) / 2; const int ch = c < t.length() ? (int) t[c] - 32 : 0; const auto* d = kDots[ch >= 0 && ch < 64 ? ch : 0];
            for (int i = 0; i < 5; ++i) for (int j = 0; j < 7; ++j) { const bool on = d[i] >> j & 1; g.setColour(kLcdInk.withAlpha(on ? .92f : .055f)); g.fillRect(x + (float) i * dot * 1.12f, y + (float) j * dot * 1.3f, dot * 1.0f, dot * 1.17f); }
        }
    }
    g.setGradientFill(juce::ColourGradient(juce::Colours::black.withAlpha(.35f), 0, s.getY(), juce::Colours::transparentBlack, 0, s.getY() + 9, false)); g.fillRect(s.withHeight(9));
}
void Push::paintButton(Graphics& g, bool over, bool down) {
    auto r = getLocalBounds().toFloat();
    if (hasLamp) { const auto l = Rectangle<float>(16, 5).withCentre({ r.getCentreX(), r.getY() + 5 }); if (lamp) { g.setColour(kRed.withAlpha(.3f)); g.fillRoundedRectangle(l.expanded(4, 3), 4); } g.setColour(lamp ? kRed : Colour(0xff4a1a14)); g.fillRoundedRectangle(l, 1.5f); r.removeFromTop(12); }
    else if (r.getHeight() == 54) r.removeFromTop(12);
    r = r.reduced(1, 1); g.setColour(juce::Colours::black); g.fillRoundedRectangle(r, 3); auto k = r.reduced(1.5f); if (down) k = k.translated(0, 1); const auto c = chosen ? Colour(0xffe8b64a) : over ? kKeyLit : kKeyGrey;
    g.setGradientFill(juce::ColourGradient(c.brighter(.15f), 0, k.getY(), c.darker(.18f), 0, k.getBottom(), false)); g.fillRoundedRectangle(k.withTrimmedBottom(down ? 1.f : 3.f), 2.5f);
    g.setColour(kRack); g.setFont(body(10.2f, .0f)); g.drawFittedText(caption, k.withTrimmedBottom(3).reduced(3, 1).toNearestInt(), Justification::centred, 2, .8f);
    if (hasKeyboardFocus(true)) { g.setColour(kRed); g.drawRoundedRectangle(r, 3, 1.2f); }
}
namespace { void track(Graphics& g, float cx, float top, float bottom) { g.setColour(juce::Colours::black); g.fillRoundedRectangle(cx - 3.5f, top - 4, 7, bottom - top + 8, 3); g.setColour(kLine.withAlpha(.35f)); g.drawRoundedRectangle(cx - 3.5f, top - 4, 7, bottom - top + 8, 3, .8f); }
void cap(Graphics& g, float cx, float cy, float w, Colour c) { const auto r = Rectangle<float>(w, 17).withCentre({ cx, cy }); g.setColour(juce::Colours::black.withAlpha(.5f)); g.fillRoundedRectangle(r.translated(0, 3), 2.5f); g.setGradientFill(juce::ColourGradient(c.brighter(.25f), 0, r.getY(), c.darker(.3f), 0, r.getBottom(), false)); g.fillRoundedRectangle(r, 2.5f); g.setColour(juce::Colours::black.withAlpha(.75f)); g.fillRect(r.getX() + 1, cy - .9f, w - 2, 1.8f); } }
void Fader::attach(ZwanzigerProcessor& p, const char* id) { setSliderStyle(LinearVertical); setTextBoxStyle(NoTextBox, false, 0, 0); auto* q = p.apvts.getParameter(id); setTitle(q->getName(64)); att = std::make_unique<juce::AudioProcessorValueTreeState::SliderAttachment>(p.apvts, id, *this); setDoubleClickReturnValue(true, q->convertFrom0to1(q->getDefaultValue())); }
void Fader::paint(Graphics& g) { const float cx = (float) getWidth() / 2; track(g, cx, 12, (float) getHeight() - 12); cap(g, cx, getPositionOfValue(getValue()), 24, isMouseOverOrDragging() ? kKeyLit : kKeyGrey); }

namespace { constexpr float kTop = 20, kLow = 128; }
void Bank::paint(Graphics& g) {
    const float w = (float) getWidth() / 16;
    for (int i = 0; i < 16; ++i) {
        const float cx = (float) i * w + w / 2; const bool on = i < used; g.setColour(kLine.withAlpha(on ? .45f : .12f)); for (int k = 0; k <= 10; ++k) g.fillRect(cx - 11, kTop + (kLow - kTop) * (float) k / 10, k % 5 ? 4.f : 6.f, 1.f);
        track(g, cx, kTop, kLow); if (!on) continue;
        if (i == hover) { g.setColour(kLcd.withAlpha(.12f)); g.fillRoundedRectangle(cx - w / 2 + 1, 2, w - 2, (float) getHeight() - 4, 4); }
        cap(g, cx, kLow - (kLow - kTop) * pos[(size_t) i], 24, i == hover ? kKeyLit : kKeyGrey); textAt(g, label[(size_t) i], cx, 156, sweep ? 11.f : 7.6f, kPrint, 0, w);
    }
}
void Bank::mouseDown(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; const int s = slot(e.position.x); if (s >= used) return; held = s; hover = s; if (onGrab) onGrab(s, true); const float y = kLow - (kLow - kTop) * pos[(size_t) s]; grab = std::abs(e.position.y - y) < 12 ? e.position.y - y : 0; mouseDrag(e); }
void Bank::mouseDrag(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return;
    if (held < 0) return; if (sweep) { const int s = slot(e.position.x); if (s != held && s < used) { if (onGrab) { onGrab(held, false); onGrab(s, true); } held = hover = s; grab = 0; } }
    if (onMove && (e.mouseWasDraggedSinceMouseDown() || std::abs(grab) < .01f)) onMove(held, juce::jlimit(0.f, 1.f, (kLow - (e.position.y - grab)) / (kLow - kTop)));
}
void Bank::mouseUp(const juce::MouseEvent&) { if (held >= 0 && onGrab) onGrab(held, false); held = -1; }
void Bank::mouseMove(const juce::MouseEvent& e) { const int s = slot(e.position.x); if (s != hover) { hover = s < used ? s : -1; repaint(); if (onHover) onHover(hover); } }
void Bank::mouseExit(const juce::MouseEvent&) { hover = -1; repaint(); if (onHover) onHover(-1); }
void Bank::mouseDoubleClick(const juce::MouseEvent& e) { if (e.mods.isPopupMenu()) return; const int s = slot(e.position.x); if (s < used && onReset) onReset(s); }
void Bank::mouseWheelMove(const juce::MouseEvent& e, const juce::MouseWheelDetails& d) { const int s = slot(e.position.x); if (s < used && onMove) onMove(s, juce::jlimit(0.f, 1.f, pos[(size_t) s] + d.deltaY * (d.isReversed ? -.25f : .25f))); }

void Artwork::paint(Graphics& g) {
    const auto rack = Rectangle<float>(0, 0, (float) kW, 452); g.setGradientFill(juce::ColourGradient(kRack.brighter(.08f), 0, 0, kRack.darker(.15f), 0, 452, false)); g.fillRect(rack);
    juce::Random rnd(7); for (int i = 0; i < 26000; ++i) { g.setColour((rnd.nextBool() ? juce::Colours::white : juce::Colours::black).withAlpha(.035f)); g.fillRect(rnd.nextFloat() * kW, rnd.nextFloat() * 452, 2.2f, 1.f); }
    g.setColour(juce::Colours::white.withAlpha(.14f)); g.fillRect(0.f, 0.f, (float) kW, 1.5f); g.setColour(juce::Colours::black); g.fillRect(0.f, 450.f, (float) kW, 3.f);
    for (float x : { 40.f, (float) kW - 40.f }) {
        for (float y : { 26.f, 426.f }) { g.setColour(juce::Colours::black); g.fillRoundedRectangle(x - 26, y - 6, 24, 12, 6); g.setGradientFill(juce::ColourGradient(Colour(0xffb9b9b6), x - 20, y - 6, Colour(0xff5d5d5c), x - 8, y + 6, false)); g.fillEllipse(x - 21, y - 7, 14, 14); g.setColour(juce::Colours::black.withAlpha(.7f)); g.drawLine(x - 18, y - 3, x - 10, y + 3, 1.6f); g.drawLine(x - 18, y + 3, x - 10, y - 3, 1.6f); }
        const auto h = Rectangle<float>(18, 340).withCentre({ x + 14 * (x < 500 ? 1.f : .4f), 226 }); g.setColour(juce::Colours::black.withAlpha(.6f)); g.fillRoundedRectangle(h.translated(7, 6), 9); juce::ColourGradient m(Colour(0xff3d3e41), h.getX(), 0, Colour(0xff28292b), h.getRight(), 0, false); m.addColour(.35, Colour(0xffa6a7aa)); g.setGradientFill(m); g.fillRoundedRectangle(h, 9);
    }
    for (auto& b : { kLcdBox, kBankBox, kMatrixBox, kVolBox, kVoiceBox, kSlotBox }) { g.setColour(juce::Colours::black.withAlpha(.22f)); g.fillRoundedRectangle(b, 10); g.setColour(kPrint.withAlpha(.72f)); g.drawRoundedRectangle(b, 10, 1.4f); }
    auto title = [&](Rectangle<float> b, const String& s) { const float w = body(11, .14f).getHeight() + (float) s.length() * 9.4f; g.setColour(kRack); g.fillRect(Rectangle<float>(w, 5).withCentre({ b.getCentreX(), b.getY() })); textAt(g, s, b.getCentreX(), b.getY() - .5f, 11, kPrint, .14f, 400); };
    title(kBankBox, "SOUND SYNTHESIS"); title(kMatrixBox, "FUNCTION CONTROL"); title(kVolBox, "CONTROL"); title(kVoiceBox, "VOICE SELECT"); title(kSlotBox, "VOICE DATA");
    g.setColour(kPrint); g.setFont(body(34, .02f)); g.drawText("ZWANZIGER", 110, 42, 300, 40, Justification::centredLeft); g.setFont(body(10.5f, .12f)); g.drawText("20 VOICE DIGITAL SYNTHESIZER", 112, 80, 330, 14, Justification::centredLeft);
    static const char* n[4] = { "MASTER", "FILTER", "Q", "WHEEL" }; for (int i = 0; i < 4; ++i) textAt(g, n[i], kVolBox.getX() + 32 + (float) i * 50, 412, 8.8f, kPrint, .04f, 60);
    textAt(g, "MK1 / EX20 FORMAT, .SYX", kSlotBox.getCentreX(), 412, 8.8f, kPrint, .06f, 220);
}

// ---------------------------------------------------------------------------------------------------------------------------
Panel::Panel(ZwanzigerProcessor& p) : proc(p), keyboard(p.keys, juce::MidiKeyboardComponent::horizontalKeyboard) {
    addAndMakeVisible(art); art.setBounds(0, 0, kW, kH); addAndMakeVisible(display); display.setBounds(104, 104, 376, 122); display.onClick = [this] { menu(); }; display.setMouseCursor(juce::MouseCursor::PointingHandCursor);
    addAndMakeVisible(bank); bank.setBounds(512, 46, 504, 184); static const char* f[4] = { "volume", "cutoff", "resonance", "wheel_vib" };
    for (int i = 0; i < 4; ++i) { addAndMakeVisible(faders[(size_t) i]); faders[(size_t) i].attach(proc, f[i]); faders[(size_t) i].setBounds((int) kVolBox.getX() + 14 + i * 50, 276, 36, 126); }
    static const char* names[12] = { "LAYER 1", "LAYER 2", "LAYER 3", "LAYER 4", "HARMONICS", "VOICE", "ENVELOPE", "FILTER", "OUTPUT", "PLAY", "LAYER ON", "INIT" };
    static const char* tips[12] = { "Edit layer 1. The lamp shows that it sounds.", "Edit layer 2. The lamp shows that it sounds.", "Edit layer 3. The lamp shows that it sounds.", "Edit layer 4. The lamp shows that it sounds.", "Sliders 1 to 16 are harmonics, or bands every 440 Hz for a formant wave", "Level, wave, routing, touch, tuning and zone of the layer", "Loudness, vibrato and pitch of the layer", "The one filter all voices share, its envelope, distortion and noise", "Ensemble and output routing", "Performance settings, which stay when you change sounds", "Switches the chosen layer on and off", "Starts from an empty sound" };
    for (int i = 0; i < 12; ++i) { auto& b = matrix[(size_t) i]; addAndMakeVisible(b); b.caption = names[i]; b.setTitle(String(names[i]).trim()); b.setTooltip(tips[i]); b.setBounds((int) kMatrixBox.getX() + 14 + i % 4 * 83, 48 + i / 4 * 62, 76, 54); b.hasLamp = i != 11;
        b.onClick = [this, i] { if (i < 4) select(page > Envelope ? (int) Harmonics : page, i); else if (i < 10) select(i - 4, layer); else if (proc.bankIndex >= 0 && i == 10) message("LOADED VOICES ARE PLAY ONLY"); else if (i == 10) { proc.patch.layer[layer].on = !proc.patch.layer[layer].on; proc.patchChanged(); } else { ex20::Patch n; n.layer[0].on = true; for (auto& l : n.layer) for (int k = 1; k < 16; ++k) l.bar[k] = 0; proc.patch = n; proc.patchChanged(); select(Harmonics, 0); } }; }
    for (int i = 0; i < 20; ++i) { auto& b = voices[(size_t) i]; addAndMakeVisible(b); b.setBounds((int) kVoiceBox.getX() + 48 + i % 10 * 74, 278 + i / 10 * 70, 71, 60); b.onClick = [this, i] { if (first + i < proc.choices()) { proc.choose(first + i); hold = 0; } }; }
    auto extra = [this](Push& b, const char* c, Rectangle<int> r, const char* tip, std::function<void()> f) { addAndMakeVisible(b); b.caption = c; b.hasLamp = false; b.setBounds(r); b.setTooltip(tip); b.setTitle(tip); b.onClick = std::move(f); };
    extra(back, "<", { (int) kVoiceBox.getX() + 12, 306, 30, 86 }, "Earlier sounds", [this] { showBank(first - 20); }); extra(next, ">", { (int) kVoiceBox.getRight() - 42, 306, 30, 86 }, "More sounds, including loaded ones", [this] { showBank(first + 20); });
    extra(load, "LOAD VOICES", { (int) kSlotBox.getX() + 22, 288, 180, 48 }, "Load voice data saved from a Wersi MK1 or EX20", [this] { chooser = std::make_unique<juce::FileChooser>("Load voice data", juce::File(), "*.syx"); chooser->launchAsync(juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [this](const juce::FileChooser& c) { const auto f = c.getResult(); if (f == juce::File()) return; const auto e = proc.loadSysex(f); if (e.isEmpty()) { showBank(proc.chosen() / 20 * 20); message(String(proc.bank.size()) + " VOICES LOADED"); } else message(e); }); });
    extra(save, "SAVE THIS SOUND", { (int) kSlotBox.getX() + 22, 346, 180, 48 }, "Save as voice data for a Wersi MK1 or EX20", [this] { chooser = std::make_unique<juce::FileChooser>("Save voice data", juce::File::getSpecialLocation(juce::File::userDocumentsDirectory).getChildFile(proc.choiceName(proc.chosen()) + ".syx"), "*.syx"); chooser->launchAsync(juce::FileBrowserComponent::saveMode | juce::FileBrowserComponent::warnAboutOverwriting, [this](const juce::FileChooser& c) { const auto f = c.getResult(); if (f != juce::File()) message(proc.saveSysex(f.withFileExtension("syx")) ? "SAVED" : "NOT SAVED"); }); });
    addAndMakeVisible(keyboard); keyboard.setAvailableRange(24, 108); keyboard.setKeyWidth((float) kW / 50.f); keyboard.setBounds(0, 456, kW, 110); keyboard.setScrollButtonsVisible(false); keyboard.setColour(juce::MidiKeyboardComponent::keyDownOverlayColourId, Colour(0xb0e8b64a)); keyboard.setColour(juce::MidiKeyboardComponent::mouseOverKeyOverlayColourId, Colour(0x40e8b64a)); keyboard.setColour(juce::MidiKeyboardComponent::whiteNoteColourId, Colour(0xfff1efe8));
    bank.onMove = [this](int s, float v) { moved(s, v); }; bank.onReset = [this](int s) { reset(s); }; bank.onHover = [this](int s) { focus = s; if (s >= 0) hold = 1; };
    bank.onGrab = [this](int s, bool b) { focus = s; if (page == Play) { auto* q = proc.apvts.getParameter(ZwanzigerProcessor::kIds[kPlayOrder[s]]); if (b) q->beginChangeGesture(); else q->endChangeGesture(); } };
    links.add(bank, [this] { std::vector<learn::Spot> v; const int w = bank.getWidth() / 16; for (int i = 0; i < bank.used; ++i) v.push_back({ { i * bank.getWidth() / 16, 0, w, bank.getHeight() }, { slotId(i) } }); return v; });
    links.resetFor = [this](const String& id) -> std::function<void()> { if (page == Play) return {}; for (int i = 0; i < bank.used; ++i) if (slotId(i) == id) return [this, i] { reset(i); }; return {}; };
    for (size_t i = 0; i < 4; ++i) links.add(faders[i], { f[i] }); links.add(display, { "@sound", "@back", "@next" });
    for (int i = 0; i < 12; ++i) if (i == 10) links.add(matrix[10], [this] { return std::vector<learn::Spot> { { matrix[10].getLocalBounds(), { "L" + String(layer + 1) + "_on" } } }; }); else links.add(matrix[(size_t) i], { "!key" + String(i) });
    for (int i = 0; i < 20; ++i) links.add(voices[(size_t) i], [this, i] { std::vector<learn::Spot> v; if (first + i < juce::jmin(200, proc.choices())) v.push_back({ voices[(size_t) i].getLocalBounds(), { "@sound" + String(first + i) } }); return v; });
    links.add(back, { "!earlier" }); links.add(next, { "!later" }); links.add(load, { "!load" }); links.add(save, { "!save" });
    showBank(proc.chosen() / 20 * 20); select(Harmonics, 0); startTimerHz(30);
}
String Panel::slotId(int s) const { if (page == Play) return ZwanzigerProcessor::kIds[kPlayOrder[s]]; const auto& t = *shown[(size_t) s]; return (t.perLayer() ? "L" + String(layer + 1) + "_" : String("S_")) + t.id; }
void Panel::showBank(int f) { first = juce::jlimit(0, (proc.choices() - 1) / 20 * 20, f); for (int i = 0; i < 20; ++i) { auto& b = voices[(size_t) i]; const auto n = proc.choiceName(first + i); b.caption = n; b.setTitle(n); b.setEnabled(n.isNotEmpty()); b.setAlpha(n.isEmpty() ? .35f : 1.f); b.repaint(); } }
void Panel::select(int p, int l) { page = p; layer = l; shown.clear(); for (auto& s : settings()) if (s.page == p) shown.push_back(&s); bank.used = p == Play ? 16 : (int) shown.size(); bank.sweep = p == Harmonics; for (int i = 0; i < bank.used; ++i) bank.label[(size_t) i] = p == Play ? String(kPlayLabels[i]) : shown[(size_t) i]->label; focus = -1; refresh(); static const char* n[kPages] = { "HARMONICS", "VOICE", "ENVELOPE AND PITCH", "FILTER", "OUTPUT AND ENSEMBLE", "PLAY SETTINGS" }; message(p <= Envelope ? String(n[p]) + ", LAYER " + String(l + 1) : String(n[p]), 40); }
void Panel::refresh() {
    for (int i = 0; i < bank.used; ++i) { float v; if (page == Play) v = proc.apvts.getParameter(ZwanzigerProcessor::kIds[kPlayOrder[i]])->getValue(); else { auto& s = *shown[(size_t) i]; v = std::pow(juce::jlimit(0.f, 1.f, (s.get(proc.patch, layer) - s.low) / (s.high - s.low)), 1 / s.curve); } if (std::abs(v - bank.pos[(size_t) i]) > 1e-4f) { bank.pos[(size_t) i] = v; bank.repaint(); } }
    const bool own = proc.bankIndex < 0; for (int i = 0; i < 4; ++i) matrix[(size_t) i].set(own && proc.patch.layer[i].on, page <= Envelope && layer == i); for (int i = 0; i < kPages; ++i) matrix[(size_t) (4 + i)].set(page == i, page == i); matrix[10].set(own && proc.patch.layer[layer].on);
    for (int i = 0; i < 20; ++i) voices[(size_t) i].set(first + i == proc.chosen(), false); if (page != Play && bank.isEnabled() != own) { bank.setEnabled(own); } bank.setEnabled(own || page == Play); bank.setAlpha(own || page == Play ? 1.f : .4f);
}
String Panel::describe(int s) {
    if (s < 0 || s >= bank.used) return {}; if (page == Play) { auto* q = proc.apvts.getParameter(ZwanzigerProcessor::kIds[kPlayOrder[s]]); return q->getName(40) + ": " + q->getCurrentValueAsText() + (q->getLabel().isNotEmpty() ? " " + q->getLabel() : String()); }
    if (proc.bankIndex >= 0) return "LOADED VOICES ARE PLAY ONLY"; auto& t = *shown[(size_t) s]; return t.name + ": " + t.text(t.get(proc.patch, layer));
}
void Panel::moved(int s, float v) {
    focus = s; hold = 45; note = {}; if (page == Play) { proc.apvts.getParameter(ZwanzigerProcessor::kIds[kPlayOrder[s]])->setValueNotifyingHost(v); refresh(); return; }
    if (proc.bankIndex >= 0) return; auto& t = *shown[(size_t) s]; float x = t.low + (t.high - t.low) * std::pow(v, t.curve); if (t.whole) x = std::round(x); if (juce::approximatelyEqual(x, t.get(proc.patch, layer))) return; t.set(proc.patch, layer, x); proc.patchChanged(); refresh();
}
void Panel::reset(int s) {
    if (page == Play) { auto* q = proc.apvts.getParameter(ZwanzigerProcessor::kIds[kPlayOrder[s]]); q->setValueNotifyingHost(q->getDefaultValue()); refresh(); return; }
    if (proc.bankIndex >= 0) return; auto& t = *shown[(size_t) s]; const auto& from = ex20::presets()[(size_t) proc.program]; t.set(proc.patch, layer, t.get(from, layer)); proc.patchChanged(); refresh();
}
void Panel::message(const String& m, int ticks) { note = m; hold = ticks; }
void Panel::menu() {
    juce::PopupMenu m; m.addSectionHeader("Sounds"); for (int i = 0; i < proc.choices(); ++i) { if (i == proc.getNumPrograms()) m.addSectionHeader("Loaded voices"); m.addItem(i + 1, proc.choiceName(i), true, i == proc.chosen()); }
    m.showMenuAsync(juce::PopupMenu::Options().withTargetComponent(display).withMaximumNumColumns(2), [this](int r) { if (r > 0) { proc.choose(r - 1); showBank((r - 1) / 20 * 20); } });
}
void Panel::timerCallback() {
    if (version != proc.soundVersion) { version = proc.soundVersion; showBank(first); } refresh();
    const auto top = String(proc.chosen() + 1).paddedLeft('0', 2) + "  " + (proc.bankIndex >= 0 ? proc.choiceName(proc.chosen()) : String(proc.patch.name)); String low;
    if (hold > 0) { if (bank.hover < 0 || note.isNotEmpty()) --hold; low = note.isNotEmpty() ? note : describe(focus); if (hold == 0) note = {}; } else if (bank.hover >= 0) low = describe(bank.hover);
    if (low.isEmpty()) low = "VOICES " + String(proc.voicesOn.load()).paddedLeft('0', 2) + "/20"; display.show(top, low);
}
}

ZwanzigerEditor::ZwanzigerEditor(ZwanzigerProcessor& p) : AudioProcessorEditor(p), panel(p), proc(p) {
    setLookAndFeel(&look); addAndMakeVisible(panel); panel.setBounds(0, 0, ui::kW, ui::kH); const float s = proc.editorScale * .86f; setResizable(true, true); getConstrainer()->setFixedAspectRatio((double) ui::kW / ui::kH); setResizeLimits(ui::kW / 2, ui::kH / 2, ui::kW * 2, ui::kH * 2); setSize(juce::roundToInt(ui::kW * s), juce::roundToInt(ui::kH * s));
}
void ZwanzigerEditor::resized() { const float s = (float) getWidth() / ui::kW; proc.editorScale = s / .86f; panel.setTransform(juce::AffineTransform::scale(s)); }
