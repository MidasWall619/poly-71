#include "PluginProcessor.h"
#include "PluginEditor.h"

const std::vector<Preset>& presets() {   // name, rate, width, tune, feedback, mode, sweep filter
    static const std::vector<Preset> all = {
        {"Slow chorus", .055f, .13f, .17f, 0, pc::Chorus, false},
        {"Twelve-string", .11f, .09f, .10f, .15f, pc::Chorus, false},
        {"Rotating speaker", .56f, .05f, .08f, .30f, pc::Chorus, false},
        {"Liquid chorus", .22f, .40f, .22f, .20f, pc::Chorus, true},
        {"Seasick echo", .06f, .30f, .75f, .60f, pc::Chorus, false},
        {"Slow flange", .012f, .50f, .10f, .60f, pc::Flange, false},
        {"Jet flange", .025f, .75f, .02f, .85f, pc::Flange, false},
        {"Underwater flange", .20f, .55f, .10f, .70f, pc::Flange, true},
        {"Chime (filter matrix)", 0, 0, .12f, .88f, pc::FilterMatrix, false},
        {"Hollow tube (filter matrix)", 0, 0, .55f, .80f, pc::FilterMatrix, false},
        {"Double track", 0, 0, .28f, 0, pc::DoubleTrack, false},
        {"Slapback", 0, 0, 1, .25f, pc::DoubleTrack, false},
        {"Tin-can echo", 0, 0, .85f, .78f, pc::DoubleTrack, false},
    };
    return all;
}

static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    using F = juce::AudioParameterFloat; using A = juce::AudioParameterFloatAttributes;
    juce::AudioProcessorValueTreeState::ParameterLayout l;
    auto knob = [&](const char* id, const char* name, float def, std::function<juce::String(float, int)> text) {
        l.add(std::make_unique<F>(juce::ParameterID(id, 1), name, juce::NormalisableRange<float>(0, 10), def, A().withStringFromValueFunction(std::move(text))));
    };
    auto plain = [](float v, int) { return juce::String(v, 1); };
    auto& p = presets()[0];
    knob("rate", "Sweep Rate", p.rate * 10, [](float v, int) {
        const double s = pc::Sweep::periodSeconds(v * 0.1);
        return juce::String(v, 2) + (s >= 1 ? " (" + juce::String(s, 1) + " s)" : " (" + juce::String(1 / s, 1) + " Hz)"); });
    knob("width", "Width", p.width * 10, plain);
    knob("tune", "Tune / Delay", p.tune * 10, plain);
    knob("feedback", "Feedback", p.feedback * 10, plain);
    l.add(std::make_unique<juce::AudioParameterChoice>(juce::ParameterID("mode", 1), "Mode", juce::StringArray{"Double Track", "Chorus", "Flange", "Filter Matrix"}, p.mode));
    l.add(std::make_unique<juce::AudioParameterBool>(juce::ParameterID("filter", 1), "Sweep Filter", p.filter));
    l.add(std::make_unique<juce::AudioParameterBool>(juce::ParameterID("bypass", 1), "Bypass", false));
    auto dB = [&](const char* id, const char* name) { l.add(std::make_unique<F>(juce::ParameterID(id, 1), name, juce::NormalisableRange<float>(-24, 24), 0.f, A().withLabel("dB").withStringFromValueFunction([](float v, int) { return juce::String(v, 1); }))); };
    dB("input", "Input Trim"); dB("output", "Output Trim");
    l.add(std::make_unique<juce::AudioParameterChoice>(juce::ParameterID("outs", 1), "Outputs", juce::StringArray{"Main left, Stereo right", "Main only", "Two pedals (left, right)"}, 0));
    return l;
}

ShoalProcessor::ShoalProcessor()
    : AudioProcessor(BusesProperties().withInput("Input", juce::AudioChannelSet::stereo(), true).withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      apvts(*this, nullptr, "PARAMS", layout()) {
    auto r = [&](const char* id) { return apvts.getRawParameterValue(id); };
    rate = r("rate"); width = r("width"); tune = r("tune"); feedback = r("feedback"); mode = r("mode"); filter = r("filter"); byp = r("bypass"); inGain = r("input"); outGain = r("output"); output = r("outs");
    bypass = apvts.getParameter("bypass");
    learned.sounds("preset", [this] { return getNumPrograms(); }, [this] { return getCurrentProgram(); }, [this](int i) { setCurrentProgram(i); });
    learned.standing("Shoal");
}

bool ShoalProcessor::isBusesLayoutSupported(const BusesLayout& l) const {
    auto ok = [](const juce::AudioChannelSet& s) { return s == juce::AudioChannelSet::mono() || s == juce::AudioChannelSet::stereo(); };
    return ok(l.getMainInputChannelSet()) && ok(l.getMainOutputChannelSet());
}

void ShoalProcessor::pull() {
    auto& s = engine.s;
    s.k.rate = *rate * 0.1; s.k.width = *width * 0.1; s.k.tune = *tune * 0.1; s.k.feedback = *feedback * 0.1;
    s.k.mode = juce::jlimit(0, 3, juce::roundToInt(mode->load())); s.k.sweepFilter = *filter > .5f; s.k.on = *byp < .5f;
    s.inputDb = *inGain; s.outputDb = *outGain; s.output = juce::jlimit(0, 2, juce::roundToInt(output->load()));
    if (getTotalNumOutputChannels() < 2) s.output = pc::MainOnly;     // a mono track hears the MAIN jack
}

void ShoalProcessor::prepareToPlay(double sampleRate, int) { pull(); engine.prepare(sampleRate); setLatencySamples(engine.latency()); }

void ShoalProcessor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& midi) {
    juce::ScopedNoDenormals noDenormals; learned.process(midi);
    pull();
    const int n = b.getNumSamples(), ins = getTotalNumInputChannels(), outs = getTotalNumOutputChannels();
    if (ins < 1 || outs < 1) return;
    float block[2][64];
    for (int pos = 0; pos < n;) {
        const int len = juce::jmin(64, n - pos);
        engine.process(b.getReadPointer(0, pos), b.getReadPointer(ins > 1 ? 1 : 0, pos), block[0], block[1], len);
        for (int c = 0; c < juce::jmin(2, outs); ++c) b.copyFrom(c, pos, block[c], len);
        pos += len;
    }
}

void ShoalProcessor::setParam(const char* id, float v) {
    auto* p = apvts.getParameter(id); const float x = p->convertTo0to1(v);
    if (std::abs(x - p->getValue()) > 1e-6f) p->setValueNotifyingHost(x);
}

void ShoalProcessor::setCurrentProgram(int i) {
    if (!juce::isPositiveAndBelow(i, getNumPrograms())) return;
    program = i;
    auto& p = presets()[(size_t)i];
    setParam("rate", p.rate * 10); setParam("width", p.width * 10); setParam("tune", p.tune * 10); setParam("feedback", p.feedback * 10);
    setParam("mode", (float)p.mode); setParam("filter", p.filter ? 1.f : 0.f);
}

void ShoalProcessor::getStateInformation(juce::MemoryBlock& dest) {
    auto state = apvts.copyState();
    state.setProperty("program", program.load(), nullptr);
    learned.save(state);
    if (auto xml = state.createXml()) copyXmlToBinary(*xml, dest);
}

void ShoalProcessor::setStateInformation(const void* data, int size) {
    auto xml = getXmlFromBinary(data, size);
    if (!xml || !xml->hasTagName(apvts.state.getType())) return;
    auto state = juce::ValueTree::fromXml(*xml);
    program = juce::jlimit(0, getNumPrograms() - 1, (int)state.getProperty("program", 0));
    learned.load(state);
    apvts.replaceState(state);
    // Hosts may have left a switch between positions; snap each control onto its stored value.
    for (auto* id : {"rate", "width", "tune", "feedback", "mode", "filter", "bypass", "input", "output", "outs"}) setParam(id, *apvts.getRawParameterValue(id));
}

juce::AudioProcessorEditor* ShoalProcessor::createEditor() { return new ShoalEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new ShoalProcessor(); }
