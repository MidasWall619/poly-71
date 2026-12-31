#include "PluginProcessor.h"
#include "PluginEditor.h"
using namespace vcs;

juce::String Board::text() const { juce::String s; for (auto& r : pin) for (auto p : r) s << (int) p; s << "/"; for (auto& c : cable) for (bool b : c) s << (b ? "1" : "0"); return s; }
Board Board::from(const juce::String& s, const Board& otherwise) {
    if (s.length() != kPins * kPins + 1 + kPlugs * kSockets) return otherwise; Board b; int i = 0;
    for (auto& r : b.pin) for (auto& p : r) p = (uint8_t) juce::jlimit(0, 3, (int) (s[i++] - '0')); ++i; for (auto& c : b.cable) for (bool& x : c) x = s[i++] == '1'; return b;
}
static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    juce::AudioProcessorValueTreeState::ParameterLayout l;
    for (auto& d : defs()) {
        const juce::ParameterID id(d.id, 1);
        if (d.kind == Switch) l.add(std::make_unique<juce::AudioParameterBool>(id, d.name, d.start > .5));
        else l.add(std::make_unique<juce::AudioParameterFloat>(id, d.name, juce::NormalisableRange<float>((float) d.low, (float) d.high), (float) d.start, juce::AudioParameterFloatAttributes().withStringFromValueFunction([](float v, int) { return juce::String(v, 2); })));
    }
    l.add(std::make_unique<juce::AudioParameterBool>(juce::ParameterID("button", 1), "Attack Button", false)); return l;
}
DeodarProcessor::DeodarProcessor() : AudioProcessor(BusesProperties().withInput("Side-chain", juce::AudioChannelSet::stereo(), true).withOutput("Output", juce::AudioChannelSet::stereo(), true)), apvts(*this, nullptr, "DEODAR", layout()) {
    for (size_t i = 0; i < kKnobs; ++i) raw[i] = apvts.getRawParameterValue(id((int) i)); button = apvts.getRawParameterValue("button"); setCurrentProgram(0);
    using namespace learn; learned.kind("button", Hold); learned.sounds("preset", [this] { return getNumPrograms(); }, [this] { return program; }, [this](int i) { choose(i); });
    learned.action("@tune", "Tune", Press, [this](float) { tune(); }); learned.action("@undo", "Undo", Press, [this](float) { undo(); }); learned.action("@clear", "Pins out", Press, [this](float) { auto b = board(); b.pin = {}; rewire(b); });
    for (int r = 0; r < kPins; ++r) for (int k = 0; k < kPins; ++k) learned.action(pinId(r, k), "Pin, row " + juce::String(r + 1) + ", column " + juce::String(k + 1), learn::Switch, [this, r, k](float x) { auto b = board(); auto& p = b.pin[(size_t) r][(size_t) k]; if ((p != None) != (x > .5f)) { p = x > .5f ? White : None; rewire(b); } }, false, [this, r, k] { return board().pin[(size_t) r][(size_t) k] != None; });
    learned.standing("Deodar");
}
bool DeodarProcessor::isBusesLayoutSupported(const BusesLayout& l) const { const auto in = l.getMainInputChannelSet(); return l.getMainOutputChannelSet() == juce::AudioChannelSet::stereo() && (in.isDisabled() || in == juce::AudioChannelSet::mono() || in == juce::AudioChannelSet::stereo()); }
void DeodarProcessor::readControls() {
    for (size_t i = 0; i < kKnobs; ++i) engine.patch.k[i] = raw[i]->load(std::memory_order_relaxed); engine.attackButton = button->load(std::memory_order_relaxed) > .5f;
    const juce::SpinLock::ScopedTryLockType l(wires); if (l.isLocked()) { engine.patch.pin = wired.pin; engine.patch.cable = wired.cable; }
}
void DeodarProcessor::prepareToPlay(double rate, int block) { learned.prepare(); readControls(); engine.allOff(); engine.prepare(rate); keys.reset(); input.setSize(2, juce::jmax(16, block)); setLatencySamples(engine.latency()); }
void DeodarProcessor::midi(const juce::MidiMessage& m) {
    if (m.isNoteOn()) engine.noteOn(m.getNoteNumber(), m.getFloatVelocity()); else if (m.isNoteOff()) engine.noteOff(m.getNoteNumber());
    else if (m.isPitchWheel()) bend = (float) (engine.bend = (m.getPitchWheelValue() - 8192) / 8192.0); else if (m.isControllerOfType(1)) wheel = (float) (engine.wheel = m.getControllerValue() / 127.0);
    else if (m.isAllSoundOff() || m.isAllNotesOff()) engine.allOff();
}
void DeodarProcessor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& in) {
    juce::ScopedNoDenormals nd; const int total = b.getNumSamples(), ins = juce::jmin(2, getTotalNumInputChannels()); learned.process(in); readControls(); keys.processNextMidiBuffer(in, 0, total, true); if (total > input.getNumSamples()) input.setSize(2, total, false, false, true);
    for (int c = 0; c < 2; ++c) { if (ins > 0) input.copyFrom(c, 0, b, juce::jmin(c, ins - 1), 0, total); else input.clear(c, 0, total); }
    int at = 0; auto run = [&](int to) { if (to > at) engine.process(input.getReadPointer(0) + at, input.getReadPointer(1) + at, b.getWritePointer(0) + at, b.getWritePointer(1) + at, to - at); at = juce::jmax(at, to); };
    for (const auto e : in) { run(juce::jlimit(at, total, e.samplePosition)); midi(e.getMessage()); }
    run(total); in.clear(); meterDc = (float) engine.meterDc; meterAc = (float) engine.meterAc; lamp = engine.lamp;
}

// ---- wiring ----
void DeodarProcessor::put(const Board& b) { { const juce::SpinLock::ScopedLockType l(wires); wired = b; } ++boardVersion; }
void DeodarProcessor::remember(bool knobs) { Step s { board(), {}, program }; if (knobs) for (auto* r : raw) s.knobs.push_back(r->load()); history.push_back(std::move(s)); if (history.size() > 200) history.erase(history.begin()); }
void DeodarProcessor::rewire(const Board& b, bool step) {
    if (step) { if (b == board()) return; remember(false); } else if (!history.empty() && history.back().knobs.empty() && history.back().board == b) history.pop_back();       // back where it came from
    if (b != board()) put(b);
    updateHostDisplay(ChangeDetails().withNonParameterStateChanged(true));
}
void DeodarProcessor::undo() {
    if (history.empty()) return; const auto s = history.back(); history.pop_back(); put(s.board); program = s.program;
    if (!s.knobs.empty()) { Patch p; for (size_t i = 0; i < kKnobs; ++i) p.k[i] = s.knobs[i]; apply(p, true); } updateHostDisplay(ChangeDetails().withNonParameterStateChanged(true));
}
void DeodarProcessor::set(int knob, double v) { auto* p = apvts.getParameter(id(knob)); p->beginChangeGesture(); p->setValueNotifyingHost(p->convertTo0to1((float) v)); p->endChangeGesture(); }
Patch DeodarProcessor::patch() const { Patch p; const auto b = board(); p.pin = b.pin; p.cable = b.cable; for (size_t i = 0; i < kKnobs; ++i) p.k[i] = raw[i]->load(); return p; }
static bool personal(size_t i) { return i == Volume || i == Quality || i == Drift || i == PinSpread; }           // yours, not the preset's
void DeodarProcessor::apply(const Patch& p, bool everything) { for (size_t i = 0; i < kKnobs; ++i) if (everything || !personal(i)) { auto* q = apvts.getParameter(id((int) i)); const float x = q->convertTo0to1((float) p.k[i]); if (!juce::approximatelyEqual(x, q->getValue())) q->setValueNotifyingHost(x); } }
void DeodarProcessor::setCurrentProgram(int n) {
    if (!juce::isPositiveAndBelow(n, getNumPrograms())) return; program = n; const auto& s = presets()[(size_t) n]; Patch p = s.patch; p.k[PinSpread] = get(PinSpread); if (s.group == "Keys" && std::abs(p.k[PinSpread] - 5) > .01) Engine::tuneKeys(p); apply(p, false); put({ p.pin, p.cable });
}
void DeodarProcessor::choose(int n) { if (!juce::isPositiveAndBelow(n, getNumPrograms())) return; remember(true); setCurrentProgram(n); updateHostDisplay(ChangeDetails().withProgramChanged(true)); }
bool DeodarProcessor::tune() { remember(true); auto p = patch(); const bool keyed = Engine::tune(p); for (int k : { In1, In2, O1Freq, O2Freq }) if (std::abs(p.k[(size_t) k] - get(k)) > 1e-4) set(k, p.k[(size_t) k]); return keyed; }

void DeodarProcessor::getStateInformation(juce::MemoryBlock& mb) {
    auto s = apvts.copyState(); s.setProperty("program", program, nullptr); s.setProperty("scale", editorScale.load(), nullptr); s.setProperty("board", board().text(), nullptr); s.setProperty("meter", meterSignal.load(), nullptr); learned.save(s); if (auto x = s.createXml()) copyXmlToBinary(*x, mb);
}
void DeodarProcessor::setStateInformation(const void* d, int n) {
    auto x = getXmlFromBinary(d, n); if (!x || !x->hasTagName(apvts.state.getType())) return; auto t = juce::ValueTree::fromXml(*x);
    program = juce::jlimit(0, getNumPrograms() - 1, (int) t.getProperty("program", 0)); editorScale = juce::jlimit(.4f, 2.f, (float) t.getProperty("scale", 1.f)); meterSignal = (bool) t.getProperty("meter", false); history.clear(); const auto b = Board::from(t.getProperty("board").toString(), board()); learned.load(t); apvts.replaceState(t); put(b); if (auto* p = apvts.getParameter("button")) p->setValueNotifyingHost(0);
}
juce::AudioProcessorEditor* DeodarProcessor::createEditor() { return new DeodarEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new DeodarProcessor(); }
