#include "PluginProcessor.h"
#include "PluginEditor.h"
#include <juce_audio_formats/juce_audio_formats.h>
using namespace wave;

static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    juce::AudioProcessorValueTreeState::ParameterLayout l;
    auto add = [&](const juce::String& id, const juce::String& name, const Def& d) { l.add(std::make_unique<juce::AudioParameterInt>(juce::ParameterID(id, 1), name, d.low, d.high, d.start)); };
    for (int i = 0; i < kShared; ++i) add(BrandungProcessor::sharedId(i), sharedDefs()[(size_t) i].name, sharedDefs()[(size_t) i]);
    for (int g = 0; g < 2; ++g) for (int i = 0; i < kGroup; ++i) add(BrandungProcessor::groupId(g, i), juce::String(g ? "B " : "A ") + groupDefs()[(size_t) i].name, groupDefs()[(size_t) i]);
    return l;
}
BrandungProcessor::BrandungProcessor() : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)), apvts(*this, nullptr, "BRANDUNG", layout()) {
    for (int i = 0; i < kShared; ++i) rawS[(size_t) i] = apvts.getRawParameterValue(sharedId(i));
    for (int g = 0; g < 2; ++g) for (int i = 0; i < kGroup; ++i) rawG[(size_t) g][(size_t) i] = apvts.getRawParameterValue(groupId(g, i));
    setCurrentProgram(0);
    using namespace learn; learned.sounds("program", [this] { return total(); }, [this] { return chosen(); }, [this](int i) { choose(i); });
    static const char* const p[3] = { "Program page", "Digital page", "Tuning page" }; for (int i = 0; i < 3; ++i) learned.action("!page" + juce::String(i), p[i], Press, {});
    static const char* const k[12] = { "1", "2", "3", "4", "5", "6", "7", "8", "9", "-", "0", "+" }; for (int i = 0; i < 12; ++i) learned.action("!key" + juce::String(i), juce::String("Key ") + k[i], Press, {});
    learned.action("!group0", "Group A", Press, {}); learned.action("!group1", "Group B", Press, {}); learned.action("!copy", "Copy to other group", Press, {}); learned.action("!load", "Load PPG programs or waves", Press, {}); learned.standing("Brandung");
}
void BrandungProcessor::prepareToPlay(double rate, int) { learned.prepare(); readControls(); engine.prepare(rate); keys.reset(); setLatencySamples(engine.latency()); }
void BrandungProcessor::readControls() {
    for (size_t i = 0; i < kShared; ++i) engine.prog.s[i] = juce::roundToInt(rawS[i]->load(std::memory_order_relaxed));
    for (size_t g = 0; g < 2; ++g) for (size_t i = 0; i < kGroup; ++i) engine.prog.g[g][i] = juce::roundToInt(rawG[g][i]->load(std::memory_order_relaxed));
}
void BrandungProcessor::midi(const juce::MidiMessage& m) {
    if (m.isNoteOn()) engine.noteOn(m.getNoteNumber(), m.getFloatVelocity());
    else if (m.isNoteOff()) engine.noteOff(m.getNoteNumber());
    else if (m.isPitchWheel()) engine.setBend((float) (m.getPitchWheelValue() - 8192) / (m.getPitchWheelValue() > 8192 ? 8191.f : 8192.f));
    else if (m.isControllerOfType(1)) engine.setWheel((float) m.getControllerValue() / 127.f);
    else if (m.isControllerOfType(64)) engine.setPedal(m.getControllerValue() >= 64);
    else if (m.isChannelPressure()) engine.setTouch((float) m.getChannelPressureValue() / 127.f);
    else if (m.isAllSoundOff()) engine.allOff(true); else if (m.isAllNotesOff()) engine.allOff(false);
}
void BrandungProcessor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& in) {
    juce::ScopedNoDenormals nd; const int total = b.getNumSamples(); learned.process(in); readControls();
    { const juce::SpinLock::ScopedTryLockType l(handover); if (l.isLocked() && fresh) { engine.swapTables(waiting); fresh = false; } }   // the old set is freed later, on the message thread
    keys.processNextMidiBuffer(in, 0, total, true); int at = 0; auto run = [&](int to) { if (to > at) engine.process(b.getWritePointer(0) + at, b.getWritePointer(1) + at, to - at); at = juce::jmax(at, to); };
    for (const auto e : in) { run(juce::jlimit(at, total, e.samplePosition)); midi(e.getMessage()); }
    run(total); in.clear(); voicesOn = engine.active();
    int p[2] = { -1, -1 }; long long newest = -1; for (auto& x : engine.v) if (x.sounding && x.born > newest) { newest = x.born; p[0] = x.from[0] == engine.prog.s[TableNo] ? x.place[0] : -1; p[1] = x.subOn && x.from[1] == engine.prog.s[TableNo] ? x.place[1] : -1; } places[0] = p[0]; places[1] = p[1];
}
void BrandungProcessor::set(const juce::String& id, int v) { if (auto* p = apvts.getParameter(id)) { p->beginChangeGesture(); p->setValueNotifyingHost(p->convertTo0to1((float) v)); p->endChangeGesture(); } }
static bool personal(int i) { return i == Volume || i == Basis || i == Tune || i == Speed; }       // not part of a program, as on the instrument
void BrandungProcessor::setCurrentProgram(int n) { if (juce::isPositiveAndBelow(n, getNumPrograms())) { program = n; own = -1; apply(presets()[(size_t) n]); } }
void BrandungProcessor::choose(int i) { if (i < getNumPrograms()) { setCurrentProgram(i); updateHostDisplay(ChangeDetails().withProgramChanged(true)); } else if (i < total()) { own = i - getNumPrograms(); apply(at(i)); updateHostDisplay(ChangeDetails().withNonParameterStateChanged(true)); } }
void BrandungProcessor::apply(const Program& p) {
    auto put = [&](const juce::String& id, int v) { auto* q = apvts.getParameter(id); const float x = q->convertTo0to1((float) v); if (!juce::approximatelyEqual(x, q->getValue())) q->setValueNotifyingHost(x); };
    for (int i = 0; i < kShared; ++i) if (!personal(i)) put(sharedId(i), p.s[(size_t) i]);
    for (int g = 0; g < 2; ++g) for (int i = 0; i < kGroup; ++i) put(groupId(g, i), p.g[(size_t) g][(size_t) i]);
}
bool BrandungProcessor::edited() const {
    const auto& p = at(chosen()); for (int i = 0; i < kShared; ++i) if (!personal(i) && get(sharedId(i)) != p.s[(size_t) i]) return true;
    for (int g = 0; g < 2; ++g) for (int i = 0; i < kGroup; ++i) if (get(groupId(g, i)) != p.g[(size_t) g][(size_t) i]) return true; return false;
}
void BrandungProcessor::copyGroup(int from) { for (int i = 0; i < kGroup; ++i) set(groupId(1 - from, i), get(groupId(from, i))); }

// ---- an owner's own programs and waves ----
juce::String BrandungProcessor::loadPrograms(const juce::File& f) {
    Bytes b; juce::AudioFormatManager m; m.registerBasicFormats();
    if (std::unique_ptr<juce::AudioFormatReader> r { m.createReaderFor(f) }) {
        const int n = (int) juce::jmin((juce::int64) (r->sampleRate * 600), r->lengthInSamples); juce::AudioBuffer<float> a((int) r->numChannels, n); if (n < 1 || !r->read(a.getArrayOfWritePointers(), a.getNumChannels(), 0, n)) return "FILE NOT READABLE";
        for (int c = 0; c < a.getNumChannels() && b.empty(); ++c) b = readCassette(std::vector<float>(a.getReadPointer(c), a.getReadPointer(c) + n), r->sampleRate);
        if (b.empty()) return "NO PPG DATA ON THIS RECORDING";
    } else { juce::MemoryBlock d; if (f.getSize() > 1 << 20 || !f.loadFileAsData(d)) return "FILE NOT READABLE"; b = findPrograms((const uint8_t*) d.getData(), d.getSize()); if (b.empty()) return "NO WAVE 2.2 OR 2.3 PROGRAMS IN THERE"; }
    auto p = readPrograms(b); if (p.empty()) return "THESE ARE NOT FROM A WAVE 2.2 OR 2.3"; mine = std::move(p); dump.replaceAll(b.data(), b.size()); choose(getNumPrograms()); return {};
}

void BrandungProcessor::rebuild() {
    std::shared_ptr<const TableSet> base = chips.getSize() ? readChips((const uint8_t*) chips.getData(), chips.getSize()) : nullptr; auto s = std::make_shared<TableSet>(base ? *base : *ownTables());
    if (user.getSize() == sizeof(Table)) { std::memcpy(s->table[kUser].data(), user.getData(), sizeof(Table)); s->name[kUser] = "YOUR TABLE"; }
    shown = s; std::shared_ptr<const TableSet> next = s; { const juce::SpinLock::ScopedLockType l(handover); waiting.swap(next); fresh = true; } ++tablesVersion;
}
juce::String BrandungProcessor::takeChips(const void* d, size_t n) { if (!readChips((const uint8_t*) d, n)) return "NOT A WAVE CHIP IMAGE"; chips.replaceAll(d, juce::jmin(n, (size_t) 32768)); rebuild(); return {}; }
juce::String BrandungProcessor::loadChips(const juce::File& f) { juce::MemoryBlock b; if (f.getSize() > 1 << 20 || !f.loadFileAsData(b)) return "FILE NOT READABLE"; return takeChips(b.getData(), b.getSize()); }
juce::String BrandungProcessor::loadRecording(const juce::File& f) {
    juce::AudioFormatManager m; m.registerBasicFormats(); std::unique_ptr<juce::AudioFormatReader> r(m.createReaderFor(f)); if (!r || r->lengthInSamples < 128) return "NOT A USABLE RECORDING";
    const int n = (int) juce::jmin((juce::int64) 2048 * 256, r->lengthInSamples); juce::AudioBuffer<float> b(1, n); if (!r->read(&b, 0, n, 0, true, false)) return "FILE NOT READABLE";
    const std::vector<float> x(b.getReadPointer(0), b.getReadPointer(0) + n); const auto t = fromRecording(x, n % 2048 == 0 ? 2048 : 0); user.replaceAll(t.data(), sizeof(Table)); rebuild(); set(sharedId(TableNo), kUser); return {};
}
void BrandungProcessor::getStateInformation(juce::MemoryBlock& mb) {
    auto s = apvts.copyState(); s.setProperty("program", program, nullptr); s.setProperty("scale", editorScale.load(), nullptr); s.setProperty("own", own, nullptr); s.setProperty("dump", dump.toBase64Encoding(), nullptr); s.setProperty("chips", chips.toBase64Encoding(), nullptr); s.setProperty("user", user.toBase64Encoding(), nullptr);
    learned.save(s); if (auto x = s.createXml()) copyXmlToBinary(*x, mb);
}
void BrandungProcessor::setStateInformation(const void* d, int n) {
    auto x = getXmlFromBinary(d, n); if (!x || !x->hasTagName(apvts.state.getType())) return; auto t = juce::ValueTree::fromXml(*x);
    program = juce::jlimit(0, getNumPrograms() - 1, (int) t.getProperty("program", 0)); editorScale = juce::jlimit(.5f, 2.f, (float) t.getProperty("scale", 1.f));
    mine.clear(); dump.reset(); dump.fromBase64Encoding(t.getProperty("dump").toString()); if (dump.getSize() == kDumpBytes) { const auto* d0 = (const uint8_t*) dump.getData(); mine = readPrograms(Bytes(d0, d0 + kDumpBytes)); }
    own = juce::jlimit(-1, (int) mine.size() - 1, (int) t.getProperty("own", -1)); t.removeProperty("dump", nullptr);
    chips.reset(); user.reset(); chips.fromBase64Encoding(t.getProperty("chips").toString()); user.fromBase64Encoding(t.getProperty("user").toString()); t.removeProperty("chips", nullptr); t.removeProperty("user", nullptr); learned.load(t); apvts.replaceState(t); rebuild();
}
juce::AudioProcessorEditor* BrandungProcessor::createEditor() { return new BrandungEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new BrandungProcessor(); }
