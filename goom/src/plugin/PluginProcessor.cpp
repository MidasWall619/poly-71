#include "PluginProcessor.h"
#include "PluginEditor.h"

PolyEmuProcessor::PolyEmuProcessor()
    : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)),
      apvts(*this, nullptr, "PARAMS", pdefs::makeLayout())
{
    for (auto& sec : pdefs::sections())
        for (auto& d : sec.second)
            raw[d.id] = apvts.getRawParameterValue(d.id);
    for (auto& sec : pdefs::patchSections())
        for (auto& d : sec.second)
            raw[d.id] = apvts.getRawParameterValue(d.id);
    for (auto& p : patch) p.store(-1);
    learned.action("!panel", "Panel page", learn::Press, {}); learned.action("!patch", "Patch and mods page", learn::Press, {});
    learned.action("@cables", "Pull all cables", learn::Press, [this](float) { for (auto& p : patch) p.store(-1); updateHostDisplay(); });
    learned.standing("Goom");
}

bool PolyEmuProcessor::isBusesLayoutSupported(const BusesLayout& layouts) const {
    const auto out = layouts.getMainOutputChannelSet();
    return out == juce::AudioChannelSet::mono() || out == juce::AudioChannelSet::stereo();
}

void PolyEmuProcessor::prepareToPlay(double sampleRate, int samplesPerBlock) {
    engine.prepare(sampleRate);
    mono.setSize(1, samplesPerBlock);
    learned.prepare();
    keyboardState.reset();
}

int PolyEmuProcessor::getCurrentProgram() { return (int)v("voice"); }

void PolyEmuProcessor::setCurrentProgram(int index) {
    if (auto* p = apvts.getParameter("voice"))
        p->setValueNotifyingHost(p->convertTo0to1((float)juce::jlimit(0, poly::kNumVoices - 1, index)));
}

const juce::String PolyEmuProcessor::getProgramName(int index) {
    return poly::voiceName(juce::jlimit(0, poly::kNumVoices - 1, index) + 1);
}

void PolyEmuProcessor::pullParams() {
    auto& p = engine.params;
    auto choice = [&](const char* id) { return (int)std::lround(v(id)); };
    auto on = [&](const char* id) { return v(id) > 0.5f; };
    p.voice = choice("voice") + 1;
    p.modeFilter = choice("modeFilter") + 1;
    p.varSawMix = on("varSawMix"); p.varRect = on("varRect"); p.varFm = on("varFm");
    p.varTune = on("varTune"); p.varLoud = on("varLoud"); p.varVcf = on("varVcf");

    auto& u = p.var;
    u.sawLevelLower = v("sawLevelLower"); u.sawLevelUpper = v("sawLevelUpper");
    u.rectShapeLower = v("rectShapeLower"); u.rectShapeUpper = v("rectShapeUpper");
    u.rectAmtLower = v("rectAmtLower"); u.rectAmtUpper = v("rectAmtUpper"); u.rectRate = v("rectRate");
    u.sawFmRate = v("sawFmRate"); u.sawFmAmt = v("sawFmAmt"); u.rectFmRate = v("rectFmRate"); u.rectFmAmt = v("rectFmAmt");
    u.rankTune = v("rankTune");
    u.kbDyn = v("kbDyn"); u.attack = v("attack"); u.decayLower = v("decayLower"); u.decayUpper = v("decayUpper");
    u.sustain = v("sustain");
    u.cutoff = v("cutoff"); u.emph = v("emph"); u.kb = v("kb"); u.modRate = v("modRate"); u.modAmt = v("modAmt");
    u.sh = v("sh"); u.contAmt = v("contAmt"); u.contAttack = v("contAttack"); u.contDecay = v("contDecay");
    u.contSustain = v("contSustain");

    // Choice index 0 = "Preset" -> -1
    p.waveLower = choice("waveLower") - 1;       // Saw/Rect/Both -> 0/1/2
    p.waveUpper = choice("waveUpper") - 1;
    p.sawFoot = choice("sawFoot") - 1;           // 8'/4' -> 0/1
    p.rectFoot = choice("rectFoot") - 1;         // 16'/8' -> 0/1
    { const int l = choice("lock"); p.lock = l == 0 ? -1 : (l == 1 ? 1 : 0); }
    { const int f = choice("finalDecay"); p.finalDecay = f == 0 ? -1 : (f == 1 ? 1 : 0); }

    p.fineTune = v("fineTune"); p.beat = v("beat"); p.bendRange = v("bendRange"); p.extGlide = v("extGlide");
    p.octBal[0] = v("octBal1"); p.octBal[1] = v("octBal2"); p.octBal[2] = v("octBal3");

    p.passMode = choice("passMode");
    p.resCf[0] = v("resCf1"); p.resCf[1] = v("resCf2"); p.resCf[2] = v("resCf3");
    p.resEmph[0] = v("resEmph1"); p.resEmph[1] = v("resEmph2"); p.resEmph[2] = v("resEmph3");
    p.resGain[0] = v("resGain1"); p.resGain[1] = v("resGain2"); p.resGain[2] = v("resGain3");
    p.resZone = choice("resZone"); p.resOn = on("resOn");

    p.vcfOn = on("vcfOn"); p.vcfKbZone = choice("vcfKbZone"); p.vcfSplit = on("vcfSplit"); p.singleTrig = on("singleTrig");
    p.gDirect = v("gDirect"); p.gMode = v("gMode"); p.gRes = v("gRes"); p.gVcf = v("gVcf"); p.master = v("master");
    p.gRing = v("gRing");

    p.cvVcf = v("cvVcf"); p.cvEmph = v("cvEmph"); p.cvRes = v("cvRes");
    p.cvSawPitch = v("cvSawPitch"); p.cvRectPitch = v("cvRectPitch"); p.cvPwm = v("cvPwm"); p.cvAmp = v("cvAmp");
    p.modSelfOsc = on("modSelfOsc"); p.modDrive = v("modDrive"); p.modFeedback = v("modFeedback");
    p.modRot = v("modRot"); p.modClock = v("modClock"); p.modSag = v("modSag");
    p.modRail = v("modRail"); p.modBleed = v("modBleed");
    for (int d = 0; d < poly::kNumDst; ++d) p.patch[d] = patch[d].load();
}

void PolyEmuProcessor::handleMidi(const juce::MidiMessage& m) {
    if (m.isNoteOn()) engine.noteOn(m.getNoteNumber(), m.getFloatVelocity());
    else if (m.isNoteOff()) engine.noteOff(m.getNoteNumber());
    else if (m.isPitchWheel()) engine.setPitchBend((m.getPitchWheelValue() - 8192) / 8192.f);
    else if (m.isSustainPedalOn()) engine.setSustain(true);
    else if (m.isSustainPedalOff()) engine.setSustain(false);
    else if (m.isController() && m.getControllerNumber() == 1) engine.setModWheel(m.getControllerValue() / 127.f);
    else if (m.isController() && m.getControllerNumber() == 11) engine.setSwell(m.getControllerValue() / 127.f);
    else if (m.isAllNotesOff() || m.isAllSoundOff()) engine.reset();
}

void PolyEmuProcessor::processBlock(juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi) {
    juce::ScopedNoDenormals noDenormals;
    learned.process(midi);
    keyboardState.processNextMidiBuffer(midi, 0, buffer.getNumSamples(), true);
    pullParams();
    const int n = buffer.getNumSamples();
    if (mono.getNumSamples() < n) mono.setSize(1, n, false, false, true);
    float* out = mono.getWritePointer(0);
    int pos = 0;
    for (const auto meta : midi) {
        const int at = juce::jlimit(0, n, meta.samplePosition);
        if (at > pos) { engine.process(out + pos, nullptr, at - pos); pos = at; }
        handleMidi(meta.getMessage());
    }
    if (pos < n) engine.process(out + pos, nullptr, n - pos);
    for (int ch = 0; ch < buffer.getNumChannels(); ++ch) buffer.copyFrom(ch, 0, mono, 0, 0, n);
}

juce::AudioProcessorEditor* PolyEmuProcessor::createEditor() { return new PolyEmuEditor(*this); }

void PolyEmuProcessor::getStateInformation(juce::MemoryBlock& destData) {
    auto state = apvts.copyState();
    juce::ValueTree cables("PATCH");
    for (int d = 0; d < poly::kNumDst; ++d)
        if (patch[d].load() >= 0) {
            juce::ValueTree c("CABLE");
            c.setProperty("in", poly::dstInfo(d).label, nullptr);
            c.setProperty("out", poly::srcInfo(patch[d].load()).label, nullptr);
            cables.appendChild(c, nullptr);
        }
    state.removeChild(state.getChildWithName("PATCH"), nullptr);
    state.appendChild(cables, nullptr);
    learned.save(state);
    if (auto xml = state.createXml()) copyXmlToBinary(*xml, destData);
}

void PolyEmuProcessor::setStateInformation(const void* data, int sizeInBytes) {
    auto xml = getXmlFromBinary(data, sizeInBytes);
    if (!xml || !xml->hasTagName(apvts.state.getType())) return;
    auto state = juce::ValueTree::fromXml(*xml);
    for (auto& p : patch) p.store(-1);
    // Cables are stored by jack name so the layout can grow without breaking old sessions.
    auto cables = state.getChildWithName("PATCH");
    for (auto c : cables) {
        const auto in = c.getProperty("in").toString(), out = c.getProperty("out").toString();
        int d = -1, s = -1;
        for (int i = 0; i < poly::kNumDst; ++i) if (in == poly::dstInfo(i).label) d = i;
        for (int i = 0; i < poly::kNumSrc; ++i) if (out == poly::srcInfo(i).label) s = i;
        if (d >= 0 && s >= 0) patch[d].store(s);
    }
    state.removeChild(cables, nullptr);
    learned.load(state);
    apvts.replaceState(state);
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new PolyEmuProcessor(); }
