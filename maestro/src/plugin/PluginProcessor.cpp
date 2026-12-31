#include "PluginProcessor.h"
#include "PluginEditor.h"

static const char* const kIds[] = {"tune", "chorus", "vib_rate", "vib_depth", "cutoff", "resonance", "decay", "volume", "arp_speed", "arp_start", "arp_keys", "arp_tremolo", "arp_back", "arp_double", "group", "reg", "bend_range"};

const ModInfo kModInfo[ms::kMods] = {
    {"m_filter", "Mod Filter For All", "Mod Filter Envelope", 5}, {"m_scream", "Mod Screaming Filter", "Mod Scream Amount", 6},
    {"m_loose", "Mod Loose Clocks", "Mod Clock Drift", 4}, {"m_crush", "Mod Crushed Converter", "Mod Crush Amount", 7},
    {"m_sub", "Mod Sub Octave", "Mod Sub Level", 5}, {"m_bend", "Mod Chorus Clock Bend", "Mod Chorus Clock Slower", 4},
    {"m_supply", "Mod Dying Power Supply", "Mod Supply Sag", 5}, {"m_drive", "Mod Output Overdrive", "Mod Overdrive Gain", 5}};

static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    using namespace juce; AudioProcessorValueTreeState::ParameterLayout l;
    auto knob = [&](const char* id, const char* name, float def, std::function<String(float)> text = {}) {
        if (!text) text = [](float v) { return String(v, 1); };
        l.add(std::make_unique<AudioParameterFloat>(ParameterID(id, 1), name, NormalisableRange<float>(0, 10), def, AudioParameterFloatAttributes().withStringFromValueFunction([text](float v, int) { return text(v); })));
    };
    l.add(std::make_unique<AudioParameterFloat>(ParameterID("tune", 1), "Tuning", NormalisableRange<float>(-2, 2), 0.f, AudioParameterFloatAttributes().withLabel("st").withStringFromValueFunction([](float v, int) { return String(v, 2); })));
    knob("chorus", "Chorus", 0, [](float v) { return v < .15f ? String("off") : String(v, 1); });
    knob("vib_rate", "Vibrato rate", 1.2f, [](float v) { return String(ms::Engine::vibratoHz(v / 10), 1) + " Hz"; });
    knob("vib_depth", "Vibrato depth", 0);
    knob("cutoff", "Filter cutoff", 6.5f); knob("resonance", "Filter resonance", 2);
    knob("decay", "Decay", 2.5f); knob("volume", "Volume", 7);
    knob("arp_speed", "Arpeggio speed", 9, [](float v) { return String(ms::Engine::stepHz(v / 10), 1) + " Hz"; });
    auto sw = [&](const char* id, const char* name, const char* off, const char* on) { l.add(std::make_unique<AudioParameterChoice>(ParameterID(id, 1), name, StringArray{off, on}, 0)); };
    sw("arp_start", "Arpeggio start", "Off", "On"); sw("arp_keys", "Memory / keys", "Memory", "Keys"); sw("arp_tremolo", "Arpeggio / tremolo", "Arpeggio", "Tremolo");
    sw("arp_back", "Arpeggio direction", "Forward", "Forward and back"); sw("arp_double", "Arpeggio strikes", "Single", "Double");
    l.add(std::make_unique<AudioParameterChoice>(ParameterID("group", 1), "Group", StringArray{"Keyboards", "Strings", "Woodwinds", "Brass"}, 0));
    l.add(std::make_unique<AudioParameterChoice>(ParameterID("reg", 1), "Register", StringArray{"32'", "16'", "8'", "4'", "2'"}, 0));
    l.add(std::make_unique<AudioParameterChoice>(ParameterID("bend_range", 1), "Pitch bend range", StringArray{"Original (3.3)", "2 semitones", "5 semitones", "7 semitones", "12 semitones"}, 0));
    for (int i = 0; i < ms::kMods; ++i) {
        const auto& m = kModInfo[i]; l.add(std::make_unique<AudioParameterBool>(ParameterID(String(m.id) + "_on", 2), m.name, false));
        l.add(std::make_unique<AudioParameterFloat>(ParameterID(String(m.id) + "_a", 2), m.knobName, NormalisableRange<float>(0, 10), m.def, AudioParameterFloatAttributes().withStringFromValueFunction([i](float v, int) {
            if (i != ms::Crush) return String(v, 1);
            const int bits = ms::Engine::crushBits(v / 10); return String(bits) + (bits == 1 ? " bit" : " bits"); })));
    }
    return l;
}

MaestroProcessor::MaestroProcessor() : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)), apvts(*this, nullptr, "DIRIZHOR", layout()) {
    for (int i = 0; i < kParams; ++i) raw[(size_t)i] = apvts.getRawParameterValue(kIds[i]);
    for (size_t i = 0; i < ms::kMods; ++i) { const juce::String id = kModInfo[i].id; modOn[i] = apvts.getRawParameterValue(id + "_on"); modAmount[i] = apvts.getRawParameterValue(id + "_a"); }
    using namespace learn; learned.action("@bend", "Joystick: pitch", Turn, [this](float x) { uiBend = centred(x); }, true); learned.action("@vibrato", "Joystick: vibrato", Turn, [this](float x) { uiStick = x; }, true);
    for (int i = 0; i < 20; ++i) learned.action("@timbre" + juce::String(i), juce::String("Timbre ") + kTimbres[i / 5][i % 5].en, Press, [this, i](float) { setCurrentProgram(i); });
    learned.action("@stock", "All mods off", Press, [this](float) { for (auto& m : kModInfo) if (get((juce::String(m.id) + "_on").toRawUTF8()) > .5f) setParam(juce::String(m.id) + "_on", 0); });
    learned.action("!language", "Language", Press, {}); learned.action("!mods", "Show the mods", Press, {}); learned.standing("Dirizhor");
}

void MaestroProcessor::prepareToPlay(double rate, int) {
    learned.prepare(); readControls(); engine.prepare(rate); engine.update(); keys.reset(); sustained.fill(false); pedal = false;
    setLatencySamples(rate < 60000 ? 12 : 1);
}

void MaestroProcessor::readControls() {
    auto& c = engine.c; auto v = [&](P p) { return (double)raw[(size_t)p]->load(); }; auto k = [&](P p) { return v(p) / 10; }; auto on = [&](P p) { return v(p) > .5; };
    c.tune = v(Tune); c.chorus = k(ChorusK); c.chorusOn = v(ChorusK) >= .15; c.vibRate = k(VibRate); c.vibDepth = k(VibDepth); c.cutoff = k(Cutoff); c.resonance = k(Resonance);
    c.decay = k(Decay); c.volume = k(Volume); c.speed = k(Speed); c.start = on(Start); c.keyMode = on(KeyMode); c.tremolo = on(Trem); c.backAndForth = on(Back); c.doubled = on(Dbl);
    c.group = (int)v(GroupP); c.reg = (int)v(Reg); c.bendRange = kBendRanges[juce::jlimit(0, 4, (int)v(BendRange))];
    for (size_t i = 0; i < ms::kMods; ++i) { c.mod[i] = modOn[i]->load() > .5f; c.amount[i] = modAmount[i]->load() / 10; }
    c.bend = juce::jlimit(-1.0, 1.0, wheel + uiBend.load()); c.stick = juce::jlimit(0.0, 1.0, mod + uiStick.load());
    shownBend = (float)c.bend; shownStick = (float)c.stick;
}

void MaestroProcessor::midi(const juce::MidiMessage& m) {
    const int n = m.getNoteNumber();
    if (m.isNoteOn()) { sustained[(size_t)n] = false; engine.noteOn(n); }
    else if (m.isNoteOff()) { if (pedal) sustained[(size_t)n] = true; else engine.noteOff(n); }
    else if (m.isPitchWheel()) { wheel = (m.getPitchWheelValue() - 8192) / (m.getPitchWheelValue() > 8192 ? 8191.0 : 8192.0); readControls(); }
    else if (m.isControllerOfType(1)) { mod = m.getControllerValue() / 127.0; readControls(); }
    else if (m.isControllerOfType(64)) { pedal = m.getControllerValue() >= 64; if (!pedal) for (int i = 0; i < 128; ++i) if (sustained[(size_t)i]) { sustained[(size_t)i] = false; engine.noteOff(i); } }
    else if (m.isAllNotesOff() || m.isAllSoundOff()) { sustained.fill(false); engine.allOff(); }
}

void MaestroProcessor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& in) {
    juce::ScopedNoDenormals nd; const int total = b.getNumSamples();
    learned.process(in); readControls(); engine.update(); keys.processNextMidiBuffer(in, 0, total, true);
    float* out = b.getWritePointer(0); int at = 0;
    auto run = [&](int end) { for (; at < end; ++at) out[at] = (float)engine.process(); };
    for (const auto e : in) { run(juce::jlimit(at, total, e.samplePosition)); midi(e.getMessage()); }
    run(total); in.clear();
    for (int c = 1; c < b.getNumChannels(); ++c) b.copyFrom(c, 0, b, 0, 0, total);
}

void MaestroProcessor::setParam(const juce::String& id, float v) { if (auto* p = apvts.getParameter(id)) { p->beginChangeGesture(); p->setValueNotifyingHost(p->convertTo0to1(v)); p->endChangeGesture(); } }
void MaestroProcessor::setCurrentProgram(int i) { if (juce::isPositiveAndBelow(i, 20)) { setParam("group", (float)(i / 5)); setParam("reg", (float)(i % 5)); } }

void MaestroProcessor::getStateInformation(juce::MemoryBlock& mb) {
    auto s = apvts.copyState(); s.setProperty("english", english.load(), nullptr); s.setProperty("mods_open", modsOpen.load(), nullptr); s.setProperty("scale", editorScale.load(), nullptr);
    learned.save(s); if (auto x = s.createXml()) copyXmlToBinary(*x, mb);
}
void MaestroProcessor::setStateInformation(const void* d, int n) {
    if (auto x = getXmlFromBinary(d, n)) if (x->hasTagName(apvts.state.getType())) { auto t = juce::ValueTree::fromXml(*x); english = (bool)t.getProperty("english", false); modsOpen = (bool)t.getProperty("mods_open", false); editorScale = juce::jlimit(.5f, 2.f, (float)t.getProperty("scale", 1.f)); learned.load(t); apvts.replaceState(t); }
}
juce::AudioProcessorEditor* MaestroProcessor::createEditor() { return new MaestroEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new MaestroProcessor(); }
