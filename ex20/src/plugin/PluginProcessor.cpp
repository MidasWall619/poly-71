#include "PluginProcessor.h"
#include "PluginEditor.h"
using namespace ex20;

enum P { Volume, Cutoff, Reso, T1, T2, WetMode, Flat, Deep, VibOn, WheelVib, VibRate, WheelF, TouchF, Bend, Curve, Tune, Centre };
const char* const ZwanzigerProcessor::kIds[kParams] = { "volume", "cutoff", "resonance", "t1", "t2", "ens_mode", "ens_flat", "ens_deep", "vib_on", "wheel_vib", "vib_rate", "wheel_filter", "touch_filter", "bend", "curve", "tune", "centre" };

static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    using namespace juce; AudioProcessorValueTreeState::ParameterLayout l;
    auto num = [&](int p, const char* n, float a, float b, float d, int places, const char* unit = "") { l.add(std::make_unique<AudioParameterFloat>(ParameterID(ZwanzigerProcessor::kIds[p], 1), n, NormalisableRange<float>(a, b), d, AudioParameterFloatAttributes().withLabel(unit).withStringFromValueFunction([places](float v, int) { return String(v, places); }))); };
    auto whole = [&](int p, const char* n, int a, int b, int d) { l.add(std::make_unique<AudioParameterInt>(ParameterID(ZwanzigerProcessor::kIds[p], 1), n, a, b, d)); };
    auto pick = [&](int p, const char* n, StringArray c, int d) { l.add(std::make_unique<AudioParameterChoice>(ParameterID(ZwanzigerProcessor::kIds[p], 1), n, c, d)); };
    num(Volume, "Master Volume", 0, 10, 7.5f, 1);
    whole(Cutoff, "Filter Frequency", -255, 255, 0); whole(Reso, "Filter Q", -255, 255, 0); whole(T1, "Filter Time 1", -255, 255, 0); whole(T2, "Filter Time 2", -255, 255, 0);
    pick(WetMode, "Ensemble Mode", { "As stored", "Rotor slow", "Rotor fast", "Flanger", "Strings", "Chorus" }, 0);
    pick(Flat, "Ensemble Dry Signal", { "As stored", "Off", "On" }, 0); pick(Deep, "Ensemble Feedback", { "As stored", "Off", "On" }, 0);
    pick(VibOn, "Stored Vibrato", { "Off", "On" }, 1); num(WheelVib, "Wheel Vibrato Depth", 0, 2, .5f, 2, "st"); num(VibRate, "Wheel Vibrato Rate", .5f, 10, 5.6f, 1, "Hz");
    pick(WheelF, "Wheel To Filter", { "Off", "On" }, 0); pick(TouchF, "Aftertouch To Filter", { "Off", "On" }, 1); whole(Bend, "Pitch Bend Range", 1, 12, 2);
    pick(Curve, "Velocity Curve", { "Light", "Medium", "Strong" }, 0); num(Tune, "Tuning", -100, 100, 0, 0, "ct"); pick(Centre, "Ensemble Balance", { "As drawn", "Centred" }, 0);
    return l;
}

ZwanzigerProcessor::ZwanzigerProcessor() : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)), apvts(*this, nullptr, "ZWANZIGER", layout()) {
    for (int i = 0; i < kParams; ++i) raw[(size_t) i] = apvts.getRawParameterValue(kIds[i]);
    patch = presets().front(); patchChanged();
    // The sliders of a sound are not parameters: each one is known by its layer and setting.
    using namespace learn; for (int l = 0; l < 4; ++l) for (auto& s : ui::settings()) if (s.perLayer() || l == 0) {
        const bool two = s.whole && s.high - s.low == 1; const auto* q = &s; const auto name = s.name.toLowerCase();
        learned.action(s.perLayer() ? "L" + juce::String(l + 1) + "_" + s.id : "S_" + s.id, s.perLayer() ? "Layer " + juce::String(l + 1) + " " + name : name.substring(0, 1).toUpperCase() + name.substring(1), two ? Switch : Turn, [this, q, l](float x) {
            if (bankIndex >= 0) return; const float v = q->low < 0 && q->high > 0 ? (centred(x) < 0 ? -centred(x) * q->low : centred(x) * q->high) : q->low + (q->high - q->low) * std::pow(x, q->curve), to = q->whole ? std::round(v) : v;
            const juce::ScopedLock k(patchLock); if (juce::approximatelyEqual(to, q->get(patch, l))) return; q->set(patch, l, to); patchChanged(); }, false, [this, q, l] { return q->get(patch, l) > .5f; });
    }
    learned.sounds("sound", [this] { return choices(); }, [this] { return chosen(); }, [this](int i) { choose(i); });
    for (int i = 0; i < 200; ++i) learned.action("@sound" + juce::String(i), "Sound " + juce::String(i + 1), Press, [this, i](float) { if (i < choices()) choose(i); });
    static const char* const keys_[14] = { "Layer 1 key", "Layer 2 key", "Layer 3 key", "Layer 4 key", "Harmonics page", "Voice page", "Envelope page", "Filter page", "Output page", "Play page", nullptr, "Init", nullptr, nullptr };
    for (int i = 0; i < 12; ++i) if (keys_[i]) learned.action("!key" + juce::String(i), keys_[i], Press, {});
    learned.action("!earlier", "Earlier sounds", Press, {}); learned.action("!later", "More sounds", Press, {}); learned.action("!load", "Load voices", Press, {}); learned.action("!save", "Save this sound", Press, {}); learned.standing("Zwanziger");
}
void ZwanzigerProcessor::prepareToPlay(double rate, int) {
    learned.prepare(); readControls(); engine.prepare(rate); keys.reset(); setLatencySamples(rate < 70000 ? 16 : 8);
}
void ZwanzigerProcessor::readControls() {
    auto v = [&](P p) { return raw[(size_t) p]->load(); }; auto on = [&](P p) { return v(p) > .5f; }; auto& c = engine.perf;
    c.volume = v(Volume) / 10; c.cutoff = (int) v(Cutoff); c.resonance = (int) v(Reso); c.t1 = (int) v(T1); c.t2 = (int) v(T2); c.ensembleMode = (int) v(WetMode) - 1; c.flat = (int) v(Flat) - 1; c.deep = (int) v(Deep) - 1;
    c.vibrato = on(VibOn); c.wheelVibrato = v(WheelVib); c.vibratoRate = v(VibRate); c.wheelToFilter = on(WheelF); c.touchToFilter = on(TouchF); c.bendRange = v(Bend); c.velocityCurve = (int) v(Curve); c.tuning = v(Tune); c.centred = on(Centre);
}
void ZwanzigerProcessor::midi(const juce::MidiMessage& m) {
    if (m.isNoteOn()) engine.noteOn(m.getNoteNumber(), m.getVelocity());
    else if (m.isNoteOff()) engine.noteOff(m.getNoteNumber());
    else if (m.isPitchWheel()) engine.setBend((float) (m.getPitchWheelValue() - 8192) / (m.getPitchWheelValue() > 8192 ? 8191.f : 8192.f));
    else if (m.isControllerOfType(1)) engine.setWheel((float) m.getControllerValue() / 127.f);
    else if (m.isControllerOfType(64)) engine.setSustain(m.getControllerValue() >= 64);
    else if (m.isChannelPressure()) engine.setTouch((float) m.getChannelPressureValue() / 127.f);
    else if (m.isAllSoundOff()) engine.allOff(true); else if (m.isAllNotesOff()) engine.allOff(false);
}
void ZwanzigerProcessor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& in) {
    juce::ScopedNoDenormals nd; const int total = b.getNumSamples(); learned.process(in); readControls();
    { const juce::SpinLock::ScopedTryLockType l(handover); if (l.isLocked() && fresh) { auto old = engine.swapSound(waiting); waiting.swap(old); fresh = false; } }
    keys.processNextMidiBuffer(in, 0, total, true); int at = 0; auto run = [&](int to) { if (to > at) engine.process(b.getWritePointer(0) + at, b.getWritePointer(1) + at, to - at); at = juce::jmax(at, to); };
    for (const auto e : in) { run(juce::jlimit(at, total, e.samplePosition)); midi(e.getMessage()); }
    run(total); in.clear(); voicesOn = engine.activeVoices();
}
void ZwanzigerProcessor::send(Sound s) {
    auto p = std::make_shared<const Sound>(std::move(s)); { const juce::SpinLock::ScopedLockType l(handover); waiting.swap(p); fresh = true; } ++soundVersion; // the old one is freed here, not in the audio thread
}
void ZwanzigerProcessor::patchChanged() { bankIndex = -1; send(compile(patch)); }
void ZwanzigerProcessor::setCurrentProgram(int i) { if (juce::isPositiveAndBelow(i, getNumPrograms())) { const juce::ScopedLock l(patchLock); program = i; patch = presets()[(size_t) i]; patchChanged(); } }
void ZwanzigerProcessor::choose(int i) {
    if (i < getNumPrograms()) { setCurrentProgram(i); updateHostDisplay(ChangeDetails().withProgramChanged(true)); return; }
    i -= getNumPrograms(); if (juce::isPositiveAndBelow(i, (int) bank.size())) { bankIndex = i; send(bank[(size_t) i]); }
}
juce::String ZwanzigerProcessor::choiceName(int i) { return i < getNumPrograms() ? getProgramName(i) : juce::isPositiveAndBelow(i - getNumPrograms(), (int) bank.size()) ? juce::String(bank[(size_t) (i - getNumPrograms())].name) : juce::String(); }
juce::String ZwanzigerProcessor::loadSysex(const juce::File& f) {
    juce::MemoryBlock mb; if (f.getSize() > 8 << 20 || !f.loadFileAsData(mb)) return "FILE NOT READABLE";
    auto s = readSysex((const u8*) mb.getData(), mb.getSize()); if (s.empty()) return "NO COMPLETE VOICE FOUND";
    bank = std::move(s); choose(getNumPrograms()); return {};
}
bool ZwanzigerProcessor::saveSysex(const juce::File& f) { const auto d = writeSysex(bankIndex >= 0 ? bank[(size_t) bankIndex] : compile(patch)); return f.replaceWithData(d.data(), d.size()); }
void ZwanzigerProcessor::setParam(const juce::String& id, float v) { if (auto* p = apvts.getParameter(id)) { p->beginChangeGesture(); p->setValueNotifyingHost(p->convertTo0to1(v)); p->endChangeGesture(); } }

// Saved with the song: the edited patch by name of each setting, and any loaded voices as system exclusive.
juce::ValueTree patchToTree(const Patch& p) {
    juce::ValueTree t("PATCH"); t.setProperty("name", juce::String(p.name), nullptr); Patch c = p;
    for (int l = 0; l < 4; ++l) { juce::ValueTree v("LAYER"); for (auto& s : ui::settings()) if (s.perLayer()) v.setProperty(s.id, s.get(c, l), nullptr); t.appendChild(v, nullptr); }
    for (auto& s : ui::settings()) if (!s.perLayer()) t.setProperty(s.id, s.get(c, 0), nullptr);
    return t;
}
Patch treeToPatch(const juce::ValueTree& t) {
    Patch p; p.name = t.getProperty("name", "INIT").toString().substring(0, 32).toStdString();
    auto put = [&](const ui::Setting& s, int l, const juce::ValueTree& v) { if (v.hasProperty(s.id)) { const float x = (float) v.getProperty(s.id); if (std::isfinite(x)) s.set(p, l, juce::jlimit(s.low, s.high, x)); } };
    for (auto& s : ui::settings()) if (s.perLayer()) { for (int l = 0; l < 4; ++l) put(s, l, t.getChild(l)); } else put(s, 0, t);
    return p;
}
void ZwanzigerProcessor::getStateInformation(juce::MemoryBlock& mb) {
    const juce::ScopedLock l(patchLock); auto s = apvts.copyState(); s.setProperty("program", program, nullptr); s.setProperty("scale", editorScale.load(), nullptr); s.setProperty("bankIndex", bankIndex, nullptr);
    s.removeChild(s.getChildWithName("PATCH"), nullptr); s.appendChild(patchToTree(patch), nullptr);
    juce::StringArray b; for (auto& x : bank) { const auto d = writeSysex(x); b.add(juce::Base64::toBase64(d.data(), d.size())); } s.setProperty("bank", b.joinIntoString(" "), nullptr);
    learned.save(s); if (auto x = s.createXml()) copyXmlToBinary(*x, mb);
}
void ZwanzigerProcessor::setStateInformation(const void* d, int n) {
    auto x = getXmlFromBinary(d, n); if (!x || !x->hasTagName(apvts.state.getType())) return;
    const juce::ScopedLock l(patchLock); auto t = juce::ValueTree::fromXml(*x); program = juce::jlimit(0, getNumPrograms() - 1, (int) t.getProperty("program", 0)); editorScale = juce::jlimit(.5f, 2.f, (float) t.getProperty("scale", 1.f));
    bank.clear(); for (auto& w : juce::StringArray::fromTokens(t.getProperty("bank").toString(), " ", "")) { juce::MemoryOutputStream o; if (juce::Base64::convertFromBase64(o, w)) for (auto& s : readSysex((const u8*) o.getData(), o.getDataSize())) bank.push_back(s); }
    auto p = t.getChildWithName("PATCH"); if (p.isValid()) { patch = treeToPatch(p); t.removeChild(p, nullptr); } const int bi = (int) t.getProperty("bankIndex", -1);
    learned.load(t); apvts.replaceState(t); if (juce::isPositiveAndBelow(bi, (int) bank.size())) { bankIndex = bi; send(bank[(size_t) bi]); } else patchChanged();
}
juce::AudioProcessorEditor* ZwanzigerProcessor::createEditor() { return new ZwanzigerEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new ZwanzigerProcessor(); }
