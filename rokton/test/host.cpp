// Drives the plugin like a host would.   hosttest [folder for panel pictures]
#include "LearnChecks.h"
#include "plugin/PluginProcessor.h"
#include "plugin/PluginEditor.h"
#include <cstdio>
static int bad = 0;
static void check(const char* what, bool ok, const juce::String& got = {}) { std::printf("%s  %s %s\n", ok ? "ok  " : "FAIL", what, got.toRawUTF8()); bad += !ok; }
struct Host : juce::AudioPlayHead {
    double ppq = 0, bpm = 120; bool playing = false;
    juce::Optional<PositionInfo> getPosition() const override { PositionInfo p; p.setBpm(bpm); p.setPpqPosition(ppq); p.setIsPlaying(playing); return p; }
};
static int hitsOf(RoktonProcessor& p) { int n = 0; for (auto& h : p.hits) n += h; return n; }
static int notes(const rk::Bank& b, int slots) { int n = 0; for (int i = 0; i < slots; ++i) for (auto& r : b[(size_t)i].vel) for (auto& v : r) n += v > 0; return n; }
int main(int argc, char** argv) {
    juce::ScopedJuceInitialiser_GUI gui; Host host; RoktonProcessor p; p.setPlayHead(&host);
    juce::AudioBuffer<float> b(2, 512); juce::MidiBuffer m; double loudest = 0;
    auto blocks = [&](int n) { for (int i = 0; i < n; ++i) { p.processBlock(b, m); loudest = juce::jmax(loudest, (double)b.getMagnitude(0, 512)); if (host.playing) host.ppq += 512 * host.bpm / 60 / 48000; } };
    p.setRateAndBufferSizeDetails(48000, 512); p.prepareToPlay(48000, 512);
    const int perBar = notes(p.bank, 1);

    p.setParam("seq_run", 1); int h = hitsOf(p); blocks(750);                                     // 8 s = 4 bars at 120
    check("sequencer alone, 4 bars: every step once", hitsOf(p) - h == 4 * perBar, juce::String(hitsOf(p) - h) + " of " + juce::String(4 * perBar));
    p.setParam("seq_run", 0); blocks(1); host.playing = true; host.ppq = 0; host.bpm = 137; p.setParam("seq_run", 1); h = hitsOf(p);
    while (host.ppq < 32 - 1e-9) { const double left = (32 - host.ppq) * 60 / host.bpm * 48000; if (left < 512) break; blocks(1); }
    check("locked to a playing host, 8 bars at 137 BPM", std::abs(hitsOf(p) - h - 8 * perBar) <= 2, juce::String(hitsOf(p) - h) + " of " + juce::String(8 * perBar));
    h = hitsOf(p); host.ppq = 4; blocks(1); check("a jump back to a bar line plays its first step", hitsOf(p) > h);
    host.playing = false; blocks(20); h = hitsOf(p); blocks(200); check("stops when the host stops", hitsOf(p) == h && !p.seqPlaying);
    p.setParam("seq_run", 0); blocks(1);

    p.setParam("run", 1); p.setParam("rhythm", 0); h = hitsOf(p); host.bpm = 120; blocks(750); int want = 0;
    for (int v : {0, 4, 5, 6}) for (int s = 0; s < 32; ++s) want += rk::rhythms()[0].at(v, s) != '.';
    check("autorhythm plays connected channels only", hitsOf(p) - h == 2 * want, juce::String(hitsOf(p) - h) + " of " + juce::String(2 * want)); p.setParam("run", 0); blocks(1);

    bool same = true, all = true;
    for (int r = 0; r < 16; ++r) {
        p.setParam("rhythm", (float)r); p.slot = 0; const int used = p.copyRhythm(); int expect = 0; for (int v = 0; v < 7; ++v) for (int s = 0; s < rk::rhythms()[(size_t)r].length(); ++s) expect += rk::rhythms()[(size_t)r].at(v, s) != '.';
        all &= notes(p.bank, used) == expect; const auto before = p.exportMidi();
        juce::MemoryOutputStream out; before.writeTo(out); juce::MemoryInputStream in(out.getData(), out.getDataSize(), false); juce::MidiFile f; f.readFrom(in);
        auto music = [](const juce::MidiFile& x) { std::vector<std::tuple<double, int, int>> v; for (auto* e : *x.getTrack(0)) if (e->message.isNoteOn()) v.push_back({e->message.getTimeStamp(), e->message.getNoteNumber(), e->message.getVelocity()}); std::sort(v.begin(), v.end()); return v; };
        for (auto& s : p.bank) s.clear();
        const int back = p.importMidi(f); const auto after = p.exportMidi();      // the waltz may come back on a finer grid
        if (back < 1 || music(before) != music(after) || std::abs(before.getLastTimestamp() - after.getLastTimestamp()) > 1) { same = false; std::printf("      %s differs\n", rk::rhythms()[(size_t)r].en); }
    }
    check("all 16 factory rhythms copy to the grid whole", all); check("drag out, drop in: the same music comes back", same);

    p.setParam("bd_tone", 3.3f); p.slot = 1; juce::MemoryBlock state; p.getStateInformation(state); RoktonProcessor q; q.setStateInformation(state.getData(), (int)state.getSize());
    check("saved state restores knobs and patterns", std::abs(q.get("bd_tone") - 3.3f) < 1e-3 && q.slot == 1 && notes(q.bank, 4) == notes(p.bank, 4));
    m.addEvent(juce::MidiMessage::noteOn(1, 36, (juce::uint8)127), 0); loudest = 0; blocks(20); check("a note makes a sound", loudest > .05 && loudest < 1.2, juce::String(loudest, 2));
    for (int k = 0; k < p.getNumPrograms(); ++k) { p.setCurrentProgram(k); for (int n : {36, 38, 43, 47, 50, 49, 46}) m.addEvent(juce::MidiMessage::noteOn(1, n, (juce::uint8)110), 0); loudest = 0; blocks(100); check(kits()[(size_t)k].en, loudest > .1, "all seven together, peak " + juce::String(loudest, 2)); }

    // The mods: all off must be the stock sound to the last bit, whatever their knobs say; each one on must change it.
    auto record = [&](int mod, bool turnKnobs) { RoktonProcessor s; s.setRateAndBufferSizeDetails(48000, 512); if (turnKnobs) for (auto& i : kMods) for (auto& k : i.knob) if (k.id) s.setParam(k.id, k.hi);
        if (mod >= 0) s.setParam(juce::String(kMods[mod].id) + "_on", 1); s.prepareToPlay(48000, 512); std::vector<float> out; juce::AudioBuffer<float> x(2, 512); juce::MidiBuffer e;
        for (int i = 0; i < 60; ++i) { if (i % 20 == 0) for (int n : {36, 38, 47, 46, 49}) e.addEvent(juce::MidiMessage::noteOn(1, n, (juce::uint8)110), 0); s.processBlock(x, e); out.insert(out.end(), x.getReadPointer(0), x.getReadPointer(0) + 512); } return out; };
    const auto stock = record(-1, false); check("all mods off: identical to stock, wherever their knobs are", stock == record(-1, true));
    for (int i = 0; i < 8; ++i) { const auto y = record(i, false); double d = 0, r = 0, pk = 0; for (size_t k = 0; k < y.size(); ++k) { d += std::pow(y[k] - stock[k], 2); r += stock[k] * stock[k]; pk = juce::jmax(pk, (double)std::abs(y[k])); } check(kMods[i].name, d > .01 * r && pk < 1.5, "changes the sound by " + juce::String(100 * std::sqrt(d / r), 0) + "%, peak " + juce::String(pk, 2)); }

    if (argc > 1) for (int view = 0; view < 4; ++view) {
        const bool en = view & 1, mods = view & 2; RoktonProcessor s; s.english = en; if (mods) { s.unit = RoktonProcessor::ModsUnit; for (int i : {0, 5, 6}) s.setParam(juce::String(kMods[i].id) + "_on", 1); } s.setRateAndBufferSizeDetails(48000, 512); s.prepareToPlay(48000, 512); std::unique_ptr<juce::AudioProcessorEditor> ed(s.createEditor()); ed->setSize(1600, 890);
        const auto img = ed->createComponentSnapshot(ed->getLocalBounds(), true, 2.f); juce::FileOutputStream out(juce::File(juce::String(argv[1])).getChildFile(juce::String(mods ? "mods" : "panel") + (en ? "-english.png" : "-russian.png"))); out.setPosition(0); out.truncate(); juce::PNGImageFormat().writeImageToStream(img, out);
    }
    bad += learnChecks<RoktonProcessor>("Kachkanar", argc > 1 ? juce::File(juce::String(argv[1])) : juce::File());
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
