#include "DemoData.h"
#include "PluginProcessor.h"
#include "PluginEditor.h"
using namespace ads; using juce::String;

namespace {
enum P { Volume, Timbre, Glide, VibOn, VibDepth, VibRate, Wheel, BendOn, BendLower, BendUpper, ReleaseOn, ReleaseLower, ReleaseUpper, Sync, Tempo, TempoFine, ArpLink, ArpLower, ArpUpper, Tune, Transpose, Temperament, Root, LowerVol, UpperVol, SplitLower, SplitUpper, Touch, Cards, ArpWayP, ArpOct, ArpGate, Foot, Metro, Meter, Repeat, SvClock, SvPitch, SvTable, SvRead, SvPm, SvNoise, SvFilter, SvIron, Hold0, Solo0 = Hold0 + 4, Roll0 = Solo0 + 4, Arp0 = Roll0 + 4, kAll = Arp0 + 4 };
const char* const kIds[Hold0] = { "volume", "timbre", "glide", "vib_on", "vib_depth", "vib_rate", "wheel", "bend_on", "bend_lower", "bend_upper", "release_on", "release_lower", "release_upper", "sync", "tempo", "tempo_fine", "arp_link", "arp_lower", "arp_upper", "tune", "transpose", "temperament", "root", "lower", "upper", "split_lower", "split_upper", "touch", "cards", "arp_way", "arp_oct", "arp_gate", "foot", "metronome", "meter", "repeat", "sv_clock", "sv_pitch", "sv_table", "sv_read", "sv_pm", "sv_noise", "sv_filter", "sv_iron" };
String idOf(int p) { if (p < Hold0) return kIds[p]; static const char* const m[4] = { "hold", "solo", "roll", "arp" }; return String(BrioConProcessor::sectionId((p - Hold0) % 4)) + "_" + m[(p - Hold0) / 4]; }
constexpr double kBeats[8] = { 2, 1, 2. / 3, .5, 1. / 3, .25, 1. / 6, .125 };

juce::AudioProcessorValueTreeState::ParameterLayout layout() {
    using namespace juce; AudioProcessorValueTreeState::ParameterLayout l;
    auto num = [&](int p, const char* n, float a, float b, float d, int places, const char* unit = "", float centre = 0) { NormalisableRange<float> r(a, b); if (centre > 0) r.setSkewForCentre(centre); l.add(std::make_unique<AudioParameterFloat>(ParameterID(kIds[p], 1), n, r, d, AudioParameterFloatAttributes().withLabel(unit).withStringFromValueFunction([places](float v, int) { return String(v, places); }))); };
    auto whole = [&](int p, const char* n, int a, int b, int d) { l.add(std::make_unique<AudioParameterInt>(ParameterID(kIds[p], 1), n, a, b, d)); };
    auto pick = [&](int p, const char* n, StringArray c, int d) { l.add(std::make_unique<AudioParameterChoice>(ParameterID(kIds[p], 1), n, c, d)); };
    auto sw = [&](const String& id, const String& n, bool d) { l.add(std::make_unique<AudioParameterBool>(ParameterID(id, 1), n, d)); };
    auto key = [&](int p, const char* n) { l.add(std::make_unique<AudioParameterInt>(ParameterID(kIds[p], 1), n, 36, 97, 60, AudioParameterIntAttributes().withStringFromValueFunction([](int v, int) { return MidiMessage::getMidiNoteName(v, true, true, 3); }))); };
    const StringArray steps { "1/2", "1/4", "1/4 T", "1/8", "1/8 T", "1/16", "1/16 T", "1/32" };
    num(Volume, "Volume", 0, 1, .7f, 2); num(Timbre, "Timbre", 0, 2, 1, 2); num(Glide, "Portamento", 0, 200, 0, 0, "steps/s", 40);
    sw("vib_on", "Vibrato", true); num(VibDepth, "Vibrato Depth", 0, 1, 0, 2, "st", .25f); num(VibRate, "Vibrato Rate", .5f, 12, 5.5f, 1, "Hz"); num(Wheel, "Wheel To Vibrato", 0, 2, .5f, 2, "st");
    sw("bend_on", "Pitch Bend", true); whole(BendLower, "Bend Lower Keyboard", 0, 12, 2); whole(BendUpper, "Bend Upper Keyboard", 0, 12, 2);
    sw("release_on", "Release Control", true); num(ReleaseLower, "Release Lower Keyboard", .1f, 8, 1, 2, "x", 1); num(ReleaseUpper, "Release Upper Keyboard", .1f, 8, 1, 2, "x", 1);
    sw("sync", "Follow Host Tempo", true); whole(Tempo, "Tempo", 30, 300, 120); num(TempoFine, "Tempo Fine", -5, 5, 0, 1); sw("arp_link", "Arpeggio Rates Linked", true); pick(ArpLower, "Arpeggio Rate Lower", steps, 5); pick(ArpUpper, "Arpeggio Rate Upper", steps, 5);
    num(Tune, "Fine Tuning", -100, 100, 0, 0, "ct"); whole(Transpose, "Transpose", -24, 24, 0); pick(Temperament, "Tuning", { "Equal", "Just", "Pythagorean", "Meantone", "Werckmeister III", "Quarter tones", "19 per octave", "Bohlen-Pierce" }, 0); pick(Root, "Tuning Root", { "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" }, 0);
    num(LowerVol, "Lower Keyboard Volume", 0, 1, 1, 2); num(UpperVol, "Upper Keyboard Volume", 0, 1, 1, 2); key(SplitLower, "Lower Keyboard Split"); key(SplitUpper, "Upper Keyboard Split");
    num(Touch, "Touch To Loudness", 0, 1, 0, 2); pick(Cards, "Oscillators", { "64", "128", "256" }, 2); pick(ArpWayP, "Arpeggio Direction", { "Up", "Down", "Up and down", "Random", "As played" }, 0); whole(ArpOct, "Arpeggio Octaves", 1, 4, 1); num(ArpGate, "Arpeggio Gate", .05f, 1, .6f, 2);
    pick(Foot, "Foot Switch", { "Sustain", "Key hold", "Solo", "Roll", "Arpeggio" }, 0);
    sw("metronome", "Metronome", false); whole(Meter, "Beats Per Bar", 2, 7, 4); sw("repeat", "Playback Repeat", false);
    const Service d; pick(SvClock, "Service: Sample Rate", { "34.76 kHz", "35.2 kHz" }, d.sheetClock); pick(SvPitch, "Service: Pitch Step", { ".134 Hz", ".017 Hz" }, d.finePitch); pick(SvTable, "Service: Waveform Table", { "256", "512", "1024", "2048", "4096", "8192", "16384" }, d.tableBits - 8); pick(SvRead, "Service: Table Reading", { "Nearest entry", "Interpolated" }, d.interpolate);
    num(SvPm, "Service: Modulation Range", .25f, 8, d.pmCycles, 2, "turns", 2); pick(SvNoise, "Service: Noise", { "Follows key", "White" }, d.whiteNoise); pick(SvFilter, "Service: Output Filter", { "Off", "15 kHz" }, d.filter); pick(SvIron, "Service: Output Transformer", { "Off", "On" }, d.transformer);
    static const char* const m[4] = { "Key Hold", "Solo", "Roll", "Arpeggio" }; for (int k = 0; k < 4; ++k) for (int s = 0; s < 4; ++s) { auto n = String(BrioConProcessor::sectionName(s)).toLowerCase(); sw(idOf(Hold0 + 4 * k + s), String(m[k]) + " " + n, false); }
    return l;
}
}
const std::vector<std::pair<const char*, const char*>>& BrioConProcessor::buttons() {
    static const std::vector<std::pair<const char*, const char*>> b {
        { "add", "Oscillator to the output" }, { "fm", "Frequency modulation" }, { "pm", "Phase modulation" }, { "chain", "Chain modulation" }, { "transfer", "Envelope transfer" }, { "phase", "Phase offset" }, { "knobs", "Knob control" },
        { "wave0", "Sine wave" }, { "wave2", "Saw wave" }, { "wave1", "Triangle wave" }, { "wave3", "Square wave" }, { "wave4", "Pulse wave" }, { "wave5", "Noise" }, { "oscsolo", "Hear only this oscillator" },
        { "ampenv", "Amplitude envelope" }, { "oscnumber", "Oscillator number" }, { "compress", "Time compress" }, { "allenv", "All envelopes" }, { "oscvoice", "Oscillators in the voice" }, { "fixed", "Fixed frequency" }, { "decaypoint", "Decay point here" },
        { "freqenv", "Frequency envelope" }, { "ptnumber", "Point number" }, { "flat", "Flat envelope" }, { "scale", "Keyboard scaling" }, { "deletepoint", "Delete point" }, { "star", "New point" }, { "holdpoint", "Sustain point here" },
        { "way", "Arpeggio direction" }, { "link", "Link to another part" }, { "watch", "Stop watch start and stop" }, { "octaves", "Arpeggio octaves" }, { "keyrelease", "Key release" }, { "couple", "Interval couple" }, { "normal", "Normal keyboard" }, { "watchreset", "Stop watch reset" }, { "clearosc", "Clear oscillator" },
        { "clearline", "Clear line" }, { "yes", "Yes" }, { "no", "No" }, { "synmode", "Synthesis mode" }, { "track", "Track" }, { "n0", "Digit 0" }, { "n1", "Digit 1" }, { "n2", "Digit 2" }, { "n3", "Digit 3" }, { "n4", "Digit 4" }, { "n5", "Digit 5" }, { "n6", "Digit 6" }, { "n7", "Digit 7" }, { "n8", "Digit 8" }, { "n9", "Digit 9" },
        { "ensplay", "Ensemble play" }, { "ensstep", "Ensemble step" }, { "ensedit", "Ensemble edit" }, { "ensstart", "Ensemble start" }, { "ensset", "Set-up page" }, { "ensfinish", "Ensemble finish and save" }, { "list", "Voice list" }, { "load", "Load a file" }, { "save", "Save the voice" }, { "service", "Service page" },
        { "tapeplay", "Playback" }, { "tapepause", "Pause" }, { "tapestop", "Stop" }, { "taperecord", "Record" }, { "tapeerase", "Erase track" }, { "tapebounce", "Bounce tracks" }, { "tapemute", "Mute track" }, { "clickset", "Metronome tempo" }, { "clickmeter", "Beats per bar" },
        { "up", "Cursor up" }, { "down", "Cursor down" }, { "left", "Cursor left" }, { "right", "Cursor right" }, { "voice", "Voice number" }, { "deletevoice", "Delete voice" }, { "clearkeys", "Clear keyboards" }, { "octave", "Voice octave" }, { "output", "To output" }, { "split", "Keyboard split" }, { "copy", "Copy voice" }, { "voicevolume", "Voice volume" }, { "paste", "Paste voice" },
        { "part0", "Lower left part" }, { "part1", "Lower right part" }, { "part2", "Upper left part" }, { "part3", "Upper right part" }, { "slot0", "Voice 1 of the part" }, { "slot1", "Voice 2 of the part" }, { "slot2", "Voice 3 of the part" }, { "slot3", "Voice 4 of the part" }, { "allkeys", "All keys" }, { "envpage", "Envelope page" }, { "routepage", "Routing page" }, { "partspage", "Parts page" },
        { "newtuning", "New tuning" }, { "sharp", "Transpose up" }, { "flatkey", "Transpose down" }, { "tunezero", "Tuning back to A 440" },
        { "reset", "Reset" }, { "setup", "Settings page" }, { "deletefile", "Delete a file" }, { "setupdisk", "Set up disk" }, { "tapeedit", "Score page" }, { "temposave", "Tempo save" }, { "footnext", "Next foot switch job" }, { "ticks", "Step length in ticks" }, { "beats", "Step length in beats" }, { "print", "Print to a MIDI file" }, { "progplay", "Play from the cursor" }, { "measure", "Measure number" }, { "stepfwd", "Step forward" }, { "steprev", "Step back" }, { "copybar", "Copy a measure" }, { "tracknumber", "Track number" }, { "enter", "Enter notes" }, { "insert", "Insert a step" }, { "delnote", "Delete a step" } };
    return b;
}

static std::shared_ptr<const Band> ownBand();
BrioConProcessor::BrioConProcessor() : AudioProcessor(BusesProperties().withOutput("Output", juce::AudioChannelSet::stereo(), true)), apvts(*this, nullptr, "BRIOCON", layout()) {
    for (int i = 0; i < kAll; ++i) values.push_back(raw(idOf(i)));
    toEngine = [this](int m, int n, bool on, float v) { if (on) engine.noteOn(m, n, v); else engine.noteOff(m, n); };
    if (auto b = ownBand()) setBand(b);
    using namespace learn; static const char* const k[9] = { "Attack delay", "Attack time", "Attack level", "Decay time", "Sustain level", "Release time", "Frequency coarse", "Frequency fine", "Oscillator amplitude" };
    for (int i = 0; i < 9; ++i) learned.action("syn" + String(i), k[i], Turn, [this, i](float x) { editOsc([=](Osc& o) { turn(o, pitch, i, x); }); });
    for (int i = 0; i < 16; ++i) learned.action("osc" + String(i + 1), "Oscillator " + String(i + 1), Press, [this, i](float) { focus(sec, slot, i); });
    for (int s = 0; s < 4; ++s) for (int t = 0; t < 4; ++t) learned.action("vol" + String(s) + String(t), String(sectionName(s)).toLowerCase() + " voice " + String(t + 1) + " volume", Turn, [this, s, t](float x) { ens.sec[(size_t) s].slot[(size_t) t].volume = x; sent(); });
    learned.action("lever", "Lower keyboard lever", Turn, [this](float x) { lever = centred(x); }, true); learned.action("stick_x", "Joystick bend", Turn, [this](float x) { stickX = centred(x); }, true); learned.action("stick_y", "Joystick vibrato", Turn, [this](float x) { stickY = x; }, true);
    learned.sounds("voice", [this] { return getNumPrograms(); }, [this] { return program; }, [this](int i) { choose(i); });
    for (int i = 0; i < getNumPrograms(); ++i) learned.action("@sound" + String(i), "Voice " + String(i) + " " + getProgramName(i), Press, [this, i](float) { choose(i); });
    for (auto& b : buttons()) learned.action("!" + String(b.first), b.second, Press, {});
    ens = single(48); program = 48; sent(); learned.standing("BrioCon");
}
void BrioConProcessor::prepareToPlay(double r, int) { rate = r; learned.prepare(); readControls(); engine.prepare(r); keys.reset(); lastBeat = -1; clickLevel = 0; setLatencySamples(engine.latency()); }
void BrioConProcessor::readControls() {
    auto v = [&](int p) { return values[(size_t) p]->load(); }; auto on = [&](int p) { return v(p) > .5f; }; auto w = [&](int p) { return juce::roundToInt(v(p)); }; auto& c = engine.perf;
    c.volume = v(Volume); c.timbre = v(Timbre); c.glide = v(Glide); c.vibDepth = on(VibOn) ? v(VibDepth) : 0; c.vibRate = v(VibRate); c.wheelSense = on(VibOn) ? v(Wheel) : 0; for (int m = 0; m < 2; ++m) { c.bend[m] = on(BendOn) ? v(BendLower + m) : 0; c.release[m] = on(ReleaseOn) ? v(ReleaseLower + m) : 1; c.arpBeats[m] = kBeats[w(m && !on(ArpLink) ? ArpUpper : ArpLower)]; }
    c.tune = v(Tune); c.transpose = w(Transpose); c.temperament = w(Temperament); c.root = w(Root); c.lower = v(LowerVol); c.upper = v(UpperVol); c.splitLower = w(SplitLower); c.splitUpper = w(SplitUpper); c.touch = v(Touch); c.cards = 64 << w(Cards); c.arpWay = w(ArpWayP); c.arpOctaves = w(ArpOct); c.arpGate = v(ArpGate);
    for (int s = 0; s < 4; ++s) { const int f = footDown ? w(Foot) : 0; c.hold[s] = on(Hold0 + s) || f == 1; c.solo[s] = on(Solo0 + s) || f == 2; c.roll[s] = on(Roll0 + s) || f == 3; c.arp[s] = on(Arp0 + s) || f == 4; }
    auto& s = c.service; s.sheetClock = on(SvClock); s.finePitch = on(SvPitch); s.tableBits = 8 + w(SvTable); s.interpolate = on(SvRead); s.pmCycles = v(SvPm); s.whiteNoise = on(SvNoise); s.filter = on(SvFilter); s.transformer = on(SvIron);
}
void BrioConProcessor::midi(const juce::MidiMessage& m) {
    const int upper = m.getChannel() == 2;
    if (m.isNoteOnOrOff()) { const bool on = m.isNoteOn(); tape.key(upper, m.getNoteNumber(), on, m.getFloatVelocity()); toEngine(upper, m.getNoteNumber(), on, m.getFloatVelocity()); }
    else if (m.isPitchWheel()) bendIn = (float) (m.getPitchWheelValue() - 8192) / (m.getPitchWheelValue() > 8192 ? 8191.f : 8192.f);
    else if (m.isControllerOfType(1)) wheel = (float) m.getControllerValue() / 127.f;
    else if (m.isControllerOfType(64)) { footDown = m.getControllerValue() >= 64; engine.setPedal(footDown && values[Foot]->load() < .5f); }
    else if (m.isAllSoundOff()) engine.allOff(true); else if (m.isAllNotesOff()) engine.allOff(false);
}
void BrioConProcessor::processBlock(juce::AudioBuffer<float>& b, juce::MidiBuffer& in) {
    juce::ScopedNoDenormals nd; const int total = b.getNumSamples(); learned.process(in); readControls(); b.clear();
    { const juce::SpinLock::ScopedTryLockType l(handover); if (l.isLocked() && fresh) { auto old = engine.swapEnsemble(waiting); waiting.swap(old); fresh = false; } if (l.isLocked() && freshBand) { player.stop(engine); playedBand = waitingBand; auto old = engine.swapBand(waitingBand); waitingBand.swap(old); freshBand = false; } }
    double bpm = juce::roundToInt(values[Tempo]->load()) + values[TempoFine]->load(); bool host = false;
    if (values[Sync]->load() > .5f) if (auto* h = getPlayHead()) if (const auto p = h->getPosition()) { if (const auto t = p->getBpm(); t && *t > 1) bpm = *t; if (p->getIsPlaying()) if (const auto q = p->getPpqPosition()) { host = true; engine.setBeat(*q); } }
    engine.perf.bpm = bpm; engine.hostRuns = host; if (panic.exchange(false)) engine.allOff(false); keys.processNextMidiBuffer(in, 0, total, true);
    const juce::SpinLock::ScopedLockType tl(tapeLock); tape.repeat = values[Repeat]->load() > .5f; tape.meter = juce::roundToInt(values[Meter]->load());
    if (const int s = sequence; s != sequenceWas) { sequenceWas = s; tape.stop(toEngine); player.stop(engine); } player.repeat = tape.repeat; engine.bandSilence(bandMute);
    if (const double to = bandSeek.exchange(-1); to >= 0 && sequenceWas && playedBand) { if (player.state == ads::BandPlayer::Stopped) bandTempo = bpm; player.seek(*playedBand, to, engine); }
    if (sequenceWas && playedBand) switch (tapeCommand.exchange(0)) { case 1: if (player.state == ads::BandPlayer::Stopped) bandTempo = bpm; player.play(*playedBand, engine); break; case 2: player.pause(engine); break; case 3: player.stop(engine); break; default: break; }
    else switch (tapeCommand.exchange(0)) { case 1: tape.play(toEngine); lastBeat = -1; break; case 2: tape.pause(toEngine); break; case 3: tape.stop(toEngine); break; case 4: tape.record(toEngine); lastBeat = -1; break; default: break; }
    const bool click = values[Metro]->load() > .5f; int at = 0;
    auto run = [&](int to) {
        while (at < to) {
            const int n = juce::jmin(64, to - at); const double beat = tape.runs() ? tape.at : engine.beatNow(); if (const auto now = (long long) std::floor(beat + 1e-6); now != lastBeat) { if (click) { clickLevel = .22; clickStep = 6.2831853 * (now % tape.meter == 0 ? 1760 : 1174.7) / rate; } lastBeat = now; }
            tape.run(n / rate * bpm / 60, toEngine); if (playedBand) player.run(*playedBand, n / rate * bpm / bandTempo, engine); engine.setBend(0, juce::jlimit(-1.f, 1.f, bendIn + lever.load())); engine.setBend(1, juce::jlimit(-1.f, 1.f, bendIn + stickX.load())); engine.setWheel(juce::jmin(1.f, wheel + stickY.load())); engine.process(b.getWritePointer(0) + at, b.getWritePointer(1) + at, n);
            if (clickLevel > 1e-4) for (int i = 0; i < n; ++i) { const float x = (float) (clickLevel * std::sin(clickPhase)); clickPhase += clickStep; clickLevel *= 1 - 120 / rate; b.addSample(0, at + i, x); b.addSample(1, at + i, x); }
            at += n;
        }
    };
    for (const auto e : in) { run(juce::jlimit(at, total, e.samplePosition)); midi(e.getMessage()); }
    run(total); in.clear(); bandState = player.state; bandAt = player.at; bandSounds = engine.bandSounds(); oscsOn = engine.oscillatorsInUse(); peakL = juce::jmax(peakL.load(), engine.peak(0)); peakR = juce::jmax(peakR.load(), engine.peak(1)); if (engine.clipped()) overload = true;
    const int part = lookPart, o = lookOsc; float v = 0; int pt = 0; lookAt = engine.look((part >> 4) & 3, part & 3, o, (part & 64) != 0, v, pt) ? v : -1.f;
}

void BrioConProcessor::setBand(std::shared_ptr<const Band> b) { band = b; bandMute = 0; const juce::SpinLock::ScopedLockType l(handover); waitingBand.swap(b); freshBand = true; }
static std::shared_ptr<const Band> readOwnBand() {
    const auto file = [](const String& n) -> juce::MemoryBlock { for (int i = 0; i < DemoData::namedResourceListSize; ++i) if (n.equalsIgnoreCase(DemoData::originalFilenames[i])) { int size = 0; const char* d = DemoData::getNamedResource(DemoData::namedResourceList[i], size); return { d, (size_t) size }; } return {}; };
    const auto m = file("1812.mid"); if (m.isEmpty()) return nullptr; juce::MemoryInputStream in(m, false); auto b = readBand("1812", in, file("parts.txt").toString(), [&](const String& n) { return file(n + ".briocon").toString(); }); if (!b) return nullptr;
    auto c = std::make_shared<Band>(*b); juce::StringArray l; l.addLines(file("marks.txt").toString()); for (auto& x : l) if (const auto at = x.getDoubleValue(); x.containsChar(' ') && at < c->length) c->marks.emplace_back(at, x.fromFirstOccurrenceOf(" ", false, false).trim().toStdString()); return c;
}
static std::shared_ptr<const Band> ownBand() { static const auto b = readOwnBand(); return b; }        // read once, however many BrioCons are open

// ---- editing
void BrioConProcessor::sent() {
    auto e = std::make_shared<Ensemble>(ens); if (oscSolo) for (int s = 0; s < kSecs; ++s) if (all || s == sec) { auto& x = e->sec[(size_t) s].slot[(size_t) slot].sound; if (osc < x.count) x = alone(x, osc); }
    std::shared_ptr<const Ensemble> p = std::move(e); { const juce::SpinLock::ScopedLockType l(handover); waiting.swap(p); fresh = true; } ++version;       // the old one is freed here, not in the audio thread
}
void BrioConProcessor::edit(const std::function<void(Slot&)>& f) { { const juce::ScopedLock l(patchLock); for (int s = 0; s < kSecs; ++s) if (all || s == sec) { auto& x = ens.sec[(size_t) s].slot[(size_t) slot]; f(x); x.sound.tidy(); } } focus(sec, slot, osc); sent(); }
void BrioConProcessor::editPart(const std::function<void(Section&, int)>& f) { { const juce::ScopedLock l(patchLock); for (int s = 0; s < kSecs; ++s) if (all || s == sec) f(ens.sec[(size_t) s], s); } focus(sec, slot, osc); sent(); }
void BrioConProcessor::editOsc(const std::function<void(Osc&)>& f) { edit([&](Slot& s) { if (allOscs) { for (int i = 0; i < s.sound.count; ++i) f(s.sound.osc[(size_t) i]); } else if (osc < s.sound.count) f(s.sound.osc[(size_t) osc]); }); }
void BrioConProcessor::focus(int s, int t, int o) { const int was = osc; sec = juce::jlimit(0, 3, s); slot = juce::jlimit(0, 3, t); osc = juce::jlimit(0, sound().count - 1, o); point = juce::jlimit(0, env().n - 1, point); lookPart = sec * 16 + slot + (pitch ? 64 : 0); lookOsc = osc; if (oscSolo && osc != was) sent(); ++version; }
void BrioConProcessor::place(int n) { if (!juce::isPositiveAndBelow(n, kSounds)) return; edit([n](Slot& s) { s.on = true; s.sound = sounds()[(size_t) n]; }); }
const String BrioConProcessor::getProgramName(int i) { return juce::isPositiveAndBelow(i, kSounds) ? String(sounds()[(size_t) i].name) : juce::isPositiveAndBelow(i - kSounds, (int) ensembles().size()) ? String(ensembles()[(size_t) (i - kSounds)].name) : String(); }
void BrioConProcessor::setCurrentProgram(int i) {
    if (!juce::isPositiveAndBelow(i, getNumPrograms())) return; { const juce::ScopedLock l(patchLock); program = i; ens = i < kSounds ? single(i) : ensembles()[(size_t) (i - kSounds)]; const auto same = [](const Section& a, const Section& b) { for (size_t t = 0; t < 4; ++t) if (a.slot[t].sound.name != b.slot[t].sound.name) return false; return true; }; all = same(ens.sec[0], ens.sec[1]) && same(ens.sec[0], ens.sec[2]) && same(ens.sec[0], ens.sec[3]); }
    oscSolo = false; focus(0, 0, 0); sent();
}
String BrioConProcessor::load(const juce::File& f) {
    if (f.getSize() > 4 << 20) return "File too large"; const auto t = f.loadFileAsString().toStdString(); Ensemble e; Sound s;
    if (fromText(t, e)) { const juce::ScopedLock l(patchLock); ens = e; all = false; focus(0, 0, 0); sent(); return {}; } if (fromText(t, s)) { edit([&](Slot& x) { x.on = true; x.sound = s; }); return {}; } return "Not a BrioCon file";
}
bool BrioConProcessor::save(const juce::File& f, bool whole) { return f.replaceWithText(whole ? toText(ens) : toText(sound())); }
void BrioConProcessor::tapeDo(const std::function<void(Recorder&)>& f) { const juce::SpinLock::ScopedLockType l(tapeLock); f(tape); }
void BrioConProcessor::setParam(const String& id, float v) { if (auto* p = apvts.getParameter(id)) { p->beginChangeGesture(); p->setValueNotifyingHost(p->convertTo0to1(v)); p->endChangeGesture(); } }

// ---- saved with the song
void BrioConProcessor::getStateInformation(juce::MemoryBlock& mb) {
    const juce::ScopedLock l(patchLock); auto s = apvts.copyState(); s.setProperty("program", program, nullptr); s.setProperty("ensemble", String(toText(ens)), nullptr); s.setProperty("scale", editorScale.load(), nullptr); s.setProperty("all", all, nullptr); s.setProperty("part", sec * 4 + slot, nullptr);
    Recorder t; { const juce::SpinLock::ScopedLockType k(tapeLock); for (size_t i = 0; i < 4; ++i) t.track[i].assign(tape.track[i].begin(), tape.track[i].end()); t.length = tape.length; t.mute = tape.mute; } s.setProperty("tape_tempo", tapeTempo, nullptr); s.setProperty("sequence", sequence.load(), nullptr);
    juce::StringArray w; w.add(String(t.length, 6)); for (size_t i = 0; i < 4; ++i) { w.add(String((int) t.mute[i])); w.add(String((int) t.track[i].size())); for (auto& p : t.track[i]) { w.add(String(p.beat, 6)); w.add(String(p.manual * 256 + p.note + (p.on ? 512 : 0))); w.add(String(p.velocity, 3)); } } s.setProperty("tape", w.joinIntoString(" "), nullptr);
    learned.save(s); if (auto x = s.createXml()) copyXmlToBinary(*x, mb);
}
void BrioConProcessor::setStateInformation(const void* d, int n) {
    auto x = getXmlFromBinary(d, n); if (!x || !x->hasTagName(apvts.state.getType())) return; const juce::ScopedLock l(patchLock); auto s = juce::ValueTree::fromXml(*x);
    program = juce::jlimit(0, getNumPrograms() - 1, (int) s.getProperty("program", 0)); editorScale = juce::jlimit(0.f, 2.f, (float) s.getProperty("scale", 0.f)); Ensemble e; if (fromText(s.getProperty("ensemble").toString().toStdString(), e)) ens = e; all = (bool) s.getProperty("all", true); oscSolo = false;
    Recorder t; auto w = juce::StringArray::fromTokens(s.getProperty("tape").toString(), " ", ""); int at = 0; const auto num = [&] { const double v = at < w.size() ? w[at].getDoubleValue() : 0; ++at; return std::isfinite(v) ? v : 0.; };
    t.length = juce::jlimit(0., 1e6, num()); for (size_t i = 0; i < 4 && at < w.size(); ++i) { t.mute[i] = num() > .5; const int k = juce::jlimit(0, (int) Recorder::kMost, (int) num()); for (int j = 0; j < k && at + 2 < w.size(); ++j) { Keypress p; p.beat = juce::jlimit(0., 1e6, num()); const int c = juce::jlimit(0, 1023, (int) num()); p.manual = (juce::uint8) (c >> 8 & 1); p.note = (juce::uint8) (c & 127); p.on = c >= 512; p.velocity = juce::jlimit(0.f, 1.f, (float) num()); t.track[i].push_back(p); } }
    { const juce::SpinLock::ScopedLockType k(tapeLock); std::swap(tape.track, t.track); tape.length = t.length; tape.mute = t.mute; } sequence = juce::jlimit(0, sequences() - 1, (int) s.getProperty("sequence", 0)); tapeCommand = 3; tapeTempo = juce::jlimit(0.f, 300.f, (float) s.getProperty("tape_tempo", 0.f));
    learned.load(s); for (auto* p : { "ensemble", "tape" }) s.removeProperty(p, nullptr); apvts.replaceState(s); const int part = juce::jlimit(0, 15, (int) s.getProperty("part", 0)); focus(part / 4, part % 4, 0); sent();
}
juce::AudioProcessorEditor* BrioConProcessor::createEditor() { return new BrioConEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new BrioConProcessor(); }
