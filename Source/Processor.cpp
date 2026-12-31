#include "Processor.h"
#include "Editor.h"
using namespace juce;

static AudioProcessorValueTreeState::ParameterLayout layout() {
    AudioProcessorValueTreeState::ParameterLayout l;
    auto pct = [&](const char* id, const char* name, float def) {
        l.add(std::make_unique<AudioParameterFloat>(ParameterID { id, 1 }, name, NormalisableRange<float>(0, 100, 0.1f), def));
    };
    pct("age", "Age", 100); pct("robot", "Robot", 100); pct("vocode", "Vocode", 0); pct("wear", "Wear", 0);
    l.add(std::make_unique<AudioParameterFloat>(ParameterID { "throat", 1 }, "Throat", NormalisableRange<float>(-7, 7, 0.1f), 0.f));
    l.add(std::make_unique<AudioParameterChoice>(ParameterID { "key", 1 }, "Key", StringArray { "C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B" }, 0));
    l.add(std::make_unique<AudioParameterChoice>(ParameterID { "scale", 1 }, "Scale", StringArray { "Major", "Minor", "Major pentatonic", "Minor pentatonic", "Every semitone" }, 4));
    l.add(std::make_unique<AudioParameterChoice>(ParameterID { "range", 1 }, "Voice", StringArray { "Any voice", "High voice" }, 0));
    l.add(std::make_unique<AudioParameterBool>(ParameterID { "bypass", 1 }, "Bypass", false));
    return l;
}

StaircaseProcessor::StaircaseProcessor()
    : AudioProcessor(BusesProperties().withInput("Input", AudioChannelSet::stereo(), true).withOutput("Output", AudioChannelSet::stereo(), true)),
      state(*this, nullptr, "Staircase", layout()) {
    auto p = [&](const char* id) { return state.getRawParameterValue(id); };
    pAge = p("age"); pRobot = p("robot"); pVocode = p("vocode"); pWear = p("wear"); pThroat = p("throat");
    pKey = p("key"); pScale = p("scale"); pRange = p("range"); pBypass = p("bypass");
    state.addParameterListener("range", this);
}
StaircaseProcessor::~StaircaseProcessor() { state.removeParameterListener("range", this); cancelPendingUpdate(); }

bool StaircaseProcessor::isBusesLayoutSupported(const BusesLayout& b) const {
    auto i = b.getMainInputChannelSet(), o = b.getMainOutputChannelSet();
    return (i == AudioChannelSet::mono() || i == AudioChannelSet::stereo()) && (o == i || (i == AudioChannelSet::mono() && o == AudioChannelSet::stereo()));
}

void StaircaseProcessor::configure() {
    double sr = getSampleRate(); if (sr <= 0) return;
    engine.prepare(sr, *pRange > 0.5f ? 160.f : 80.f);
    for (auto& d : delay) d.assign((size_t) engine.latency(), 0.f);
    dpos = 0; count = 0; mix = *pBypass > 0.5f ? 0.f : 1.f;
}
void StaircaseProcessor::prepareToPlay(double, int block) {
    mono.assign((size_t) jmax(block, 1), 0.f); configure(); setLatencySamples(engine.latency());
}
void StaircaseProcessor::handleAsyncUpdate() { // the voice range changes the delay
    if (getSampleRate() <= 0) return;
    suspendProcessing(true);
    { const ScopedLock sl(getCallbackLock()); configure(); }
    suspendProcessing(false);
    setLatencySamples(engine.latency());
}

int StaircaseProcessor::scaleMask(int key, int scale) {
    static const int m[] = { 0xAB5, 0x5AD, 0x295, 0x4A9, 0xFFF };
    int s = m[jlimit(0, 4, scale)]; return ((s << key) | (s >> (12 - key))) & 0xFFF;
}
int StaircaseProcessor::currentMask() const { return scaleMask((int) pKey->load(), (int) pScale->load()); }

void StaircaseProcessor::processBlock(AudioBuffer<float>& buf, MidiBuffer&) {
    ScopedNoDenormals nd;
    const int total = buf.getNumSamples(), nIn = getTotalNumInputChannels(), nOut = getTotalNumOutputChannels();
    if (total == 0 || nIn == 0 || mono.empty() || delay[0].empty()) return;
    engine.age = *pAge / 100; engine.robot = *pRobot / 100; engine.vocode = *pVocode / 100; engine.wear = *pWear / 100;
    engine.throat = *pThroat; engine.scaleMask = currentMask();
    const float goal = *pBypass > 0.5f ? 0.f : 1.f, step = (float) (1.0 / (0.01 * getSampleRate()));
    float* L = buf.getWritePointer(0); float* R = nOut > 1 ? buf.getWritePointer(1) : nullptr;
    const float* R0 = nIn > 1 ? buf.getReadPointer(1) : L;
    for (int s = 0; s < total;) { // small chunks: handles any block size the host sends
        const int n = jmin(total - s, 64, (int) mono.size());
        float x[64];
        for (int i = 0; i < n; i++) x[i] = nIn > 1 ? 0.5f * (L[s + i] + R0[s + i]) : L[s + i];
        engine.process(x, mono.data(), n);
        for (int i = 0; i < n; i++) {
            const float l = L[s + i], r = R0[s + i], dl = delay[0][(size_t) dpos], dr = delay[1][(size_t) dpos];
            delay[0][(size_t) dpos] = l; delay[1][(size_t) dpos] = r; if (++dpos >= (int) delay[0].size()) dpos = 0;
            mix += jlimit(-step, step, goal - mix);
            L[s + i] = dl + mix * (mono[(size_t) i] - dl);
            if (R) R[s + i] = dr + mix * (mono[(size_t) i] - dr);
        }
        s += n; count += n;
        if (count >= 256) {
            count -= 256; int a, na, b, nb; fifo.prepareToWrite(1, a, na, b, nb);
            if (na > 0) { points[a] = { engine.inNote, engine.outNote }; fifo.finishedWrite(1); }
        }
    }
    for (int c = 2; c < nOut; c++) buf.clear(c, 0, total);
}
bool StaircaseProcessor::readPoint(Point& p) {
    int a, na, b, nb; fifo.prepareToRead(1, a, na, b, nb); if (na < 1) return false;
    p = points[a]; fifo.finishedRead(1); return true;
}
void StaircaseProcessor::getStateInformation(MemoryBlock& m) { if (auto x = state.copyState().createXml()) copyXmlToBinary(*x, m); }
void StaircaseProcessor::setStateInformation(const void* d, int n) {
    if (auto x = getXmlFromBinary(d, n)) if (x->hasTagName(state.state.getType())) state.replaceState(ValueTree::fromXml(*x));
}
AudioProcessorEditor* StaircaseProcessor::createEditor() { return new StaircaseEditor(*this); }
AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new StaircaseProcessor(); }
