#include "PluginProcessor.h"
#include "PluginEditor.h"

const char* const kDrumIds[5] = {"sn", "st", "mt", "bt", "bd"};
static const char* const kDrumNames[7] = {"Snare", "Small Tom", "Middle Tom", "Big Tom", "Bass Drum", "Cymbal", "Hi-Hat"};
static const char* const kKnobIds[8] = {"sens", "tone", "dur", "range", "bal", "filt", "acc", "vol"};
static const char* const kKnobNames[8] = {"Sensitivity", "Tone", "Duration", "Range", "Balance", "Filter", "Accent", "Volume"};

const ModInfo kMods[8] = {
    {"m_clock", "Mod Noise Clock Bend", {{"m_clock_a", "Mod Noise Clock Amount", 0, 10, 5}, {}}},
    {"m_metal", "Mod Metal Tuning", {{"m_metal_t", "Mod Metal Pitch", -3, 1, -1.5f}, {"m_metal_s", "Mod Metal Spread", 0, 4, 2.3f}}},
    {"m_decay", "Mod Long Decay", {{"m_decay_a", "Mod Long Decay Amount", 0, 10, 5}, {}}},
    {"m_tri", "Mod Raw Triangle", {{"m_tri_a", "Mod Raw Triangle Drive", 0, 10, 3}, {}}},
    {"m_scream", "Mod Screaming Filter", {{"m_scream_a", "Mod Scream Resonance", 0, 10, 8}, {"m_scream_c", "Mod Scream Depth", 0, 10, 5}}},
    {"m_cross", "Mod Cross-Mod", {{"m_cross_a", "Mod Cross-Mod Amount", 0, 10, 5}, {}}},
    {"m_psu", "Mod Dying Power Supply", {{"m_psu_a", "Mod Power Supply Sag", 0, 10, 6}, {}}},
    {"m_drive", "Mod Output Overdrive", {{"m_drive_a", "Mod Overdrive Amount", 0, 10, 5}, {}}},
};

const std::vector<Kit>& kits() {                 // knob settings written for this plugin; the hardware had no memories
    //                         sens tone  dur  range  bal  filt  acc
    static const std::vector<Kit> all = {
        {"Цех № 1", "Workshop No. 1", {{{.5, .095, .100, .56, .90, .86, .60}, {.5, .100, .160, .62, .12, .75, .35}, {.5, .072, .180, .62, .10, .78, .35}, {.5, .048, .210, .62, .10, .80, .35}, {.5, .018, .100, .65, .04, .84, .45}}}, .4f},
        {"Дискотека", "Discotheque", {{{.5, .110, .160, .60, .93, .82, .75}, {.5, .130, .420, .72, .06, .70, .20}, {.5, .090, .460, .72, .06, .70, .20}, {.5, .055, .520, .72, .06, .70, .20}, {.5, .020, .120, .72, .03, .80, .60}}}, .5f},
        {"Космодром", "Cosmodrome", {{{.5, .200, .500, .85, .30, .92, .40}, {.5, .050, .900, .98, .05, .60, .10}, {.5, .030, .950, .92, .05, .60, .10}, {.5, .700, 1.00, .10, .05, .60, .10}, {.5, .012, .400, .80, .03, .80, .30}}}, 1.f},
        {"Пар и поршни", "Steam and Pistons", {{{.5, .060, .220, .50, 1.0, .94, .20}, {.5, .100, .140, .50, 1.0, .90, .00}, {.5, .100, .260, .50, 1.0, .94, .00}, {.5, .100, .420, .50, 1.0, .965, .00}, {.5, .022, .070, .58, .35, .96, .80}}}, .3f},
        {"Деревянные ложки", "Wooden Spoons", {{{.5, .360, .022, .52, .20, .50, .50}, {.5, .480, .025, .53, .00, .50, .10}, {.5, .340, .030, .53, .00, .50, .10}, {.5, .230, .036, .53, .00, .50, .10}, {.5, .040, .060, .58, .02, .80, .30}}}, .1f},
        {"Обратный ход", "Reverse Gear", {{{.5, .400, .200, .36, .60, .85, .40}, {.5, .420, .350, .30, .05, .70, .20}, {.5, .300, .400, .34, .05, .70, .20}, {.5, .200, .450, .38, .05, .70, .20}, {.5, .024, .110, .66, .03, .82, .50}}}, .6f},
        {"Все ручки посередине", "All Knobs Centred", {{{.5, .5, .5, .5, .5, .5, .5}, {.5, .5, .5, .5, .5, .5, .5}, {.5, .5, .5, .5, .5, .5, .5}, {.5, .5, .5, .5, .5, .5, .5}, {.5, .5, .5, .5, .5, .5, .5}}}, .5f},
    };
    return all;
}
static float kitValue(const rk::DrumKnobs& k, int i) { const double v[7] = {k.sens, k.tone, k.dur, k.range, k.balance, k.filter, k.accent}; return (float)v[i] * 10; }

static juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    using namespace juce;
    AudioProcessorValueTreeState::ParameterLayout l;
    auto knob = [&](const String& id, const String& name, float def, std::function<String(float, int)> text = {}) {
        if (!text) text = [](float v, int) { return String(v, 2); };
        l.add(std::make_unique<AudioParameterFloat>(ParameterID(id, 1), name, NormalisableRange<float>(0, 10), def, AudioParameterFloatAttributes().withStringFromValueFunction(std::move(text))));
    };
    auto flag = [&](const String& id, const String& name, bool def) { l.add(std::make_unique<AudioParameterBool>(ParameterID(id, 1), name, def)); };
    auto choice = [&](const String& id, const String& name, const StringArray& c, int def) { l.add(std::make_unique<AudioParameterChoice>(ParameterID(id, 1), name, c, def)); };
    for (int d = 0; d < 5; ++d) {
        for (int k = 0; k < 8; ++k) {
            std::function<String(float, int)> text;
            if (k == 1) text = [](float v, int) { return String(v, 2) + " (" + String(roundToInt(12 * v * .1 * rk::Drum::kHzPerVolt)) + " Hz)"; };
            if (k == 3) text = [](float v, int) { return String(v, 2) + (std::abs(v - 5) < .02f ? " (no sweep)" : v > 5 ? " (falls)" : " (rises)"); };
            if (k == 5) text = [](float v, int) { const double f = rk::Drum::filterCutoff(v * .1); return String(v, 2) + (f >= 1000 ? " (" + String(f * .001, 1) + " kHz)" : " (" + String(roundToInt(f)) + " Hz)"); };
            knob(String(kDrumIds[d]) + "_" + kKnobIds[k], String(kDrumNames[d]) + " " + kKnobNames[k], k == 7 ? 4.5f : kitValue(kits()[0].drum[(size_t)d], k), text);
        }
        flag(String(kDrumIds[d]) + "_syn", String(kDrumNames[d]) + " Synthesis", true);
    }
    knob("cy_sens", "Cymbal Sensitivity", 5); knob("cy_dur", "Cymbal Duration", kits()[0].cymDur * 10); knob("cy_vol", "Cymbal Volume", 9.5f);
    knob("hh_sens", "Hi-Hat Sensitivity", 5); knob("hh_v1", "Hi-Hat Volume 1 (Pedal)", 5); knob("hh_v2", "Hi-Hat Volume 2", 9);
    for (int v = 0; v < 7; ++v) flag("auto" + String(v), String(kDrumNames[v]) + " to Autorhythm", v == rk::Snare || v >= rk::Kick);
    flag("synth_on", "Synthesis On", true); flag("out_on", "Output On", true); knob("master", "Master Volume", 7); knob("phones", "Phones Volume", 5);
    flag("mode", "Buttons: Autorhythm Mode", false); flag("run", "Autorhythm Run", false);
    StringArray names; for (auto& r : rk::rhythms()) names.add(r.en);
    choice("rhythm", "Rhythm", names, 0);
    l.add(std::make_unique<AudioParameterFloat>(ParameterID("tempo", 1), "Tempo", NormalisableRange<float>(40, 240, 0, .7f), 120.f, AudioParameterFloatAttributes().withLabel("BPM").withStringFromValueFunction([](float v, int) { return String(v, 1); })));
    knob("rvol", "Autorhythm Volume", 7.5f);
    flag("seq_run", "Sequencer Run", false); flag("sync", "Follow Host Tempo", true); knob("swing", "Sequencer Swing", 0);
    choice("chain", "Sequencer Chain", {"1 pattern", "2 patterns", "3 patterns", "4 patterns"}, 0);
    for (auto& m : kMods) {
        l.add(std::make_unique<AudioParameterBool>(ParameterID(String(m.id) + "_on", 2), m.name, false));
        for (auto& k : m.knob) if (k.id) l.add(std::make_unique<AudioParameterFloat>(ParameterID(k.id, 2), k.name, NormalisableRange<float>(k.lo, k.hi), k.def, AudioParameterFloatAttributes().withStringFromValueFunction([](float v, int) { return String(v, 2); })));
    }
    return l;
}

// Everything on the panels that is not a parameter, for MIDI learn.
static void actions(RoktonProcessor& p, learn::Map& m) {
    using namespace learn; using S = juce::String;
    m.sounds("kit", [&p] { return p.getNumPrograms(); }, [&p] { return p.getCurrentProgram(); }, [&p](int i) { p.setCurrentProgram(i); });
    for (int v = 0; v < rk::kVoices; ++v) m.action("@hit" + S(v), S("Play ") + kDrumNames[v], Press, [&p, v](float) { p.strike(v); }, true);
    auto pick = [&p](int row, int col) { const int now = juce::roundToInt(p.get("rhythm")); p.setParam("rhythm", (float)((row < 0 ? now / 4 : row) * 4 + (col < 0 ? now % 4 : col))); };
    for (int i = 0; i < 4; ++i) { m.action("@row" + S(i), "Rhythm row " + S(i + 1), Press, [pick, i](float) { pick(i, -1); }); m.action("@col" + S(i), "Rhythm column " + S(i + 1), Press, [pick, i](float) { pick(-1, i); }); }
    for (int i = 0; i < rk::kSlots; ++i) m.action("@slot" + S(i), "Pattern " + S::charToString((juce::juce_wchar)('A' + i)), Press, [&p, i](float) { p.slot = i; });
    m.action("@stock", "All mods off", Press, [&p](float) { for (auto& k : kMods) p.setParam(S(k.id) + "_on", 0); });
    auto now = [&p]() -> auto& { return p.bank[(size_t)p.slot.load()]; };
    m.action("@rate", "Step length", Turn, [now](float x) { now().rate = juce::roundToInt(x * (float)(rk::kRates - 1)); }); m.action("@length", "Pattern length", Turn, [now](float x) { now().length = 1 + juce::roundToInt(x * (float)(rk::kSteps - 1)); });
    static const char* const rows[rk::kRows] = {"Snare", "Small Tom", "Middle Tom", "Big Tom", "Bass Drum", "Cymbal", "Closed Hi-Hat", "Open Hi-Hat"};
    for (int r = 0; r < rk::kRows; ++r) for (int s = 0; s < rk::kSteps; ++s) m.action("@step" + S(r) + "_" + S(s), S(rows[r]) + " step " + S(s + 1), Switch, [now, r, s](float x) { now().vel[(size_t)r][(size_t)s] = x > .5f ? 104 : 0; }, false, [now, r, s] { return now().vel[(size_t)r][(size_t)s] > 0; });
    for (auto& b : std::initializer_list<std::pair<const char*, const char*>>{{"!language", "Language"}, {"!sequencer", "Show the sequencer"}, {"!mods", "Show the mods"}, {"!copy", "Copy factory rhythm"}, {"!clear", "Clear pattern"}, {"!undo", "Undo"}}) m.action(b.first, b.second, Press, {});
    m.standing("Kachkanar");
}

RoktonProcessor::RoktonProcessor()
    : AudioProcessor([] {
          BusesProperties b; const auto st = juce::AudioChannelSet::stereo();
          b = b.withOutput("Main", st, true).withOutput("Phones", st, false);
          for (auto* n : kDrumNames) b = b.withOutput(n, st, false);
          return b; }()),
      apvts(*this, nullptr, "PARAMS", layout()) {
    auto r = [&](const juce::String& id) { auto* p = apvts.getRawParameterValue(id); jassert(p); return p; };
    for (size_t d = 0; d < 5; ++d) { for (size_t k = 0; k < 8; ++k) dk[d][k] = r(juce::String(kDrumIds[d]) + "_" + kKnobIds[k]); syn[d] = r(juce::String(kDrumIds[d]) + "_syn"); }
    for (size_t v = 0; v < 7; ++v) conn[v] = r("auto" + juce::String((int)v));
    cymSens = r("cy_sens"); cymDur = r("cy_dur"); cymVol = r("cy_vol"); hatSens = r("hh_sens"); hatV1 = r("hh_v1"); hatV2 = r("hh_v2");
    master = r("master"); phones = r("phones"); outOn = r("out_on"); synthOn = r("synth_on"); rhythm = r("rhythm"); tempo = r("tempo"); rhythmVol = r("rvol");
    run = r("run"); seqRun = r("seq_run"); sync = r("sync"); swing = r("swing"); chain = r("chain");
    for (size_t i = 0; i < 8; ++i) { modOn[i] = r(juce::String(kMods[i].id) + "_on"); for (size_t k = 0; k < 2; ++k) modKnob[i][k] = kMods[i].knob[k].id ? r(kMods[i].knob[k].id) : nullptr; }
    // A pattern to start from.
    static const char* start[rk::kRows] = {"....x.......x..-", "..........x.....", "...........x....", "..............x.", "x.....x.x.......", "................", "x-x-x-x-x-x-x-..", "..............x."};
    for (size_t row = 0; row < rk::kRows; ++row) for (size_t s = 0; s < rk::kSteps; ++s) bank[0].vel[row][s] = start[row][s] == 'x' ? 104 : start[row][s] == '-' ? 50 : 0;
    actions(*this, learned);
}

bool RoktonProcessor::isBusesLayoutSupported(const BusesLayout& l) const {
    if (l.outputBuses.isEmpty()) return false;
    for (int i = 0; i < l.outputBuses.size(); ++i) {
        auto& s = l.outputBuses.getReference(i);
        if (!(s == juce::AudioChannelSet::stereo() || s == juce::AudioChannelSet::mono() || (i > 0 && s.isDisabled()))) return false;
    }
    return true;
}

void RoktonProcessor::pull() {
    auto& c = engine.c;
    for (size_t d = 0; d < 5; ++d) {
        auto k = [&](size_t i) { return dk[d][i]->load() * .1; };
        c.drum[d] = {k(0), k(1), k(2), k(3), k(4), k(5), k(6)}; c.volume[d] = k(7); c.synth[d] = *syn[d] > .5f;
    }
    c.cymSens = *cymSens * .1; c.cymDuration = *cymDur * .1; c.cymVolume = *cymVol * .1;
    c.hatSens = *hatSens * .1; c.hatPedal = *hatV1 * .1; c.hatVolume = *hatV2 * .1;
    c.master = *master * .1; c.phones = *phones * .1; c.outputOn = *outOn > .5f; c.synthOn = *synthOn > .5f;
    auto& m = c.mod; bool* on[8] = {&m.clockOn, &m.metalOn, &m.decayOn, &m.triangleOn, &m.screamOn, &m.crossOn, &m.supplyOn, &m.driveOn};
    for (size_t i = 0; i < 8; ++i) *on[i] = *modOn[i] > .5f;
    auto k = [&](size_t i) { return modKnob[i][0]->load() * .1; };
    m.clock = k(0); m.metalOctaves = *modKnob[1][0]; m.metalStep = *modKnob[1][1]; m.decay = k(2); m.triangle = k(3); m.scream = k(4); m.screamCaps = *modKnob[4][1] * .1; m.cross = k(5); m.supply = k(6); m.drive = k(7);
    engine.update();
}

void RoktonProcessor::prepareToPlay(double sampleRate, int) { rate = sampleRate; learned.prepare(); engine = {}; pull(); engine.prepare(sampleRate); rhythmClock = {}; seqClock = {}; hostWasPlaying = false; }

// Both rhythm machines share one rule. With "follow host" on they lock to the host's song position while it plays, and
// stop with it. Started while the host is stopped (or with it off), they run on their own.
void RoktonProcessor::transport(int n) {
    double bpm = *tempo; bool playing = false; double ppq = 0;
    if (*sync > .5f) if (auto* ph = getPlayHead()) if (auto pos = ph->getPosition()) {
        if (auto b = pos->getBpm()) if (*b > 1) bpm = *b;
        if (auto q = pos->getPpqPosition()) { ppq = *q; playing = pos->getIsPlaying(); }
    }
    bpmNow = (float)bpm;
    const double span = n * bpm / 60 / rate;
    auto step = [&](Clock& c, bool on, double& b0, double& b1) {
        if (on && !c.wasOn) { c.free = !playing; c.pos = 0; c.expected = playing ? ppq : 0; }
        if (on && hostWasPlaying && !playing) c.free = false;
        if (on && !hostWasPlaying && playing) { c.free = false; c.expected = ppq; }
        c.wasOn = on;
        if (!on || !(playing || c.free)) return false;
        double at = playing ? ppq : c.pos;
        if (playing && std::abs(ppq - c.expected) < .03) at = c.expected;       // no gap or overlap between blocks
        b0 = at; b1 = at + span; if (playing && at != ppq) b1 = std::max(at, ppq + span);
        c.pos = c.expected = b1;
        return true;
    };
    auto offset = [&](double beat) { return juce::jlimit(0, n - 1, (int)(beat / juce::jmax(1e-12, span) * n)); };
    double b0 = 0, b1 = 0;
    const bool r = step(rhythmClock, *run > .5f, b0, b1);
    if (r) {
        auto& rh = rk::rhythms()[(size_t)juce::jlimit(0, 15, juce::roundToInt(rhythm->load()))];
        const double volts = rk::Engine::rhythmVolts(*rhythmVol * .1);
        rk::scanRhythm(rh, b0, b1, [&](int s, double at) {
            for (int v = 0; v < 7; ++v) { const char ch = rh.at(v, s); if (ch != '.' && *conn[(size_t)v] > .5f) add(offset(at), v, volts, ch == 'o'); } });
        beats = (int)std::floor(b1);
    }
    const bool s = step(seqClock, *seqRun > .5f, b0, b1);
    if (s) {
        rk::scanBank(bank, chainFirst(), chainCount(), *swing * .1, b0, b1, [&](int sl, int st, double at) {
            for (int row = 0; row < rk::kRows; ++row) if (const int v = bank[(size_t)sl].vel[(size_t)row][(size_t)st]) addRow(offset(at), row, rk::Engine::padVolts(v / 127.0));
            seqPosition = sl * rk::kSteps + st; });
        if (!r) beats = (int)std::floor(b1);
    } else seqPosition = -1;
    rhythmPlaying = r; seqPlaying = s; hostWasPlaying = playing;
}

void RoktonProcessor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& midi) {
    juce::ScopedNoDenormals noDenormals;
    const int n = b.getNumSamples(); b.clear(); if (n < 1) return;
    learned.process(midi);
    pull(); count = 0;
    for (int v = 0; v < rk::kVoices; ++v) if (pending[(size_t)v].exchange(0)) add(0, v, rk::Engine::padVolts(.8), false);
    for (const auto m : midi) {
        const auto msg = m.getMessage(); const int at = juce::jlimit(0, n - 1, m.samplePosition);
        if (msg.isNoteOn()) {
            if (msg.getNoteNumber() == 44) { if (count < (int)events.size()) events[(size_t)count++] = {at, rk::HiHat, 0, false, true}; }
            else if (const int row = rk::rowForNote(msg.getNoteNumber()); row >= 0) addRow(at, row, rk::Engine::padVolts(msg.getFloatVelocity()));
        } else if (msg.isController() && msg.getControllerNumber() == 4) {          // hi-hat pedal
            if (count < (int)events.size()) events[(size_t)count++] = {at, -1, msg.getControllerValue() >= 64 ? 1.f : 0.f, false, true};
        }
    }
    midi.clear();
    transport(n);
    std::sort(events.begin(), events.begin() + count, [](const Event& x, const Event& y) { return x.offset < y.offset; });

    std::array<float*, 9> left{}, right{}; bool singles = false;
    for (int i = 0; i < juce::jmin(9, getBusCount(false)); ++i) if (auto* bus = getBus(false, i); bus && bus->isEnabled()) {
        auto sub = getBusBuffer(b, false, i); if (sub.getNumChannels() < 1) continue;
        left[(size_t)i] = sub.getWritePointer(0); if (sub.getNumChannels() > 1) right[(size_t)i] = sub.getWritePointer(1);
        singles |= i > 1;
    }
    int e = 0; float l, r, ph, v[rk::kVoices];
    for (int i = 0; i < n; ++i) {
        for (; e < count && events[(size_t)e].offset <= i; ++e) {
            const auto& ev = events[(size_t)e];
            if (ev.pedal) { if (ev.voice < 0) { engine.pedal(ev.volts > .5f); if (ev.volts <= .5f) continue; } else { engine.pedal(false); engine.pedal(true); } hits[rk::HiHat]++; }
            else { engine.hit(ev.voice, ev.volts, ev.open); hits[(size_t)ev.voice]++; }
        }
        engine.process(l, r, ph, singles ? v : nullptr);
        if (left[0]) { if (right[0]) { left[0][i] = l; right[0][i] = r; } else left[0][i] = .5f * (l + r); }
        if (left[1]) left[1][i] = ph;
        if (right[1]) right[1][i] = ph;
        if (singles) for (size_t k = 0; k < rk::kVoices; ++k) { if (left[k + 2]) left[k + 2][i] = v[k]; if (right[k + 2]) right[k + 2][i] = v[k]; }
    }
}

juce::MidiFile RoktonProcessor::exportMidi() const {
    juce::MidiMessageSequence t; const double q = 960; double at = 0;
    t.addEvent(juce::MidiMessage::timeSignatureMetaEvent(4, 4), 0);
    const int first = chainFirst(), n = chainCount(); const double sw = *swing * .1;
    for (int i = 0; i < n; ++i) {
        auto& p = bank[(size_t)(first + i)]; const double d = p.stepBeats();
        for (int s = 0; s < p.steps(); ++s) for (int row = 0; row < rk::kRows; ++row) if (const int v = p.vel[(size_t)row][(size_t)s]) {
            const double on = std::round((at + rk::stepTime(s, d, sw)) * q);
            t.addEvent(juce::MidiMessage::noteOn(10, rk::kRowNote[row], (juce::uint8)v), on);
            t.addEvent(juce::MidiMessage::noteOff(10, rk::kRowNote[row]), on + std::round(d * .45 * q));
        }
        at += p.beats();
    }
    t.updateMatchedPairs(); t.addEvent(juce::MidiMessage::endOfTrack(), std::round(at * q));
    juce::MidiFile f; f.setTicksPerQuarterNote((int)q); f.addTrack(t); return f;
}

int RoktonProcessor::importMidi(const juce::MidiFile& f) {
    const double q = f.getTimeFormat(); if (q <= 0) return 0;
    std::vector<rk::Note> notes; double end = 0;
    for (int t = 0; t < f.getNumTracks(); ++t) for (auto* e : *f.getTrack(t)) {
        end = juce::jmax(end, e->message.getTimeStamp() / q);
        if (e->message.isNoteOn()) if (const int row = rk::rowForNote(e->message.getNoteNumber()); row >= 0) notes.push_back({e->message.getTimeStamp() / q, row, e->message.getVelocity()});
    }
    if (notes.empty()) return 0;
    double first = notes[0].beat; for (auto& x : notes) first = juce::jmin(first, x.beat);
    const double skip = std::floor(first / 4 + 1e-6) * 4;                     // drop empty bars in front
    for (auto& x : notes) x.beat -= skip;
    rk::Bank filled; const int used = rk::notesToBank(notes, end - skip, filled, 0);
    adopt(filled, used); return used;
}

int RoktonProcessor::copyRhythm() {
    rk::Bank filled; const int used = rk::rhythmToBank(rk::rhythms()[(size_t)juce::jlimit(0, 15, juce::roundToInt(rhythm->load()))], filled, 0);
    adopt(filled, used); return used;
}

// One pattern replaces the one on the grid; more than one become a chain from the first.
void RoktonProcessor::adopt(const rk::Bank& from, int used) {
    if (used < 1) return;
    if (used > 1) slot = 0;
    const int to = used > 1 ? 0 : slot.load();
    for (int i = 0; i < used; ++i) {
        auto& a = from[(size_t)i]; auto& p = bank[(size_t)(to + i)];
        p.length = a.length.load(); p.rate = a.rate.load();
        for (size_t r = 0; r < rk::kRows; ++r) for (size_t s = 0; s < rk::kSteps; ++s) p.vel[r][s] = a.vel[r][s].load();
    }
    setParam("chain", (float)(used - 1));
}

void RoktonProcessor::setParam(const juce::String& id, float v) {
    auto* p = apvts.getParameter(id); const float x = p->convertTo0to1(v);
    if (std::abs(x - p->getValue()) > 1e-6f) { p->beginChangeGesture(); p->setValueNotifyingHost(x); p->endChangeGesture(); }
}

void RoktonProcessor::setCurrentProgram(int i) {
    if (!juce::isPositiveAndBelow(i, getNumPrograms())) return;
    program = i; auto& k = kits()[(size_t)i];
    for (int d = 0; d < 5; ++d) for (int j = 0; j < 7; ++j) setParam(juce::String(kDrumIds[d]) + "_" + kKnobIds[j], kitValue(k.drum[(size_t)d], j));
    setParam("cy_dur", k.cymDur * 10);
}

void RoktonProcessor::getStateInformation(juce::MemoryBlock& dest) {
    auto state = apvts.copyState();
    state.setProperty("program", program.load(), nullptr); state.setProperty("english", english.load(), nullptr); state.setProperty("slot", slot.load(), nullptr); state.setProperty("unit", unit.load(), nullptr);
    for (int i = 0; i < rk::kSlots; ++i) {
        auto& p = bank[(size_t)i]; juce::String s;
        for (auto& row : p.vel) for (auto& v : row) s << juce::String::toHexString((int)v.load()).paddedLeft('0', 2);
        state.setProperty("pattern" + juce::String(i), juce::String(p.length.load()) + " " + juce::String(p.rate.load()) + " " + s, nullptr);
    }
    learned.save(state);
    if (auto xml = state.createXml()) copyXmlToBinary(*xml, dest);
}

void RoktonProcessor::setStateInformation(const void* data, int size) {
    auto xml = getXmlFromBinary(data, size);
    if (!xml || !xml->hasTagName(apvts.state.getType())) return;
    auto state = juce::ValueTree::fromXml(*xml);
    program = juce::jlimit(0, getNumPrograms() - 1, (int)state.getProperty("program", 0)); english = (bool)state.getProperty("english", false);
    slot = juce::jlimit(0, rk::kSlots - 1, (int)state.getProperty("slot", 0)); unit = juce::jlimit(0, 2, (int)state.getProperty("unit", (bool)state.getProperty("sequencer", true) ? 1 : 0));
    for (int i = 0; i < rk::kSlots; ++i) {
        const auto t = juce::StringArray::fromTokens(state.getProperty("pattern" + juce::String(i)).toString(), " ", "");
        if (t.size() != 3 || t[2].length() != 2 * rk::kRows * rk::kSteps) continue;
        auto& p = bank[(size_t)i]; p.length = juce::jlimit(1, rk::kSteps, t[0].getIntValue()); p.rate = juce::jlimit(0, rk::kRates - 1, t[1].getIntValue());
        int c = 0; for (auto& row : p.vel) for (auto& v : row) { v = (uint8_t)juce::jlimit(0, 127, t[2].substring(c, c + 2).getHexValue32()); c += 2; }
    }
    learned.load(state);
    apvts.replaceState(state);
    // Hosts may have left a switch between positions; snap each control onto its stored value.
    for (auto* p : getParameters()) if (auto* q = dynamic_cast<juce::RangedAudioParameter*>(p)) { const float x = q->convertTo0to1(*apvts.getRawParameterValue(q->paramID)); if (std::abs(x - q->getValue()) > 1e-6f) q->setValueNotifyingHost(x); }
}

juce::AudioProcessorEditor* RoktonProcessor::createEditor() { return new RoktonEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new RoktonProcessor(); }
