#include "PluginProcessor.h"
#include "PluginEditor.h"
using namespace kg;

static const std::vector<Def>& ownDefs() { static const char* const poly[] = { "original", "16 notes" }; static const char* const how[] = { "layer", "melt" }; static const char* const each[] = { "together", "every note" }; static const std::vector<Def> d = { { "master", "Volume", "Volume", 0, 100, 75, nullptr, 0 }, { "tune", "Master tune", "Tune", -100, 100, 0, nullptr, 0 }, { "poly", "Polyphony", "Notes", 0, 1, 0, poly, 2 }, { "hold_picture", "Keep picture", "Keep pic", 0, 1, 0, words::offOn, 2 }, { "fx_on", "Effects", "Effects", 0, 1, 1, words::offOn, 2 },
    { "vec_on", "Blend", "Blend", 0, 1, 0, words::offOn, 2 }, { "vec_how", "Blend kind", "Kind", 0, 1, 0, how, 2 }, { "vec_x", "Stick left-right", "Stick X", -kStick, kStick, 0, nullptr, 0 }, { "vec_y", "Stick down-up", "Stick Y", -kStick, kStick, 0, nullptr, 0 },
    { "vec_move", "Stick movement", "Movement", 0, 5, 0, kMoves, 6 }, { "vec_amount", "Movement amount", "Amount", 0, 127, 127, nullptr, 0 }, { "vec_speed", "Movement speed", "Speed", 0, 127, 64, nullptr, 0 }, { "vec_sync", "Movement length", "Sync", 0, 7, 0, words::sync, 8 }, { "vec_each", "Movement starts", "Starts", 0, 1, 1, each, 2 },
    { "vec_a", "Level of sound A", "A left", 0, 127, 127, nullptr, 0 }, { "vec_b", "Level of sound B", "B top", 0, 127, 127, nullptr, 0 }, { "vec_c", "Level of sound C", "C right", 0, 127, 127, nullptr, 0 }, { "vec_d", "Level of sound D", "D bottom", 0, 127, 127, nullptr, 0 }, { "vec_hold", "Blend hold: sounds ring while the key is down", "Hold", 0, 127, 95, nullptr, 0 } }; return d; }
static const std::vector<Def>& drumDefs() { static const std::vector<Def> d = { { "g", "Group", "Choke", 0, 1, 0, words::offOn, 2 }, { "o1", "Output 1", "Out 1", 0, 1, 1, words::offOn, 2 }, { "o2", "Output 2", "Out 2", 0, 1, 1, words::offOn, 2 }, { "b", "Bank", "Bank", 0, 3, 0, words::bank, 4 }, { "w", "Wave", "Wave", 1, kPresetWaves, 1, nullptr, 0 }, { "l", "Volume", "Volume", 0, 127, 127, nullptr, 0 }, { "t", "Fine", "Fine", -64, 63, 0, nullptr, 0 }, { "s", "Note shift", "Shift", -36, 36, 0, nullptr, 0 }, { "p", "Pan", "Pan", -32, 32, 0, nullptr, 0 } }; return d; }
const Def& KagamiProcessor::def(int i) { return i >= kDrumAt ? drumDefs()[(size_t) ((i - kDrumAt) % kDrum)] : i < kImageAt ? defs()[(size_t) i] : i < kOwnAt ? imageDefs()[(size_t) (i - kImageAt)] : ownDefs()[(size_t) (i - kOwnAt)]; }

static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    juce::AudioProcessorValueTreeState::ParameterLayout l;
    for (int i = 0; i < kFaders; ++i) { const Def& d = KagamiProcessor::def(i); auto a = juce::AudioParameterIntAttributes(); if (d.words) a = a.withStringFromValueFunction([&d](int v, int) { return juce::String(d.words[juce::jlimit(0, d.nWords - 1, v)]); }).withValueFromStringFunction([&d](const juce::String& s) { for (int k = 0; k < d.nWords; ++k) if (s.equalsIgnoreCase(d.words[k])) return k; return s.getIntValue(); });
        l.add(std::make_unique<juce::AudioParameterInt>(juce::ParameterID(d.id, 1), d.name, d.low, d.high, d.start, a)); }
    return l;
}
KagamiProcessor::KagamiProcessor() : AudioProcessor(BusesProperties().withOutput("Output 1", juce::AudioChannelSet::stereo(), true).withOutput("Output 2", juce::AudioChannelSet::stereo(), false)), apvts(*this, nullptr, "KAGAMI", layout()) {
    for (int i = 0; i < kFaders; ++i) { params[(size_t) i] = apvts.getParameter(def(i).id); raw[(size_t) i] = apvts.getRawParameterValue(def(i).id); }
    pics[0] = ownPicture(0); pics[1] = ownPicture(5); for (int k = 0; k < 4; ++k) { auto& r = rooms[(size_t) k]; r = std::make_unique<Room>(); r->e.painter = &r->im; r->im.corner = k; r->im.stick = &stick; } setCurrentProgram(0); prepareLearning(); Library::get()->buildAll();
}
// The audio side takes over what the message side has laid out; what was there before is freed on the message thread.
void KagamiProcessor::take() {
    std::swap(now, waiting); fresh = false; sounding = now.sel;
    for (int k = 0; k < 4; ++k) { auto& r = *rooms[(size_t) k]; r.e.bank = now.bank; r.e.userTuning = now.tunings; const Sound* s = now.cor[(size_t) k].get(); if (k == now.sel && now.live) { r.im.a = now.a; r.im.b = now.b; r.im.drawn = &now.path; r.e.prog.drum = now.drums; } else if (s) { r.im.a = s->a; r.im.b = s->b; r.im.drawn = &s->path; r.im.set = s->set; r.e.prog.drum = s->p.drum; std::copy(s->p.v.begin(), s->p.v.end(), r.e.prog.v.begin()); } else { r.im.a = r.im.b = nullptr; r.im.drawn = nullptr; } }
}
void KagamiProcessor::prepareToPlay(double rate, int block) {
    { const juce::SpinLock::ScopedLockType l(handover); if (fresh) take(); } readControls(); mix.setSize(4, juce::jmax(512, block)); for (auto& r : rooms) { r->im.reset(); r->e.prepare(rate); r->e.ensureWaves(); } keys.reset(); heavy = nextHeavy = -1; duck = 1; setLatencySamples(rooms[0]->e.latency());
}
void KagamiProcessor::readControls() {
    const auto at = [&](int i) { return juce::roundToInt(raw[(size_t) i]->load(std::memory_order_relaxed)); }; auto& me = *rooms[(size_t) now.sel];
    if (now.live) { for (int i = 0; i < kTotal; ++i) me.e.prog.v[(size_t) i] = (int16_t) at(i); for (int i = 0; i < kImage; ++i) me.im.set[(size_t) i] = at(kImageAt + i); }
    for (auto& r : rooms) { r->e.machine.volume = (float) at(Master) / 100; r->e.machine.tune = (float) at(Tune); r->e.machine.roomy = at(Polyphony) != 0; r->e.machine.effects = at(FxOn) != 0; }
    stick.on = at(BlendOn) != 0; stick.melting = at(BlendHow) != 0; stick.each = at(MoveEach) != 0; stick.move = at(MoveKind); stick.amount = (float) at(MoveAmount) / 127; stick.hold = (float) at(BlendHold) / 127; stick.path = &now.moves; for (int k = 0; k < 4; ++k) { stick.level[(size_t) k] = std::pow((float) at(LevelA + k) / 127, 2.f); stick.there[(size_t) k] = k == now.sel || now.cor[(size_t) k] != nullptr; }
    static const float bars[8] = { 1, .25f, .5f, 1, 2, 4, 8, 16 }; const int sync = at(MoveSync); stick.hz = sync ? me.im.bpm / 240 / bars[sync] : std::exp2((float) (at(MoveSpeed) - 64) / 16) / (stick.move >= 4 ? 4.f : juce::jmax(.05f, now.seconds));
    // a fader or the host moves the stick only when it changes, so a joystick on MIDI controllers 16 and 17 is not fought over
    const float x = (float) at(StickX) / kStick, y = (float) at(StickY) / kStick; if (!juce::exactlyEqual(x, lastX)) liveX = lastX = x; if (!juce::exactlyEqual(y, lastY)) liveY = lastY = y; stick.x = liveX; stick.y = liveY;
    if (stick.on != wasOn) { wasOn = stick.on; for (int k = 0; k < 4; ++k) if (k != now.sel) { rooms[(size_t) k]->e.allOff(true); rooms[(size_t) k]->im.reset(); } heavy = nextHeavy = -1; duck = 1; }
}
void KagamiProcessor::midi(const juce::MidiMessage& m) {
    const auto all = [&](auto f) { for (auto& r : rooms) f(r->e); };
    if (learn.take(m)) return;
    if (m.isNoteOn()) { for (int k = 0; k < 4; ++k) if (k == now.sel || (stick.on && !stick.melting && stick.there[(size_t) k])) rooms[(size_t) k]->e.noteOn(m.getNoteNumber(), m.getVelocity()); } else if (m.isNoteOff()) all([&](Engine& e) { e.noteOff(m.getNoteNumber()); });
    else if (m.isPitchWheel()) { bendNow = (float) (m.getPitchWheelValue() - 8192) / (m.getPitchWheelValue() > 8192 ? 8191.f : 8192.f); all([&](Engine& e) { e.bend = bendNow; }); }
    else if (m.isAllSoundOff()) all([](Engine& e) { e.allOff(true); }); else if (m.isAllNotesOff()) all([](Engine& e) { e.allOff(false); }); else if (m.isResetAllControllers()) { all([](Engine& e) { e.resetControls(); }); wheel = 0; }
    else if (m.isController()) { const int c = m.getControllerNumber(); const float v = (float) m.getControllerValue() / 127; if (stick.on && (c == 16 || c == 17)) { const float z = juce::jlimit(-1.f, 1.f, (float) (m.getControllerValue() - 64) / 63); (c == 16 ? liveX : liveY) = z; stick.x = liveX; stick.y = liveY; stickCame = true; triggerAsyncUpdate(); return; } all([&](Engine& e) { if (c == 64) e.setPedal(v >= .5f); e.control(c, v); }); if (c == 1) wheel = v; }
    else if (m.isChannelPressure()) all([&](Engine& e) { e.touch = (float) m.getChannelPressureValue() / 127; }); else if (m.isAftertouch()) all([&](Engine& e) { e.setPoly(m.getNoteNumber(), (float) m.getAfterTouchValue() / 127); });
    else if (m.isProgramChange()) { wanted = m.getProgramChangeNumber(); triggerAsyncUpdate(); }
    else if (m.isSysEx() && !dumped.load()) { dump.replaceAll(m.getRawData(), (size_t) m.getRawDataSize()); dumped = true; triggerAsyncUpdate(); }
}
void KagamiProcessor::handleAsyncUpdate() {
    if (stickCame.exchange(false)) { takeStick(); for (int i : { (int) StickX, (int) StickY }) { const int v = juce::roundToInt((i == StickX ? liveX : liveY).load() * kStick); if (v != get(i)) set(i, v); } }
    if (const int w = wanted.exchange(-1); w >= 0 && w < getNumPrograms()) choose(w);
    if (dumped.load()) { const auto r = readAny((const uint8_t*) dump.getData(), dump.getSize()); dumped = false; if (!r.voices.empty()) { { const juce::ScopedLock l(files); if (mine.size() >= 512) mine.erase(mine.begin()); auto p = r.voices[0]; p.group = "Received"; mine.push_back(p); } choose(total() - 1); } }
}
// Writes the melted voice for where the stick is now, and says which sound should lead.
int KagamiProcessor::place() {
    auto& me = *rooms[(size_t) now.sel];
    // the live faders are one of the four; they are read afresh each time because the mixture is written over them
    Sound& live = liveSound; const Sound* s[4]; for (int k = 0; k < 4; ++k) s[k] = now.cor[(size_t) k].get(); if (now.live) { for (int i = 0; i < kTotal; ++i) live.p.v[(size_t) i] = (int16_t) juce::roundToInt(raw[(size_t) i]->load(std::memory_order_relaxed)); for (int i = 0; i < kImage; ++i) live.set[(size_t) i] = juce::roundToInt(raw[(size_t) (kImageAt + i)]->load(std::memory_order_relaxed)); s[now.sel] = &live; }
    const int lead = me.e.newest(); float x, y, w[4]; stick.where(stick.each && lead >= 0 ? me.im.travelled[(size_t) lead] : stick.each ? 0 : stick.shared, x, y); std::array<bool, 4> there; for (size_t k = 0; k < 4; ++k) there[k] = s[k] != nullptr; Stick::weigh(x, y, there, w); if (lead < 0) { me.im.stickX[0] = x; me.im.stickY[0] = y; }
    const int want = heaviest(s, w, heavy); if (heavy < 0) heavy = want; if (heavy < 0) return want;
    melt(s, w, heavy, me.e.prog.v.data(), me.im.set); me.e.prog.drum = heavy == now.sel && now.live ? now.drums : s[heavy]->p.drum; auto& lens = me.im.lens; lens.mixed = true; for (size_t k = 0; k < 4; ++k) { lens.weight[k] = w[k]; lens.four[k] = k == (size_t) now.sel && now.live ? now.a.get() : s[k] ? s[k]->a.get() : nullptr; } if (!me.im.a) for (size_t k = 0; k < 4; ++k) if (!me.im.a && s[k]) me.im.a = s[k]->a;
    return want;
}
// One stretch of sound: a single voice, four layered ones, or one voice melted from four.
void KagamiProcessor::sound(float* const* out, int n, bool two) {
    auto& me = *rooms[(size_t) now.sel]; const int ch = two ? 4 : 2; if (!stick.on) { me.im.lens.mixed = false; me.e.process(out[0], out[1], n, two ? out[2] : nullptr, two ? out[3] : nullptr); return; }
    const double rate = getSampleRate() > 0 ? getSampleRate() : 48000;
    for (int at = 0; at < n;) {
        const int len = juce::jmin(128, n - at); float* o[4]; for (int c = 0; c < ch; ++c) o[c] = out[c] + at; stick.shared += (float) len / (float) rate * stick.hz; if (stick.shared > 4096) stick.shared -= 4096;
        if (!stick.melting) {
            for (int c = 0; c < ch; ++c) juce::FloatVectorOperations::clear(o[c], len); me.im.lens.mixed = false;
            for (int k = 0; k < 4; ++k) if (stick.there[(size_t) k]) { auto& r = *rooms[(size_t) k]; r.im.lens.mixed = false; r.im.bpm = me.im.bpm; auto* const* m = mix.getArrayOfWritePointers(); r.e.process(m[0], m[1], len, two ? m[2] : nullptr, two ? m[3] : nullptr); for (int c = 0; c < ch; ++c) juce::FloatVectorOperations::add(o[c], m[c], len); }
        } else {
            const int want = place();
            // waves and wiring change over in a short dip, everything else glides
            const float from = duck; if (want != heavy) { duck = juce::jmax(0.f, duck - .5f); } else duck = juce::jmin(1.f, duck + .25f);
            if (heavy >= 0) { float g = 0; for (size_t k = 0; k < 4; ++k) g += me.im.lens.weight[k] * stick.level[k];
                me.e.process(o[0], o[1], len, two ? o[2] : nullptr, two ? o[3] : nullptr); for (int c = 0; c < ch; ++c) juce::FloatVectorOperations::multiply(o[c], g, len); if (from < 1 || duck < 1) for (int c = 0; c < ch; ++c) for (int i = 0; i < len; ++i) o[c][i] *= from + (duck - from) * (float) (i + 1) / (float) len; } else for (int c = 0; c < ch; ++c) juce::FloatVectorOperations::clear(o[c], len);
            if (want != heavy && duck <= 0) heavy = want;
        }
        at += len;
    }
}
void KagamiProcessor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& in) {
    juce::ScopedNoDenormals nd; const int n = b.getNumSamples(); { const juce::SpinLock::ScopedTryLockType l(handover); if (l.isLocked() && fresh) take(); } readControls(); if (stick.on && stick.melting) place(); auto& me = *rooms[(size_t) now.sel];
    if (auto* h = getPlayHead()) if (const auto p = h->getPosition()) if (const auto t = p->getBpm()) for (auto& r : rooms) r->im.bpm = (float) juce::jlimit(20., 400., *t);
    keys.processNextMidiBuffer(in, 0, n, true); if (wheelMoved.exchange(false)) for (auto& r : rooms) r->e.control(1, wheel); if (bendMoved.exchange(false)) for (auto& r : rooms) r->e.bend = bendNow;
    const bool two = b.getNumChannels() >= 4; int at = 0; const auto run = [&](int to) { if (to > at) { float* o[4] { b.getWritePointer(0) + at, b.getWritePointer(1) + at, two ? b.getWritePointer(2) + at : nullptr, two ? b.getWritePointer(3) + at : nullptr }; sound(o, to - at, two); } at = juce::jmax(at, to); };
    for (const auto e : in) { run(juce::jlimit(at, n, e.samplePosition)); midi(e.getMessage()); } run(n); in.clear();
    voicesOn = me.e.active(); const int el = juce::jlimit(0, 3, element); for (int o = 0; o < 6; ++o) meters[o] = me.e.opMeter(el, o); int s = scopeAt; for (int i = 0; i < n; i += 4) { scope[(size_t) s] = .5f * (b.getSample(0, i) + b.getSample(1, i)); s = (s + 1) & 2047; } scopeAt = s;
}

// ---- faders ----
int KagamiProcessor::get(int i) const { if (i >= kDrumAt) { const int k = i - kDrumAt; return drums[(size_t) (k / kDrum)][(size_t) (k % kDrum)]; } return juce::roundToInt(raw[(size_t) i]->load()); }
void KagamiProcessor::gesture(int i, bool begin) { if (auto* p = param(i)) { if (begin) p->beginChangeGesture(); else p->endChangeGesture(); } }
void KagamiProcessor::drag(int i, int v) {
    const Def& d = def(i); v = juce::jlimit(d.low, d.high, v); if (i >= kDrumAt) { const int k = i - kDrumAt; drums[(size_t) (k / kDrum)][(size_t) (k % kDrum)] = (int16_t) v; if (k % kDrum == DrWave || k % kDrum == DrBank) Library::get()->ensure(drums[(size_t) (k / kDrum)][DrWave]); hand(); ++changes; return; }
    if (auto* p = param(i)) p->setValueNotifyingHost(p->convertTo0to1((float) v));
}
void KagamiProcessor::set(int i, int v) { gesture(i, true); drag(i, v); gesture(i, false); }
void KagamiProcessor::pickFx(int f, int type) { set(f, type); const auto d = fxDefaults(type); for (int k = 0; k < 10; ++k) set(f + 1 + k, d[(size_t) k]); }
static bool opField(int i, int& e, int& o, int& f) { if (i < kCommon || i >= kTotal) return false; e = (i - kCommon) / kElement; f = (i - kCommon) % kElement - kElementOnly; if (f < 0) return false; o = f / kOperator; f %= kOperator; return true; }
juce::String KagamiProcessor::label(int i) const { for (int u : { (int) Fx1P1, (int) Fx2P1 }) if (i >= u && i < u + 10) return fxTypes()[(size_t) get(u - 1)].p[(size_t) (i - u)].name; return def(i).label; }
juce::String KagamiProcessor::fullName(int i) const { if (i >= kDrumAt) { const int k = (i - kDrumAt) / kDrum; return "Key " + juce::MidiMessage::getMidiNoteName(k + kDrumLow, true, true, 3) + " " + def(i).name; } if ((i >= Fx1P1 && i < Fx1P1 + 10) || (i >= Fx2P1 && i < Fx2P1 + 10)) return juce::String(i < Fx2P1 ? "Effect 1 " : "Effect 2 ") + label(i); return def(i).name; }
static juce::String waveName(const KagamiProcessor& p, int bank, int no) { if (bank == 0) return juce::String(kWaveNames[juce::jlimit(1, kPresetWaves, no) - 1]); if (bank == 2) return "AFM"; const auto& w = p.waves(); const auto* a = bank == 1 ? w.card.data() : w.yours.data(); return no >= 1 && no <= 64 && a[no - 1] ? juce::String(a[no - 1]->name) : "empty"; }
static juce::String ctlName(int d) { static const std::map<int, const char*> n = { { 0, "none" }, { 1, "wheel" }, { 2, "breath" }, { 4, "foot" }, { 7, "volume" }, { 11, "express" }, { 64, "sustain" }, { 121, "touch" }, { 122, "velocity" }, { 123, "key" }, { 124, "LFO" } }; const auto i = n.find(d); return i == n.end() ? "CC " + juce::String(d) : juce::String(i->second); }
juce::String KagamiProcessor::text(int i, int v) const {
    const Def& d = def(i); if (d.words) return d.words[juce::jlimit(0, d.nWords - 1, v)]; const auto note = [](int n) { return juce::MidiMessage::getMidiNoteName(n, true, true, 3); }; const juce::String sign = d.low < 0 && v > 0 ? "+" + juce::String(v) : juce::String(v);
    if (i >= kDrumAt) return (i - kDrumAt) % kDrum == DrWave ? waveName(*this, get(i - DrWave + DrBank), v) : sign;
    for (int u : { (int) Fx1P1, (int) Fx2P1 }) if (i >= u && i < u + 10) return fxText(get(u - 1), i - u, (float) v); if (i == Fx1Type || i == Fx2Type) return fxTypes()[(size_t) v].name; if (i == Tuning) return tuningName(v);
    for (int c : { (int) PmDev, (int) AmDev, (int) FmDev, (int) PanLfoDev, (int) PanBiasDev, (int) CutDev, (int) EgDev, (int) VolDev, (int) Ctl1Dev, (int) Ctl2Dev }) if (i == c) return ctlName(v); if (i == Ctl1Par || i == Ctl2Par) return v == 0 ? "off" : v <= 10 ? "1: " + label(Fx1P1 + v - 1) : v <= 20 ? "2: " + label(Fx2P1 + v - 11) : juce::String(std::array<const char*, 7> { "1: level 1", "1: level 2", "2: level 1", "2: level 2", "2: mix", "wet", "wet 2" }[(size_t) (v - 21)]);
    if (i == TouchSplit) return note(v); if (i == Master) return juce::String(v); if (i == Tune) return sign + " ct"; if (i == StickX || i == StickY) return (v > 0 ? "+" : "") + juce::String((float) v / 10, 1);
    int e = 0, o = 0, f = 0; if (opField(i, e, o, f)) { if (f >= B1 && f <= B4) return note(v); if (f == Coarse || f == Fine) { const int q = opAt(e, o), c = f == Coarse ? v : get(q + Coarse), z = f == Fine ? v : get(q + Fine); if (get(q + Fixed)) { const float h = fixedHz(c, z); return h >= 1000 ? juce::String(h / 1000, 2) + "k" : juce::String(h, h < 100 ? 2 : 1); } return juce::String(ratioOf(c, z), 2); } return sign; }
    if (i >= kCommon && i < kTotal) { f = (i - kCommon) % kElement; const int b = i - f; if (f == WaveNo) return waveName(*this, get(b + WaveBank), v); if (f == Algo) return v ? juce::String(v) : "free"; if (f == NoteLow || f == NoteHigh || f == WaveNote || (f >= AmpB1 && f <= AmpB4) || (f >= F1B1 && f <= F1B4) || (f >= F1B1 + kFilterSize && f <= F1B4 + kFilterSize)) return note(v); if (f == LfoSpeed) return juce::String(lfoHz(v), v < 54 ? 2 : 1); }
    return sign;
}

// ---- voices ----
static bool personal(int i) { return i >= kImageAt; }
void KagamiProcessor::apply(const Program& p) { { const juce::ScopedLock l(files); drums = p.drum; name = p.name; } for (int i = 0; i < kTotal; ++i) { auto* q = params[(size_t) i]; const float x = q->convertTo0to1((float) p.v[(size_t) i]); if (!juce::approximatelyEqual(x, q->getValue())) q->setValueNotifyingHost(x); } for (int e = 0; e < 4; ++e) if (p.e(e, WaveBank) == 0) Library::get()->ensure(p.e(e, WaveNo)); if (p.c(Mode) == 10) for (auto& d : p.drum) if (d[DrBank] == 0) Library::get()->ensure(d[DrWave]); hand(); ++changes; juce::ignoreUnused(personal); }
void KagamiProcessor::applyScene(int s) {
    if (get(HoldPicture)) return; ImageSettings v = imageStart(); const auto put = [&](int i, int x) { auto* q = params[(size_t) (kImageAt + i)]; const float y = q->convertTo0to1((float) x); if (!juce::approximatelyEqual(y, q->getValue())) q->setValueNotifyingHost(y); };
    if (s < 0) { put(ImOn, 0); return; } const Scene& z = scenes()[(size_t) s]; v[ImOn] = 1; for (auto& x : z.set) v[(size_t) x.first] = x.second; for (int i = 0; i < kImage; ++i) put(i, v[(size_t) i]); setPicture(0, ownPicture(z.a)); setPicture(1, ownPicture(z.b));
}
void KagamiProcessor::setCurrentProgram(int n) { if (!juce::isPositiveAndBelow(n, getNumPrograms())) return; program = n; own = -1; apply(programs()[(size_t) n]); applyScene(sceneOf(n)); }
void KagamiProcessor::choose(int i) { if (i < 0 || i >= total()) return; if (i < getNumPrograms()) { setCurrentProgram(i); updateHostDisplay(ChangeDetails().withProgramChanged(true)); } else { own = i - getNumPrograms(); apply(at(i)); applyScene(-1); updateHostDisplay(ChangeDetails().withNonParameterStateChanged(true)); } }
Program KagamiProcessor::current() const { Program p; for (int i = 0; i < kTotal; ++i) p.v[(size_t) i] = (int16_t) get(i); p.drum = drums; p.name = name.toStdString(); return p; }
bool KagamiProcessor::saveVoice(const juce::File& f) const { const auto b = writeVoice(current(), 0); return f.replaceWithData(b.data(), b.size()); }

// ---- files ----
void KagamiProcessor::hand() { Hand h; h.cor = cor; h.sel = sel; h.live = !settling; h.moves = moves; h.seconds = moveSeconds; h.bank = bank; h.a = pics[0]; h.b = pics[1]; h.path = drawn; h.drums = drums; h.tunings = tunings; { const juce::SpinLock::ScopedLockType l(handover); std::swap(waiting, h); fresh = true; } }
int KagamiProcessor::nextFree() const { for (int i = 0; i < kUserWaves; ++i) if (!bank->yours[(size_t) i]) return i; return kUserWaves - 1; }
static bool isPicture(const juce::File& f) { return f.hasFileExtension("png;jpg;jpeg;gif;jfif"); } static bool isSound(const juce::File& f) { return f.hasFileExtension("wav;aif;aiff;flac;ogg;mp3;bwf"); }
KagamiProcessor::Report KagamiProcessor::load(const juce::Array<juce::File>& all, int side) {
    juce::Array<juce::File> sounds; Report r { false, "Nothing to load" }; for (auto& f : all) { if (isPicture(f)) { r = loadPicture(f, side); side = 1; } else if (isSound(f)) sounds.add(f); else r = loadData(f); } if (!sounds.isEmpty()) r = loadSamples(sounds); return r;
}
KagamiProcessor::Report KagamiProcessor::loadPicture(const juce::File& f, int side) {
    if (f.getSize() > 200 << 20) return { false, "That picture is too large" }; auto img = juce::ImageFileFormat::loadFrom(f); if (!img.isValid()) return { false, "Not a PNG, JPEG or GIF picture" };
    // the whole picture, squeezed into the canvas; averaged down in steps so that nothing sparkles
    img = img.convertedToFormat(juce::Image::RGB); while (img.getWidth() > 2 * kPicW || img.getHeight() > 2 * kPicH) img = img.rescaled(juce::jmax(kPicW, img.getWidth() / 2), juce::jmax(kPicH, img.getHeight() / 2), juce::Graphics::mediumResamplingQuality); img = img.rescaled(kPicW, kPicH, juce::Graphics::highResamplingQuality);
    auto p = std::make_shared<Picture>(); p->name = f.getFileNameWithoutExtension().toStdString(); juce::Image::BitmapData d(img, juce::Image::BitmapData::readOnly); for (int y = 0; y < kPicH; ++y) for (int x = 0; x < kPicW; ++x) { const auto c = d.getPixelColour(x, y); auto* q = p->px(x, y); q[0] = c.getRed(); q[1] = c.getGreen(); q[2] = c.getBlue(); }
    setPicture(side, p); if (!get(kImageAt + ImOn)) set(kImageAt + ImOn, 1); grown = 0; return { true, "Picture " + juce::String(side ? "B" : "A") + ": " + f.getFileNameWithoutExtension() };
}
KagamiProcessor::Report KagamiProcessor::loadSamples(const juce::Array<juce::File>& all) {
    juce::AudioFormatManager m; m.registerBasicFormats(); struct One { std::shared_ptr<Sample> s; int root; juce::String name; }; std::vector<One> got; bool rooted = true;
    for (auto& f : all) {
        std::unique_ptr<juce::AudioFormatReader> r(m.createReaderFor(f)); if (!r || r->lengthInSamples < 32) continue; const int n = (int) juce::jmin((juce::int64) (r->sampleRate * 60), r->lengthInSamples), ch = (int) juce::jmin(2u, r->numChannels); juce::AudioBuffer<float> b(juce::jmax(1, ch), n); r->read(&b, 0, n, 0, true, true); if (ch > 1) { b.applyGain(.5f); b.addFrom(0, 0, b, 1, 0, n); }
        auto s = std::make_shared<Sample>(); s->rate = (float) r->sampleRate; s->d.resize((size_t) n); for (int i = 0; i < n; ++i) s->d[(size_t) i] = (int16_t) juce::roundToInt(juce::jlimit(-1.f, 1.f, b.getSample(0, i)) * 32767); s->end = n;
        const auto& v = r->metadataValues; int root = v.getValue("MidiUnityNote", v.getValue("RootNote", "-1")).getIntValue(); if (!juce::isPositiveAndBelow(root, 128) || (root == 0 && all.size() == 1)) root = -1; if (root < 0) rooted = false; s->key = root < 0 ? 60.f : (float) root; if (v.getValue("NumSampleLoops", "0").getIntValue() > 0) { const int a = v.getValue("Loop0Start", "0").getIntValue(), z = v.getValue("Loop0End", "0").getIntValue(); if (z > a + 8 && z < n) { s->mode = 1; s->loopA = a; s->end = z + 1; } } got.push_back({ s, root, f.getFileNameWithoutExtension() });
    }
    if (got.empty()) return { false, "Not a sound file this plugin can read" }; auto nb = std::make_shared<Bank>(*bank); int first = -1; juce::String what;
    if (rooted && got.size() > 1) {                                  // several samples that know their keys become one multisample
        std::sort(got.begin(), got.end(), [](auto& a, auto& b) { return a.root < b.root; }); auto w = std::make_shared<Wave>(); w->name = got[0].name.substring(0, 10).toStdString(); for (auto& g : got) w->s.push_back(g.s); for (int k = 0; k < 128; ++k) { int best = 0; for (int i = 1; i < (int) got.size(); ++i) if (std::abs(got[(size_t) i].root - k) < std::abs(got[(size_t) best].root - k)) best = i; w->map[(size_t) k] = (int16_t) best; } first = nextFree(); nb->yours[(size_t) first] = w; what = juce::String((int) got.size()) + " samples across the keys";
    } else for (auto& g : got) { int slot = 0; while (slot < kUserWaves - 1 && nb->yours[(size_t) slot]) ++slot; auto w = std::make_shared<Wave>(); w->name = g.name.substring(0, 16).toStdString(); w->s.push_back(g.s); w->map.fill(0); nb->yours[(size_t) slot] = w; if (first < 0) first = slot; what = g.name; }
    { const juce::ScopedLock l(files); bank = nb; } rebuildBankBlob(); hand(); ++changes;
    // play it in the element that is on show; in an FM element it goes into the operators
    const int mode = get(Mode); if (mode == 10) return { true, what + ": your wave " + juce::String(first + 1) }; const int e = juce::jmin(element, juce::jmax(0, modeInfo(mode).elements - 1)), b = elementAt(e); set(b + WaveBank, 3); set(b + WaveNo, first + 1); if (get(b + AmpR4) == 0 && get(b + AmpRR) == 63) set(b + AmpRR, 45);
    juce::String where = "Element " + juce::String(e + 1) + ": " + what; if (modeInfo(mode).afm[e] && mode != 8 && mode != 9) { const auto rt = routeOf(current(), e); bool taps = false; for (int o = 0; o < 6; ++o) taps |= rt.in0[o] == 2 || rt.in1[o] == 2; if (!taps) { const auto w = wiringOf(rt); for (int o = 0; o < 6; ++o) if (w.carrier[o]) { const bool second = rt.in0[o] != 0; if (second && rt.in1[o]) continue; set(opAt(e, o) + (second ? In2 : In1), 2); set(opAt(e, o) + (second ? Gain2 : Gain1), 6); } } where += " into FM"; } return { true, where };
}
KagamiProcessor::Report KagamiProcessor::loadData(const juce::File& f) {
    juce::MemoryBlock d; if (f.getSize() > 64 << 20 || !f.loadFileAsData(d) || d.getSize() < 16) return { false, "File not readable" }; const auto r = readAny((const uint8_t*) d.getData(), d.getSize()); if (r.empty()) return { false, "No SY77, SY99 or sample data in there" }; juce::String t;
    if (!r.waves.empty()) { auto nb = std::make_shared<Bank>(*bank); if (r.card) { nb->card.fill({}); for (size_t i = 0; i < juce::jmin(r.waves.size(), nb->card.size()); ++i) nb->card[i] = r.waves[i]; nb->cardName = r.waveSet; t = "Wave card " + juce::String(r.waveSet) + ": " + juce::String((int) r.waves.size()) + " waves"; } else { for (auto& w : r.waves) { int s = 0; while (s < kUserWaves - 1 && nb->yours[(size_t) s]) ++s; nb->yours[(size_t) s] = w; } t = juce::String(r.kind) + ": " + juce::String((int) r.waves.size()) + (r.waves.size() == 1 ? " wave" : " waves"); } { const juce::ScopedLock l(files); bank = nb; } rebuildBankBlob(); hand(); ++changes; }
    if (!r.tunings.empty()) { for (size_t i = 0; i < juce::jmin<size_t>(2, r.tunings.size()); ++i) tunings[i] = r.tunings[i]; hand(); if (t.isEmpty()) t = "Tunings loaded"; }
    if (!r.voices.empty()) { { const juce::ScopedLock l(files); mine = r.voices; if (mine.size() > 512) mine.resize(512); for (auto& p : mine) p.group = "Your file"; } choose(getNumPrograms()); t = juce::String(r.kind) + ": " + juce::String((int) mine.size()) + (mine.size() == 1 ? " voice" : " voices"); }
    return { true, t };
}
void KagamiProcessor::clearWaves(bool card) { auto nb = std::make_shared<Bank>(*bank); if (card) { nb->card.fill({}); nb->cardName.clear(); } else nb->yours.fill({}); { const juce::ScopedLock l(files); bank = nb; } rebuildBankBlob(); hand(); ++changes; }

// ---- pictures ----
void KagamiProcessor::setPicture(int side, PicturePtr p) { { const juce::ScopedLock l(files); pics[side] = std::move(p); } hand(); ++changes; }
void KagamiProcessor::setPath(std::vector<PathPoint> p) { { const juce::ScopedLock l(files); drawn = std::move(p); } hand(); }
void KagamiProcessor::growVoice(int side, int variation, bool two) { if (!pics[side]) return; const int keep = get(Volume); juce::ignoreUnused(keep); apply(kg::grown(*pics[side], variation, two)); updateHostDisplay(ChangeDetails().withNonParameterStateChanged(true)); }

// ---- the song ----
juce::MemoryBlock KagamiProcessor::squeeze(const juce::MemoryBlock& b) { juce::MemoryOutputStream o; { juce::GZIPCompressorOutputStream z(o, 6); z.write(b.getData(), b.getSize()); } return o.getMemoryBlock(); }
juce::MemoryBlock KagamiProcessor::unsqueeze(const juce::MemoryBlock& b) { juce::MemoryInputStream i(b, false); juce::GZIPDecompressorInputStream z(i); juce::MemoryBlock o; juce::HeapBlock<char> t(65536); for (;;) { const int n = z.read(t, 65536); if (n <= 0 || o.getSize() > (size_t) 256 << 20) break; o.append(t, (size_t) n); } return o; }
void KagamiProcessor::rebuildBankBlob() {
    juce::MemoryOutputStream o; const auto wave = [&](const WavePtr& w) { o.writeBool(w != nullptr); if (!w) return; o.writeString(w->name); o.writeInt((int) w->s.size()); for (int16_t k : w->map) o.writeShort(k); for (auto& s : w->s) { o.writeInt(s ? (int) s->d.size() : 0); if (!s) continue; o.writeFloat(s->rate); o.writeFloat(s->key); o.writeFloat(s->gain); o.writeInt(s->start); o.writeInt(s->end); o.writeInt(s->loopA); o.writeByte((char) s->mode); int16_t last = 0; for (int16_t v : s->d) { o.writeShort((short) (int16_t) (uint16_t) (v - last)); last = v; } } };
    for (auto& w : bank->yours) wave(w); for (auto& w : bank->card) wave(w); o.writeString(bank->cardName); const auto b = squeeze(o.getMemoryBlock()); const juce::ScopedLock l(files); bankBlob = b;
}
static std::shared_ptr<Bank> readBank(const juce::MemoryBlock& b) {
    auto r = std::make_shared<Bank>(); juce::MemoryInputStream i(b, false); const auto wave = [&]() -> WavePtr { if (!i.readBool()) return {}; auto w = std::make_shared<Wave>(); w->name = i.readString().toStdString(); const int n = juce::jlimit(0, 128, i.readInt()); for (auto& k : w->map) k = i.readShort(); for (int k = 0; k < n; ++k) { const int len = i.readInt(); if (len <= 0 || i.getNumBytesRemaining() < (juce::int64) len * 2) { w->s.push_back(nullptr); continue; } auto s = std::make_shared<Sample>(); s->rate = juce::jlimit(1000.f, 200000.f, i.readFloat()); s->key = i.readFloat(); s->gain = i.readFloat(); s->start = i.readInt(); s->end = juce::jlimit(0, len, i.readInt()); s->loopA = juce::jlimit(0, juce::jmax(0, s->end - 1), i.readInt()); s->mode = (uint8_t) i.readByte(); s->d.resize((size_t) len); int16_t last = 0; for (auto& v : s->d) v = last = (int16_t) (uint16_t) (last + i.readShort()); w->s.push_back(s); } return w; };
    for (auto& w : r->yours) w = wave(); for (auto& w : r->card) w = wave(); r->cardName = i.readString().toStdString(); return r;
}
static void writeProgram(juce::OutputStream& o, const Program& p) { o.writeString(p.name); o.writeString(p.group); for (int16_t v : p.v) o.writeShort(v); for (auto& d : p.drum) for (int16_t v : d) o.writeShort(v); }
static Program readProgram(juce::InputStream& i) { Program p; p.name = i.readString().toStdString(); p.group = i.readString().toStdString(); for (size_t k = 0; k < p.v.size(); ++k) p.v[k] = (int16_t) juce::jlimit(defs()[k].low, defs()[k].high, (int) i.readShort()); for (auto& d : p.drum) for (int k = 0; k < kDrum; ++k) { const Def& q = drumDefs()[(size_t) k]; d[(size_t) k] = (int16_t) juce::jlimit(q.low, q.high, (int) i.readShort()); } return p; }
static juce::MemoryBlock pictureBlob(const Picture& p) { juce::MemoryOutputStream o; o.writeString(p.name); o.write(p.d.data(), p.d.size()); return o.getMemoryBlock(); }
static PicturePtr blobPicture(const juce::MemoryBlock& b) { juce::MemoryInputStream i(b, false); auto p = std::make_shared<Picture>(); p->name = i.readString().toStdString(); if (i.read(p->d.data(), (int) p->d.size()) != (int) p->d.size()) return {}; return p; }
std::vector<StickPoint> readMove(const juce::String&);
void KagamiProcessor::getStateInformation(juce::MemoryBlock& mb) {
    auto s = apvts.copyState(); const juce::ScopedLock l(files); s.setProperty("format", 1, nullptr); s.setProperty("program", program, nullptr); s.setProperty("own", own, nullptr); s.setProperty("name", name, nullptr); s.setProperty("scale", editorScale.load(), nullptr); s.setProperty("room", room.load(), nullptr);
    juce::MemoryOutputStream o; o.writeInt((int) mine.size()); for (auto& p : mine) writeProgram(o, p); for (auto& d : drums) for (int16_t v : d) o.writeShort(v); for (auto& t : tunings) for (float v : t) o.writeFloat(v); o.writeInt((int) drawn.size()); for (auto& p : drawn) { o.writeFloat(p.x); o.writeFloat(p.y); } s.setProperty("voices", squeeze(o.getMemoryBlock()).toBase64Encoding(), nullptr); s.setProperty("waves", bankBlob.toBase64Encoding(), nullptr);
    for (int k = 0; k < 2; ++k) { int mineOwn = -1; for (int i = 0; i < kOwnPictures; ++i) if (pics[k] && pics[k]->name == kPictureNames[i] && ownPicture(i)->d == pics[k]->d) mineOwn = i; s.setProperty(k ? "picB" : "picA", mineOwn >= 0 ? "#" + juce::String(mineOwn) : pics[k] ? squeeze(pictureBlob(*pics[k])).toBase64Encoding() : juce::String(), nullptr); }
    s.setProperty("midi", learn.toString(), nullptr); s.setProperty("corner", sel, nullptr); juce::String mv; for (auto& p : moves) mv << p.t << "," << p.x << "," << p.y << ";"; s.setProperty("move", mv, nullptr); s.setProperty("seconds", moveSeconds, nullptr);
    if (auto x = s.createXml()) { for (int k = 0; k < 4; ++k) if (k != sel && cor[(size_t) k]) { auto e = toXml(*cor[(size_t) k]); e->setAttribute("at", k); x->addChildElement(e.release()); } copyXmlToBinary(*x, mb); }
}
void KagamiProcessor::setStateInformation(const void* d, int n) {
    auto x = getXmlFromBinary(d, n); if (!x || !x->hasTagName(apvts.state.getType())) return; std::array<SoundPtr, 4> four; for (auto* e : x->getChildWithTagNameIterator("SOUND")) { const int k = e->getIntAttribute("at", -1); if (k >= 0 && k < 4) four[(size_t) k] = std::make_shared<const Sound>(fromXml(*e)); } x->deleteAllChildElementsWithTagName("SOUND"); auto t = juce::ValueTree::fromXml(*x); const auto blob = [&](const char* id) { juce::MemoryBlock b; b.fromBase64Encoding(t.getProperty(id).toString()); return b.getSize() ? unsqueeze(b) : b; };
    { const juce::ScopedLock l(files); program = juce::jlimit(0, getNumPrograms() - 1, (int) t.getProperty("program", 0)); editorScale = juce::jlimit(.4f, 2.f, (float) t.getProperty("scale", 1.f)); cor = four; sel = juce::jlimit(0, 3, (int) t.getProperty("corner", 0)); cor[(size_t) sel] = nullptr; moves = readMove(t.getProperty("move").toString()); moveSeconds = juce::jlimit(.05f, 60.f, (float) t.getProperty("seconds", 2.f)); room = juce::jlimit(0, 8, (int) t.getProperty("room", 0)); name = t.getProperty("name").toString();
      const auto v = blob("voices"); mine.clear(); drawn.clear(); if (v.getSize()) { juce::MemoryInputStream i(v, false); const int c = juce::jlimit(0, 512, i.readInt()); for (int k = 0; k < c && !i.isExhausted(); ++k) mine.push_back(readProgram(i)); for (auto& q : drums) for (int k = 0; k < kDrum; ++k) { const Def& e = drumDefs()[(size_t) k]; q[(size_t) k] = (int16_t) juce::jlimit(e.low, e.high, (int) i.readShort()); } for (auto& u : tunings) for (float& f : u) { f = i.readFloat(); if (!(std::abs(f) < 20000)) f = 0; } const int m = juce::jlimit(0, 4096, i.readInt()); for (int k = 0; k < m; ++k) { const float a = i.readFloat(), b = i.readFloat(); drawn.push_back({ juce::jlimit(0.f, 1.f, a), juce::jlimit(0.f, 1.f, b) }); } }
      own = juce::jlimit(-1, (int) mine.size() - 1, (int) t.getProperty("own", -1)); bankBlob.reset(); bankBlob.fromBase64Encoding(t.getProperty("waves").toString()); bank = bankBlob.getSize() ? readBank(unsqueeze(bankBlob)) : std::make_shared<Bank>();
      for (int k = 0; k < 2; ++k) { const auto s = t.getProperty(k ? "picB" : "picA").toString(); if (s.startsWithChar('#')) pics[k] = ownPicture(juce::jlimit(0, kOwnPictures - 1, s.substring(1).getIntValue())); else pics[k] = s.isEmpty() ? nullptr : blobPicture(blob(k ? "picB" : "picA")); } }
    if (t.hasProperty("midi")) learn.fromString(t.getProperty("midi").toString());
    for (const char* id : { "voices", "waves", "picA", "picB" }) t.removeProperty(id, nullptr); apvts.replaceState(t); for (int e = 0; e < 4; ++e) if (get(elementAt(e) + WaveBank) == 0) Library::get()->ensure(get(elementAt(e) + WaveNo)); hand(); ++changes;
}
juce::AudioProcessorEditor* KagamiProcessor::createEditor() { return new KagamiEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new KagamiProcessor(); }
