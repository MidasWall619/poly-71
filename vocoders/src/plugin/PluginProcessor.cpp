#include "PluginProcessor.h"
#include "PluginEditor.h"

juce::AudioProcessor::BusesProperties VocProcessor::buses() {
    const auto st = juce::AudioChannelSet::stereo();
#if VOC_RACK
    return BusesProperties().withInput("Input", st, true).withInput("Sidechain", st, true).withOutput("Output", st, true);
#else
    return BusesProperties().withInput("In 1", st, true).withInput("In 2", st, true).withOutput("Output", st, true);
#endif
}

VocProcessor::VocProcessor() : AudioProcessor(buses()), apvts(*this, nullptr, "PARAMS", params::layout()) {
    for (auto& d : params::defs()) raw.push_back(apvts.getRawParameterValue(d.id));
    learned.sounds("preset", [this] { return getNumPrograms(); }, [this] { return getCurrentProgram(); }, [this](int i) { setCurrentProgram(i); });
    learned.standing(VOC_RACK ? "Chorale 350" : "Chorale 330");
}

bool VocProcessor::isBusesLayoutSupported(const BusesLayout& l) const {
    auto ok = [](const juce::AudioChannelSet& s, bool offAllowed) { return s == juce::AudioChannelSet::mono() || s == juce::AudioChannelSet::stereo() || (offAllowed && s.isDisabled()); };
    if (!ok(l.getMainOutputChannelSet(), false)) return false;
    for (int i = 0; i < l.inputBuses.size(); ++i) if (!ok(l.inputBuses[i], !VOC_RACK || i > 0)) return false;
    return true;
}

void VocProcessor::prepareToPlay(double sampleRate, int) {
    engine.prepare(sampleRate);
    setLatencySamples(engine.latency());
    keyboardState.reset(); learned.prepare();
    pedalHold = false;
}

void VocProcessor::handleMidi(const juce::MidiMessage& m) {
#if VOC_RACK
    juce::ignoreUnused(m);
#else
    if (m.isNoteOn()) engine.noteOn(m.getNoteNumber());
    else if (m.isNoteOff()) engine.noteOff(m.getNoteNumber());
    else if (m.isPitchWheel()) engine.setWheel((m.getPitchWheelValue() - 8192) / 8192.0);
    else if (m.isController() && m.getControllerNumber() == 1) engine.setMod(m.getControllerValue() / 127.0);
    else if (m.isController() && m.getControllerNumber() == 64) { pedalHold = m.getControllerValue() >= 64; engine.p.hold = pedalHold || apvts.getRawParameterValue("hold")->load() > .5f; }
    else if (m.isAllNotesOff() || m.isAllSoundOff()) engine.allOff();
#endif
}

void VocProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi) {
    juce::ScopedNoDenormals noDenormals;
    const int n = buffer.getNumSamples();
    learned.process(midi);
    keyboardState.processNextMidiBuffer(midi, 0, n, true);
    size_t k = 0;
    for (auto& d : params::defs()) d.set(engine.p, raw[k++]->load());
    engine.p.hold = engine.p.hold || pedalHold;

    const float* in[4] = {};
    for (int b = 0; b < 2; ++b) if (auto* bus = getBus(true, b)) if (bus->isEnabled()) {
        const auto buf = getBusBuffer(buffer, true, b);
        for (int c = 0; c < 2 && buf.getNumChannels() > 0; ++c) in[b * 2 + c] = buf.getReadPointer(juce::jmin(c, buf.getNumChannels() - 1));
    }
    auto out = getBusBuffer(buffer, false, 0);
    float block[2][64];
    auto run = [&](int from, int to) {
        while (from < to) {
            const int len = juce::jmin(64, to - from);
            const float* x[4]; for (int c = 0; c < 4; ++c) x[c] = in[c] ? in[c] + from : nullptr;
            engine.process(x, block[0], block[1], len);
            if (out.getNumChannels() > 1) { out.copyFrom(0, from, block[0], len); out.copyFrom(1, from, block[1], len); }
            else { out.copyFrom(0, from, block[0], len, 0.5f); out.addFrom(0, from, block[1], len, 0.5f); }
            from += len;
        }
    };
    int pos = 0;
    for (const auto meta : midi) {
        const int at = juce::jlimit(pos, n, meta.samplePosition);
        run(pos, at); pos = at;
        handleMidi(meta.getMessage());
    }
    run(pos, n);
}

void VocProcessor::setCurrentProgram(int index) {
    if (!juce::isPositiveAndBelow(index, getNumPrograms())) return;
    program = index;
    auto& preset = params::presets()[(size_t)index];
    for (auto& d : params::defs()) {
        float v = d.def;
        for (auto& o : preset.values) if (d.id == o.first) v = o.second;
        if (auto* p = apvts.getParameter(d.id)) { const float x = p->convertTo0to1(v); if (std::abs(x - p->getValue()) > 1e-6f) p->setValueNotifyingHost(x); }
    }
}

void VocProcessor::getStateInformation(juce::MemoryBlock& dest) {
    auto state = apvts.copyState();
    state.setProperty("program", program.load(), nullptr);
    learned.save(state);
    if (auto xml = state.createXml()) copyXmlToBinary(*xml, dest);
}

void VocProcessor::setStateInformation(const void* data, int size) {
    auto xml = getXmlFromBinary(data, size);
    if (!xml || !xml->hasTagName(apvts.state.getType())) return;
    auto state = juce::ValueTree::fromXml(*xml);
    program = juce::jlimit(0, getNumPrograms() - 1, (int)state.getProperty("program", 0));
    learned.load(state);
    apvts.replaceState(state);
    // Hosts may have left a switch between its two positions; snap every control onto its stored value.
    for (auto& d : params::defs()) if (auto* p = apvts.getParameter(d.id)) {
        const float x = p->convertTo0to1(apvts.getRawParameterValue(d.id)->load());
        if (std::abs(x - p->getValue()) > 1e-6f) p->setValueNotifyingHost(x);
    }
}

juce::AudioProcessorEditor* VocProcessor::createEditor() { return new VocEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new VocProcessor(); }
