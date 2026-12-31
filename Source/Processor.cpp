#include "Processor.h"
#include "Editor.h"
#include "BinaryData.h"
using namespace juce;

const char* const GlorpProcessor::IDS[glorp::NPARAM] = { "warp", "glorp", "goop", "stupid", "sub", "tabA", "tabB", "mix", "mode", "pos", "posB", "steps", "wobRate", "wobAmt",
    "dive", "diveTime", "detune", "swing", "retrig", "trick", "level", "click", "notes", "aRate", "aLen", "aAmt", "bRate", "bLen", "bAmt", "wRate", "wLen", "wAmt", "pRate", "pLen", "pAmt" };
static const int SPOTS[8] = { 2, 3, 4, 5, 6, 8, 12, 16 };
static CriticalSection& builder() { static CriticalSection c; return c; } // table building shares scratch space between instances

static AudioProcessorValueTreeState::ParameterLayout layout() {
    AudioProcessorValueTreeState::ParameterLayout l;
    const StringArray waves { "Organ", "Saw to square", "Throat", "Slime", "Harmonic steps", "Junk drawer", "Drawbar organ", "Your sound" };
    const StringArray sizes { "1/4", "1/8", "1/8 triplet", "1/16", "1/16 triplet", "1/32", "1/32 triplet", "1/64" };
    const StringArray speeds { "2 bars", "1 bar", "1/2", "1/4", "1/8", "1/8 triplet", "1/16", "1/16 triplet" };
    auto f = [&](const char* id, const char* n, float lo, float hi, float step, float d) { l.add(std::make_unique<AudioParameterFloat>(ParameterID { id, 1 }, n, NormalisableRange<float>(lo, hi, step), d)); };
    auto u = [&](const char* id, const char* n, float d) { f(id, n, 0, 1, 0.001f, d); };
    auto c = [&](const char* id, const char* n, const StringArray& o, int d) { l.add(std::make_unique<AudioParameterChoice>(ParameterID { id, 1 }, n, o, d)); };
    u("warp", "Warp", .3f); u("glorp", "Glorp", .08f); u("goop", "Goop", .28f); u("stupid", "Stupid", .04f); u("sub", "Sub", .85f); u("click", "Click and knock", .75f); u("level", "Volume", .8f);
    c("tabA", "Wave A", waves, 6); c("tabB", "Wave B", waves, 0); u("mix", "A to B", .2f); u("pos", "A start", 0); u("posB", "B start", 1); u("detune", "Detune", .15f);
    c("mode", "Warp type", { "Bend", "Sync", "FM", "Mirror", "Fold" }, 2); c("steps", "Wave spots", { "2", "3", "4", "5", "6", "8", "12", "16" }, 2);
    f("dive", "Pitch bend", -24, 24, 1, 5); u("diveTime", "Bend time", .2f); u("swing", "Swing", .5f);
    c("wobRate", "Wobble speed", speeds, 4); u("wobAmt", "Wobble depth", .55f); c("retrig", "Wobble on each note", { "Keeps rolling", "Restarts" }, 1); c("trick", "Wobble tricks", { "Steady", "New every note" }, 0);
    c("notes", "Pitch lane notes", { "Any", "8ves and 5ths", "Minor notes" }, 1);
    const char* LN[4][4] = { { "a", "Wave A lane", nullptr, nullptr }, { "b", "Wave B lane", nullptr, nullptr }, { "w", "Warp lane", nullptr, nullptr }, { "p", "Pitch lane", nullptr, nullptr } }; const int len[4] = { 7, 5, 16, 16 }; const float amt[4] = { 1, .7f, 0, 1 };
    for (int i = 0; i < 4; i++) { String k(LN[i][0]), n(LN[i][1]);
        l.add(std::make_unique<AudioParameterChoice>(ParameterID { k + "Rate", 1 }, n + " step", sizes, 3)); l.add(std::make_unique<AudioParameterInt>(ParameterID { k + "Len", 1 }, n + " length", 1, 16, len[i]));
        l.add(std::make_unique<AudioParameterFloat>(ParameterID { k + "Amt", 1 }, n + " depth", NormalisableRange<float>(0, 1, .001f), amt[i])); }
    return l;
}

GlorpProcessor::GlorpProcessor() : AudioProcessor(BusesProperties().withOutput("Output", AudioChannelSet::stereo(), true)), state(*this, nullptr, "GLORP", layout()), synth(new glorp::Synth) {
    for (int i = 0; i < glorp::NPARAM; i++) { raw[i] = state.getRawParameterValue(IDS[i]); jassert(raw[i]); }
    { const ScopedLock sl(builder()); zerostruct(synth->bars); synth->prepare(48000); }
    presets = JSON::parse(String::fromUTF8(BinaryData::presets_json, BinaryData::presets_jsonSize));
    loadPreset(0);
    FlacAudioFormat flac; readFood(flac.createReaderFor(new MemoryInputStream(BinaryData::demo_flac, (size_t) BinaryData::demo_flacSize, false), true)); foodName = "our synthetic test singer"; foodIsDemo = true; digest();
}
void GlorpProcessor::prepareToPlay(double sr, int) { const ScopedLock sl(builder()); synth->prepare(sr); }

float GlorpProcessor::valueOf(const char* id) const { return state.getRawParameterValue(id)->load(); }
void GlorpProcessor::setValue(const char* id, float v) {
    auto* p = state.getParameter(id); if (!p) return;
    if (String(id) == "steps") { int k = 0; for (int i = 0; i < 8; i++) if (std::abs(SPOTS[i] - v) < std::abs(SPOTS[k] - v)) k = i; v = (float) k; }
    p->setValueNotifyingHost(p->convertTo0to1(v));
}
void GlorpProcessor::sendPattern() { const SpinLock::ScopedLockType sl(patLock); incoming = pat; fresh = true; patternVersion++; }
void GlorpProcessor::sendBars() { { const ScopedLock sl(builder()); memcpy(synth->bars, pat.bars, sizeof pat.bars); synth->setBars(); } patternVersion++; }

StringArray GlorpProcessor::presetNames() const { StringArray s; for (auto& p : *presets.getArray()) s.add(p["name"].toString()); return s; }
void GlorpProcessor::apply(const var& p) {
    if (auto* o = p["v"].getDynamicObject()) for (auto& kv : o->getProperties()) setValue(kv.name.toString().toRawUTF8(), (float) (double) kv.value);
    static const char* K[4] = { "a", "b", "w", "p" };
    for (int i = 0; i < 16; i++) { pat.wob[i] = (float) (double) p["wob"][i]; for (int k = 0; k < 4; k++) { pat.lane[k][i] = (float) (double) p["lanes"][K[k]][i]; pat.move[k][i] = (float) (double) p["moves"][K[k]][i]; } }
    for (int b = 0; b < 4; b++) for (int i = 0; i < 9; i++) pat.bars[b][i] = (float) (double) p["bars"][b][i];
    sendPattern(); sendBars();
}
void GlorpProcessor::loadPreset(int i) { if (auto* a = presets.getArray()) if (isPositiveAndBelow(i, a->size())) { apply((*a)[i]); presetName = (*a)[i]["name"].toString(); } }

void GlorpProcessor::splat() {
    Random r; auto u = [&](float a, float b) { return a + (b - a) * r.nextFloat(); }; auto pick = [&](std::initializer_list<float> l) { return *(l.begin() + r.nextInt((int) l.size())); }; auto odds = [&](float p) { return r.nextFloat() < p; };
    auto s = [&](const char* id, float v) { setValue(id, v); };
    s("warp", u(.15f, .9f)); s("glorp", odds(.5f) ? u(0, .35f) : u(.3f, 1)); s("goop", u(0, .8f)); s("stupid", odds(.25f) ? u(.35f, 1) : u(0, .3f)); s("tabA", pick({ 0, 1, 2, 3, 4, 5, 6, 6, 7 })); s("tabB", pick({ 0, 1, 2, 3, 4, 5, 6, 7 }));
    s("mix", u(.1f, .6f)); s("mode", (float) r.nextInt(5)); s("pos", u(0, .4f)); s("posB", u(0, 1)); s("steps", pick({ 2, 3, 4, 4, 6, 8, 12, 16 })); s("click", odds(.6f) ? u(.2f, .9f) : 0); s("notes", pick({ 1, 1, 2 }));
    s("wobRate", pick({ 2, 3, 3, 4, 4, 5, 6 })); s("wobAmt", u(.5f, 1)); s("dive", pick({ 0, 0, 0, -12, -7, -5, 5, 7, 12 })); s("diveTime", u(.1f, .5f)); s("detune", u(0, .4f)); s("swing", u(.3f, .65f)); s("retrig", odds(.6f)); s("trick", odds(.25f)); s("sub", .85f);
    for (auto* k : { "aRate", "bRate", "wRate", "pRate" }) s(k, pick({ 1, 3, 3, 3, 4, 5 })); for (auto* k : { "aLen", "bLen", "wLen", "pLen" }) s(k, pick({ 16, 16, 16, 3, 5, 6, 7, 8, 11, 12, 13 }));
    s("aAmt", u(.5f, 1)); s("bAmt", u(.3f, 1)); s("wAmt", odds(.5f) ? u(.2f, .8f) : 0); s("pAmt", 1);
    int shape = r.nextInt(5); bool jumpy = odds(.5f);
    for (int i = 0; i < 16; i++) { const float pi = MathConstants<float>::pi; pat.wob[i] = shape == 0 ? 1 - i / 18.f : shape == 1 ? .5f - .5f * std::cos(i * pi / 8) : shape == 2 ? r.nextFloat() : shape == 3 ? (i % 4) / 3.f : std::sin(pi * (i + 1) / 17);
        pat.lane[0][i] = r.nextFloat(); pat.lane[1][i] = r.nextFloat(); pat.lane[2][i] = odds(.5f) ? 0 : r.nextFloat(); pat.lane[3][i] = jumpy ? pick({ .5f, .5f, .5f, .5f, 1, .79f, 0 }) : .5f;
        for (auto& m : pat.move) m[i] = odds(.32f) ? 1.f + r.nextInt(3) : 0.f; }
    for (auto& b : pat.bars) for (int i = 0; i < 9; i++) b[i] = i == 0 ? .9f : odds(.65f) ? r.nextFloat() : 0;
    sendPattern(); sendBars(); presetName = "Splat";
}

bool GlorpProcessor::readFood(AudioFormatReader* rd) {
    std::unique_ptr<AudioFormatReader> r(rd); if (!r || r->sampleRate < 4000) return false;
    int n = (int) jmin<int64>(r->lengthInSamples, (int64) (r->sampleRate * 20)), ch = jlimit(1, 2, (int) r->numChannels); if (n < 3000) return false;
    AudioBuffer<float> b(ch, n); if (!r->read(&b, 0, n, 0, true, ch > 1)) return false;
    food.resize((size_t) n); for (int i = 0; i < n; i++) food[(size_t) i] = ch > 1 ? .5f * (b.getSample(0, i) + b.getSample(1, i)) : b.getSample(0, i); foodRate = r->sampleRate; return true;
}
void GlorpProcessor::digest() { if (food.empty()) return; const ScopedLock sl(builder()); synth->eat(food.data(), (int) food.size(), foodRate, chewMouth); foodVersion++; }
bool GlorpProcessor::feed(const File& f) { AudioFormatManager m; m.registerBasicFormats(); if (!readFood(m.createReaderFor(f))) return false; foodName = f.getFileName(); foodIsDemo = false; digest(); return true; }
void GlorpProcessor::setChew(bool k) { if (k != chewMouth) { chewMouth = k; digest(); } }

void GlorpProcessor::processBlock(AudioBuffer<float>& buf, MidiBuffer& midi) {
    ScopedNoDenormals nd; const int n = buf.getNumSamples(); buf.clear(); if (n == 0 || getSampleRate() <= 0) return;
    { const SpinLock::ScopedTryLockType tl(patLock); if (tl.isLocked() && fresh) { memcpy(synth->wob, incoming.wob, sizeof incoming.wob); memcpy(synth->lane, incoming.lane, sizeof incoming.lane); memcpy(synth->move, incoming.move, sizeof incoming.move); fresh = false; } }
    for (int i = 0; i < glorp::NPARAM; i++) synth->p[i] = raw[i]->load(); synth->p[glorp::STEPS] = (float) SPOTS[jlimit(0, 7, (int) synth->p[glorp::STEPS])];
    keys.processNextMidiBuffer(midi, 0, n, true);
    double bpm = 132, beat = freeBeat; if (auto* ph = getPlayHead()) if (auto pos = ph->getPosition()) { if (auto b = pos->getBpm()) if (*b > 1) bpm = *b; if (pos->getIsPlaying()) if (auto q = pos->getPpqPosition()) beat = *q; }
    const double bps = bpm / 60 / getSampleRate(); float* L = buf.getWritePointer(0); if ((int) spareR.size() < 256) spareR.resize(256); float* R = buf.getNumChannels() > 1 ? buf.getWritePointer(1) : nullptr;
    auto run = [&](int a, int b) { while (a < b) { int k = jmin(b - a, 256); synth->render(L + a, R ? R + a : spareR.data(), k, beat + a * bps, bps); a += k; } };
    int at = 0;
    for (const auto m : midi) { int s = jlimit(at, n, m.samplePosition); run(at, s); at = s; auto msg = m.getMessage();
        if (msg.isNoteOn()) synth->noteOn(msg.getNoteNumber()); else if (msg.isNoteOff()) synth->noteOff(msg.getNoteNumber()); else if (msg.isAllNotesOff() || msg.isAllSoundOff()) synth->allOff(); else if (msg.isPitchWheel()) synth->bend12 = (float) (msg.getPitchWheelValue() - 8192) / 8192.f * 12; }
    run(at, n); if (!R) for (int i = 0; i < n; i++) (void) i; freeBeat = beat + n * bps; midi.clear();
}

static String pack(const float* p, int n) { StringArray a; for (int i = 0; i < n; i++) a.add(String(p[i], 4)); return a.joinIntoString(" "); }
static void unpack(const String& s, float* p, int n) { auto a = StringArray::fromTokens(s, " ", ""); if (a.size() == n) for (int i = 0; i < n; i++) { float v = a[i].getFloatValue(); p[i] = std::isfinite(v) ? jlimit(0.f, 3.f, v) : 0.f; } }
void GlorpProcessor::getStateInformation(MemoryBlock& mb) {
    ValueTree root("GLORPSTATE"); root.appendChild(state.copyState(), nullptr); root.setProperty("preset", presetName, nullptr); root.setProperty("chew", chewMouth, nullptr);
    root.setProperty("wob", pack(pat.wob, 16), nullptr); root.setProperty("lane", pack(pat.lane[0], 64), nullptr); root.setProperty("move", pack(pat.move[0], 64), nullptr); root.setProperty("bars", pack(pat.bars[0], 36), nullptr);
    if (!foodIsDemo && !food.empty()) { MemoryBlock pcm(food.size() * 2); auto* o = (int16*) pcm.getData(); for (size_t i = 0; i < food.size(); i++) o[i] = (int16) roundToInt(jlimit(-1.f, 1.f, food[i]) * 32767); root.setProperty("food", var(std::move(pcm)), nullptr); root.setProperty("foodRate", foodRate, nullptr); root.setProperty("foodName", foodName, nullptr); }
    MemoryOutputStream out(mb, false); { GZIPCompressorOutputStream z(out, 4); root.writeToStream(z); }
}
void GlorpProcessor::setStateInformation(const void* d, int n) {
    MemoryInputStream in(d, (size_t) n, false); GZIPDecompressorInputStream z(in); auto root = ValueTree::readFromStream(z); if (!root.hasType("GLORPSTATE")) return;
    auto s = root.getChildWithName(state.state.getType()); if (s.isValid()) state.replaceState(s.createCopy());
    unpack(root["wob"], pat.wob, 16); unpack(root["lane"], pat.lane[0], 64); unpack(root["move"], pat.move[0], 64); unpack(root["bars"], pat.bars[0], 36); presetName = root["preset"].toString(); chewMouth = root.getProperty("chew", true);
    if (auto* pcm = root["food"].getBinaryData()) { auto* i16 = (const int16*) pcm->getData(); size_t k = jmin<size_t>(pcm->getSize() / 2, 4000000); if (k > 2000) { food.resize(k); for (size_t i = 0; i < k; i++) food[i] = i16[i] / 32767.f; foodRate = jlimit(4000.0, 400000.0, (double) root["foodRate"]); foodName = root["foodName"].toString(); foodIsDemo = false; } }
    sendPattern(); sendBars(); digest();
}
AudioProcessorEditor* GlorpProcessor::createEditor() { return new GlorpEditor(*this); }
AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new GlorpProcessor(); }
