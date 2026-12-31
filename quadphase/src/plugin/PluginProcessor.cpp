#include "PluginProcessor.h"
#include "PluginEditor.h"

static juce::String num(int i) { return juce::String(i + 1); }
static juce::String letter(int p) { return juce::String::charToString((juce::juce_wchar)('A' + p)); }

static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    using F = juce::AudioParameterFloat; using A = juce::AudioParameterFloatAttributes; using C = juce::AudioParameterChoice; using B = juce::AudioParameterBool; using ID = juce::ParameterID;
    juce::AudioProcessorValueTreeState::ParameterLayout l;
    const auto d = qp::build(qp::presets()[qp::kDefaultPreset]);
    auto knob = [&](const juce::String& id, const juce::String& name, float lo, double def, std::function<juce::String(float, int)> text) {
        l.add(std::make_unique<F>(ID(id, 1), name, juce::NormalisableRange<float>(lo, 10), (float)def, A().withStringFromValueFunction(std::move(text)).withValueFromStringFunction([](const juce::String& s) { return s.getFloatValue(); })));
    };
    auto plain = [](float v, int) { return juce::String(v, 1); };
    l.add(std::make_unique<B>(ID("quad", 1), "Quad", d.quad));
    for (int i = 0; i < 4; ++i) {
        knob("rate" + num(i), "Rate " + num(i), 1, 1 + 9 * d.gen[i].rate, [i](float v, int) {
            const double hz = qp::SweepGenerator::hertz(i ? qp::SweepGenerator::slope2(qp::dial(v)) : qp::SweepGenerator::slope1(qp::dial(v), false, 0));
            return juce::String(v, 1) + (hz < 1 ? " (" + juce::String(1 / hz, 1) + " s)" : " (" + juce::String(hz, 1) + " Hz)"); });
        l.add(std::make_unique<C>(ID("shape" + num(i), 1), "Shape " + num(i), juce::StringArray{"Sine", "Square"}, d.gen[i].square));
    }
    l.add(std::make_unique<C>(ID("ratectl", 1), "Rate 1 Control", juce::StringArray{"Manual", "Pedal"}, 0));
    for (int p = 0; p < 4; ++p) {
        const auto s = letter(p); const auto& q = d.ph[p];
        knob("depth" + s, "Depth " + s, 1, 1 + 9 * q.depth, plain);
        knob("fb" + s, "Feedback " + s, 0, 10 * q.feedback, plain);
        l.add(std::make_unique<C>(ID("src" + s, 1), "Sweep " + s, juce::StringArray{"Gen 1", "Gen 2", "Gen 3", "Gen 4", "Pedal"}, q.source));
        l.add(std::make_unique<C>(ID("sync" + s, 1), "Sweep Sync " + s, juce::StringArray{"Norm", "90 degrees", "Reverse", "270 degrees"}, q.sync));
        if (p) l.add(std::make_unique<C>(ID("in" + s, 1), "Phasor " + s + " Input", juce::StringArray{"In A", "Out " + letter(p - 1), "In B"}, q.input));
        l.add(std::make_unique<B>(ID("on" + s, 1), "Phasor " + s + " On", q.on));
    }
    knob("pedal", "Pedal", 0, 10 * d.pedal, plain);
    knob("spread", "Part Spread", 0, 10 * d.spread, plain);
    auto dB = [&](const char* id, const char* name) { l.add(std::make_unique<F>(ID(id, 1), name, juce::NormalisableRange<float>(-24, 24), 0.f, A().withLabel("dB").withStringFromValueFunction([](float v, int) { return juce::String(v, 1) + " dB"; }))); };
    dB("input", "Input Trim"); dB("output", "Output Trim");
    l.add(std::make_unique<B>(ID("bypass", 1), "Bypass", false));
    return l;
}

QuadPhaseProcessor::QuadPhaseProcessor()
    : AudioProcessor(BusesProperties().withInput("Input", juce::AudioChannelSet::stereo(), true).withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      apvts(*this, nullptr, "PARAMS", layout()) {
    auto r = [&](const juce::String& id) { return apvts.getRawParameterValue(id); };
    quad = r("quad"); rateCtl = r("ratectl"); pedal = r("pedal"); spread = r("spread"); input = r("input"); output = r("output"); bypass = r("bypass");
    for (int i = 0; i < 4; ++i) { gen[i].rate = r("rate" + num(i)); gen[i].shape = r("shape" + num(i)); }
    for (int p = 0; p < 4; ++p) { const auto s = letter(p); ph[p].depth = r("depth" + s); ph[p].fb = r("fb" + s); ph[p].src = r("src" + s); ph[p].sync = r("sync" + s); ph[p].in = p ? r("in" + s) : nullptr; ph[p].on = r("on" + s); }
    learned.sounds("preset", [this] { return getNumPrograms(); }, [this] { return getCurrentProgram(); }, [this](int i) { setCurrentProgram(i); });
    learned.standing("Quad-Phase");
}

bool QuadPhaseProcessor::isBusesLayoutSupported(const BusesLayout& l) const {
    auto ok = [](const juce::AudioChannelSet& s) { return s == juce::AudioChannelSet::mono() || s == juce::AudioChannelSet::stereo(); };
    return ok(l.getMainInputChannelSet()) && ok(l.getMainOutputChannelSet());
}

qp::Settings QuadPhaseProcessor::read() const {
    qp::Settings s; auto pick = [](Raw r) { return juce::roundToInt(r->load()); };
    s.quad = *quad > .5f; s.pedalRate = *rateCtl > .5f; s.bypass = *bypass > .5f; s.pedal = *pedal * .1; s.spread = *spread * .1; s.inputDb = *input; s.outputDb = *output;
    for (int i = 0; i < 4; ++i) s.gen[i] = {qp::dial(*gen[i].rate), *gen[i].shape > .5f};
    for (int p = 0; p < 4; ++p) { auto& q = s.ph[p]; q.depth = qp::dial(*ph[p].depth); q.feedback = *ph[p].fb * .1; q.source = pick(ph[p].src); q.sync = pick(ph[p].sync); q.input = p ? pick(ph[p].in) : 0; q.on = *ph[p].on > .5f; }
    return s;
}

void QuadPhaseProcessor::prepareToPlay(double sampleRate, int) { engine.s = read(); engine.prepare(sampleRate); setLatencySamples(engine.latency()); }

void QuadPhaseProcessor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& midi) {
    juce::ScopedNoDenormals noDenormals; learned.process(midi);
    engine.s = read();
    const int n = b.getNumSamples(), ins = getTotalNumInputChannels(), outs = getTotalNumOutputChannels();
    if (ins < 1 || outs < 1) return;
    float block[2][64];
    for (int pos = 0; pos < n;) {
        const int len = juce::jmin(64, n - pos);
        engine.process(b.getReadPointer(0, pos), b.getReadPointer(ins > 1 ? 1 : 0, pos), block[0], block[1], len);
        if (outs == 1) { juce::FloatVectorOperations::add(block[0], block[1], len); juce::FloatVectorOperations::multiply(block[0], .5f, len); }
        for (int c = 0; c < juce::jmin(2, outs); ++c) b.copyFrom(c, pos, block[c], len);
        pos += len;
    }
}

void QuadPhaseProcessor::setParam(const juce::String& id, float v) {
    auto* p = apvts.getParameter(id); const float x = p->convertTo0to1(v);
    if (std::abs(x - p->getValue()) > 1e-6f) p->setValueNotifyingHost(x);
}

void QuadPhaseProcessor::setCurrentProgram(int i) {                // leaves the trims and bypass alone
    if (!juce::isPositiveAndBelow(i, getNumPrograms())) return;
    program = i;
    const auto s = qp::build(qp::presets()[(size_t)i]);
    setParam("quad", s.quad); setParam("ratectl", s.pedalRate); setParam("pedal", (float)s.pedal * 10); setParam("spread", (float)s.spread * 10);
    for (int k = 0; k < 4; ++k) { setParam("rate" + num(k), 1 + 9 * (float)s.gen[k].rate); setParam("shape" + num(k), s.gen[k].square); }
    for (int p = 0; p < 4; ++p) { const auto t = letter(p); const auto& q = s.ph[p]; setParam("depth" + t, 1 + 9 * (float)q.depth); setParam("fb" + t, 10 * (float)q.feedback); setParam("src" + t, (float)q.source); setParam("sync" + t, (float)q.sync); if (p) setParam("in" + t, (float)q.input); setParam("on" + t, q.on); }
}

void QuadPhaseProcessor::getStateInformation(juce::MemoryBlock& dest) {
    auto state = apvts.copyState();
    state.setProperty("program", program.load(), nullptr);
    learned.save(state);
    if (auto xml = state.createXml()) copyXmlToBinary(*xml, dest);
}

void QuadPhaseProcessor::setStateInformation(const void* data, int size) {
    auto xml = getXmlFromBinary(data, size);
    if (!xml || !xml->hasTagName(apvts.state.getType())) return;
    auto state = juce::ValueTree::fromXml(*xml);
    program = juce::jlimit(0, getNumPrograms() - 1, (int)state.getProperty("program", 0));
    learned.load(state);
    apvts.replaceState(state);
    // Hosts may have left a switch between positions; snap each control onto its stored value.
    for (auto* p : getParameters()) if (auto* q = dynamic_cast<juce::RangedAudioParameter*>(p)) setParam(q->paramID, *apvts.getRawParameterValue(q->paramID));
}

juce::AudioProcessorEditor* QuadPhaseProcessor::createEditor() { return new QuadPhaseEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new QuadPhaseProcessor(); }
