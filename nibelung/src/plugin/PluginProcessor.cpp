#include "PluginProcessor.h"
#include "PluginEditor.h"

juce::String sized(double v, char unit) {                          // 2200, 'R' gives "2.2 k"
    struct U { double at; const char* r; const char* f; const char* l; }; static const U u[] = { { 1e6, " M", "", "" }, { 1e3, " k", "", "" }, { 1, " ohm", " F", " H" }, { 1e-3, "", " mF", " mH" }, { 1e-6, "", " \xc2\xb5" "F", " \xc2\xb5" "H" }, { 1e-9, "", " nF", "" }, { 1e-12, "", " pF", "" } };
    for (auto& k : u) { const char* n = unit == 'R' ? k.r : unit == 'F' ? k.f : k.l; if (*n && (v >= k.at * .9995 || (unit == 'R' && k.at == 1) || (unit == 'F' && k.at == 1e-12) || (unit == 'L' && k.at == 1e-6))) { const double q = v / k.at; const int places = q >= 99.5 || std::abs(q - std::round(q)) < (q >= 9.95 ? .05 : .005) ? 0 : q >= 9.95 || std::abs(q * 10 - std::round(q * 10)) < .05 ? 1 : 2; return (places ? juce::String(q, places) : juce::String(juce::roundToInt(q))) + juce::String(juce::CharPointer_UTF8(n)); } }
    return juce::String(v);
}
static juce::String shown(nib::Kind k, float v) {
    using S = juce::String;
    switch (k) {
        case nib::Kind::Hertz: return v < 10 ? S(v, 2) + " Hz" : v < 1000 ? S(v, 1) + " Hz" : S(v / 1000, 2) + " kHz";
        case nib::Kind::Db: return (v > 0 ? "+" : "") + S(v, 1) + " dB";
        case nib::Kind::Percent: return S(juce::roundToInt(v * 100)) + " %";
        case nib::Kind::Millis: return S(v, v < 10 ? 1 : 0) + " ms";
        case nib::Kind::Log: return "x " + S(v, 3);
        case nib::Kind::Ohms: return sized(nib::clipOhms(v), 'R');
        case nib::Kind::Part: return "x " + S(std::pow(50.0, 2 * v - 1), 2);
        case nib::Kind::Linear: case nib::Kind::Switch: case nib::Kind::Choice: break;
    }
    return S(v, 2);
}
static juce::String partShown(int part, float v) { return sized(nib::partValue(part / nib::kParts, part % nib::kParts, v, 0), nib::kPart[part / nib::kParts][part % nib::kParts].unit); }
static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    juce::AudioProcessorValueTreeState::ParameterLayout l; nib::Settings d; nib::dial(d, nib::presets()[nib::kDefaultPreset].text);
    for (int i = 0; i < nib::kParams; ++i) {
        const auto& p = nib::kParam[i]; const juce::ParameterID id(p.id, 1); const float def = d[i]; const bool part = i >= nib::Part0 && i < nib::Clip0; const int which = i < nib::Fit0 ? i - nib::Part0 : i - nib::Fit0; const juce::String name = part ? juce::String(nib::kRingName[which / nib::kParts]) + " " + nib::kPart[which / nib::kParts][which % nib::kParts].name + (i >= nib::Fit0 ? ": fitted" : "") : juce::String(p.name);
        if (p.kind == nib::Kind::Switch) { l.add(std::make_unique<juce::AudioParameterBool>(id, name, def > .5f)); continue; }
        if (p.kind == nib::Kind::Choice) { l.add(std::make_unique<juce::AudioParameterChoice>(id, name, juce::StringArray::fromTokens(p.choices, "|", ""), juce::roundToInt(def))); continue; }
        juce::NormalisableRange<float> r(p.lo, p.hi);
        if (p.kind == nib::Kind::Hertz || p.kind == nib::Kind::Log) r = { p.lo, p.hi, [](float a, float b, float x) { return a * std::pow(b / a, x); }, [](float a, float b, float v) { return std::log(v / a) / std::log(b / a); } };
        if (p.kind == nib::Kind::Millis) r.setSkewForCentre(p.lo + (p.hi - p.lo) * .2f);
        l.add(std::make_unique<juce::AudioParameterFloat>(id, name, r, def, juce::AudioParameterFloatAttributes()
            .withStringFromValueFunction([k = p.kind, i](float v, int) { return k == nib::Kind::Part ? partShown(i - nib::Part0, v) : shown(k, v); })
            .withValueFromStringFunction([k = p.kind](const juce::String& s) { float v = s.retainCharacters("-.0123456789").getFloatValue(); if (k == nib::Kind::Percent || k == nib::Kind::Ohms || k == nib::Kind::Part) v *= .01f; if (k == nib::Kind::Hertz && s.containsIgnoreCase("k")) v *= 1000; return v; })));
    }
    return l;
}

NibelungProcessor::NibelungProcessor()
    : AudioProcessor(BusesProperties().withInput("Input", juce::AudioChannelSet::stereo(), true).withInput("Sidechain", juce::AudioChannelSet::stereo(), false).withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      apvts(*this, nullptr, "PARAMS", layout()) {
    for (int i = 0; i < nib::kParams; ++i) raw[(size_t) i] = apvts.getRawParameterValue(nib::kParam[i].id);
    for (auto& c : cables) c = 0; for (auto& w : wires) w = 0; write(nib::Settings().words);
    learned.sounds("preset", [this] { return getNumPrograms(); }, [this] { return getCurrentProgram(); }, [this](int i) { setCurrentProgram(i); });
    learned.action("!pull", "Pull Cables", learn::Press, {}); learned.action("!surprise", "Surprise Me", learn::Press, {}); learned.action("!stock", "Back to Stock", learn::Press, {}); learned.action("!open", "Open the Case", learn::Press, {});
    learned.action("@touch", "Finger on the Circuit", learn::Hold, [this](float v) { engine.touch = v > .5f ? lastTouched.load() : -1; }, true);
    const auto now = learn::Map::folder().getChildFile("Burgundjans").getChildFile("MIDI links.txt"), before = learn::Map::folder().getChildFile("Nibelung").getChildFile("MIDI links.txt");
    if (!now.existsAsFile() && before.existsAsFile()) { now.getParentDirectory().createDirectory(); before.copyFileTo(now); }      // links made when it was called Nibelung
    learned.standing("Burgundjans");
}
bool NibelungProcessor::isBusesLayoutSupported(const BusesLayout& l) const {
    auto ok = [](const juce::AudioChannelSet& s) { return s == juce::AudioChannelSet::mono() || s == juce::AudioChannelSet::stereo(); };
    return ok(l.getMainInputChannelSet()) && ok(l.getMainOutputChannelSet()) && (l.inputBuses.size() < 2 || l.getChannelSet(true, 1).isDisabled() || ok(l.getChannelSet(true, 1)));
}
nib::Settings NibelungProcessor::read() const { nib::Settings s; for (int i = 0; i < nib::kParams; ++i) s[i] = raw[(size_t) i]->load(); s.patch = patch(); s.clips = clips(); s.words = words(); return s; }
nib::Words NibelungProcessor::words() const { nib::Words w; for (size_t i = 0; i < w.size(); ++i) w[i] = (signed char) letters[i].load(); return w; }
void NibelungProcessor::write(const nib::Words& w) { for (size_t i = 0; i < w.size(); ++i) letters[i] = w[i]; ++wordsVersion; updateHostDisplay(ChangeDetails().withNonParameterStateChanged(true)); }
nib::Clips NibelungProcessor::clips() const { nib::Clips c; for (size_t i = 0; i < c.size(); ++i) if (const int w = wires[i].load()) c[i] = { w / 64 - 1, w % 64 - 1 }; return c; }
void NibelungProcessor::clip(const nib::Clips& c) { for (size_t i = 0; i < c.size(); ++i) { const bool ok = c[i].a >= 0 && c[i].b >= 0 && c[i].a < nib::kAllPoints && c[i].b < nib::kAllPoints && c[i].a != c[i].b; wires[i] = ok ? (c[i].a + 1) * 64 + c[i].b + 1 : 0; } ++clipVersion; updateHostDisplay(ChangeDetails().withNonParameterStateChanged(true)); }
NibelungProcessor::Patch NibelungProcessor::patch() const { Patch p; for (size_t i = 0; i < p.size(); ++i) p[i] = cables[i].load(); return p; }
void NibelungProcessor::rewire(const Patch& p) { for (size_t i = 0; i < p.size(); ++i) cables[i] = juce::jlimit(0, nib::kSources - 1, p[i]); ++patchVersion; updateHostDisplay(ChangeDetails().withNonParameterStateChanged(true)); }

void NibelungProcessor::prepareToPlay(double rate, int) { learned.prepare(); engine.s = read(); engine.prepare(rate); setLatencySamples(engine.latency()); holding = 0; }
void NibelungProcessor::keys(const juce::MidiBuffer& midi) {       // the last key held sets the pitch; it stays after the key is let go
    if (midi.isEmpty()) return;
    for (const auto e : midi) {
        const auto m = e.getMessage();
        if (m.isNoteOn()) { if (holding == (int) held.size()) { std::move(held.begin() + 1, held.end(), held.begin()); --holding; } held[(size_t) holding++] = m.getNoteNumber(); }
        else if (m.isNoteOff()) { for (int i = 0; i < holding; ++i) if (held[(size_t) i] == m.getNoteNumber()) { std::move(held.begin() + i + 1, held.begin() + holding, held.begin() + i); --holding; break; } }
        else if (m.isPitchWheel()) bend = (m.getPitchWheelValue() - 8192) / 8192.0 * 2;
        else if (m.isAllNotesOff() || m.isAllSoundOff()) holding = 0;
    }
    if (holding > 0) lastNote = held[(size_t) (holding - 1)];
    engine.noteHz = 440 * std::exp2((lastNote + bend - 69) / 12.0);
}
void NibelungProcessor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& midi) {
    juce::ScopedNoDenormals noDenormals; learned.process(midi); keys(midi); engine.s = read();
    const int n = b.getNumSamples(), ins = getMainBusNumInputChannels(), outs = getMainBusNumOutputChannels(); if (ins < 1 || outs < 1) return;
    const auto* side = getBus(true, 1); const int sides = side && side->isEnabled() ? side->getNumberOfChannels() : 0; const int first = sides ? getChannelIndexInProcessBlockBuffer(true, 1, 0) : 0;
    float block[2][64];
    for (int pos = 0; pos < n;) {
        const int len = juce::jmin(64, n - pos);
        engine.process(b.getReadPointer(0, pos), b.getReadPointer(ins > 1 ? 1 : 0, pos), sides ? b.getReadPointer(first, pos) : nullptr, sides ? b.getReadPointer(first + (sides > 1 ? 1 : 0), pos) : nullptr, block[0], block[1], len);
        if (outs == 1) { juce::FloatVectorOperations::add(block[0], block[1], len); juce::FloatVectorOperations::multiply(block[0], .5f, len); }
        for (int c = 0; c < juce::jmin(2, outs); ++c) b.copyFrom(c, pos, block[c], len);
        pos += len;
    }
}
void NibelungProcessor::setParam(int id, float v) { auto* p = apvts.getParameter(nib::kParam[id].id); const float x = p->convertTo0to1(v); if (std::abs(x - p->getValue()) > 1e-6f) p->setValueNotifyingHost(x); }
void NibelungProcessor::setCurrentProgram(int i) {                 // leaves bypass alone
    if (!juce::isPositiveAndBelow(i, getNumPrograms())) return;
    program = i; nib::Settings s; nib::dial(s, nib::presets()[(size_t) i].text); for (int p = 0; p < nib::kParams; ++p) if (p != nib::Bypass) setParam(p, s[p]); rewire(s.patch); clip(s.clips); write(s.words);
}
void NibelungProcessor::getStateInformation(juce::MemoryBlock& dest) {
    auto state = apvts.copyState(); state.setProperty("program", program.load(), nullptr); juce::StringArray c; const auto p = patch(); for (int d = 0; d < nib::kDests; ++d) if (p[(size_t) d]) c.add(juce::String(nib::kDestId[d]) + "<" + nib::kSourceId[p[(size_t) d]]);
    state.setProperty("cables", c.joinIntoString(" "), nullptr); juce::StringArray w; const auto q = clips(); for (int i = 0; i < nib::kClips; ++i) if (q[(size_t) i].a >= 0) w.add(juce::String(i) + ":" + nib::pointId(q[(size_t) i].a) + "~" + nib::pointId(q[(size_t) i].b)); state.setProperty("clips", w.joinIntoString(" "), nullptr); state.setProperty("runes", juce::String::fromUTF8(nib::spell(words()).c_str()), nullptr); learned.save(state); if (auto xml = state.createXml()) copyXmlToBinary(*xml, dest);
}
void NibelungProcessor::setStateInformation(const void* data, int size) {
    auto xml = getXmlFromBinary(data, size); if (!xml || !xml->hasTagName(apvts.state.getType())) return;
    auto state = juce::ValueTree::fromXml(*xml); program = juce::jlimit(0, getNumPrograms() - 1, (int) state.getProperty("program", 0)); learned.load(state);
    Patch p {}; for (auto& w : juce::StringArray::fromTokens(state.getProperty("cables").toString(), " ", "")) { const int d = nib::findDest(w.upToFirstOccurrenceOf("<", false, false).toStdString()), q = nib::findSource(w.fromFirstOccurrenceOf("<", false, false).toStdString()); if (d >= 0 && q > 0) p[(size_t) d] = q; }
    nib::Clips k; for (auto& w : juce::StringArray::fromTokens(state.getProperty("clips").toString(), " ", "")) { const int i = w.getIntValue(); const auto r = w.fromFirstOccurrenceOf(":", false, false); if (juce::isPositiveAndBelow(i, nib::kClips) && r.isNotEmpty()) k[(size_t) i] = { nib::findPoint(r.upToFirstOccurrenceOf("~", false, false).toStdString()), nib::findPoint(r.fromFirstOccurrenceOf("~", false, false).toStdString()) }; }
    apvts.replaceState(state); rewire(p); clip(k); write(state.hasProperty("runes") ? nib::carve(state.getProperty("runes").toString().toStdString()) : nib::Settings().words);
    for (int i = 0; i < nib::kParams; ++i) setParam(i, get(i));     // hosts may have left a switch between positions
}
juce::AudioProcessorEditor* NibelungProcessor::createEditor() { return new NibelungEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new NibelungProcessor(); }
