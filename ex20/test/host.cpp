// Drives the plugin like a host would.   hosttest [folder for panel pictures]
#include "LearnChecks.h"
#include "plugin/PluginProcessor.h"
#include "plugin/PluginEditor.h"
#include <cstdio>
static int bad = 0;
static void check(const char* what, bool ok, const juce::String& got = {}) { std::printf("%s  %s %s\n", ok ? "ok  " : "FAIL", what, got.toRawUTF8()); bad += !ok; }
struct Rig {
    ZwanzigerProcessor p; juce::AudioBuffer<float> b { 2, 512 }; juce::MidiBuffer m;
    Rig() { p.setRateAndBufferSizeDetails(48000, 512); p.prepareToPlay(48000, 512); }
    double run(int blocks) { double pk = 0; for (int i = 0; i < blocks; ++i) { p.processBlock(b, m); m.clear(); pk = juce::jmax(pk, (double) b.getMagnitude(0, 512)); } return pk; }
    void note(int n, bool on, int v = 100) { m.addEvent(on ? juce::MidiMessage::noteOn(1, n, (juce::uint8) v) : juce::MidiMessage::noteOff(1, n), 0); }
};
int main(int argc, char** argv) {
    juce::ScopedJuceInitialiser_GUI gui;
    { Rig r; check("silent until played", r.run(20) < 1e-4); double lo = 9, hi = 0, chord = 0; for (int i = 0; i < r.p.getNumPrograms(); ++i) { r.p.setCurrentProgram(i); r.run(1); r.note(57, true); const double pk = r.run(60); lo = juce::jmin(lo, pk); hi = juce::jmax(hi, pk); r.note(57, false); r.run(300); for (int n : { 48, 55, 60, 64 }) r.note(n, true, 127); chord = juce::jmax(chord, r.run(90)); for (int n : { 48, 55, 60, 64 }) r.note(n, false); r.run(400); } check("every program sounds", lo > .01, juce::String(lo, 3) + " to " + juce::String(hi, 3)); check("loud chords stay under full scale at the default volume", chord < 1, juce::String(chord, 2)); check("silent again after release", r.run(100) < .001); }
    { Rig r; r.p.keys.noteOn(1, 60, .8f); check("the on-screen keyboard plays", r.run(20) > .005); }
    { Rig r; r.p.setCurrentProgram(7); r.p.patch.layer[0].bar[3] = .37f; r.p.patch.filter.t1 = 77; r.p.patchChanged(); r.p.setParam("cutoff", 33); r.p.setParam("curve", 2); juce::MemoryBlock s; r.p.getStateInformation(s); Rig q; q.p.setStateInformation(s.getData(), (int) s.getSize());
      check("saved state brings back an edited sound", q.p.program == 7 && std::abs(q.p.patch.layer[0].bar[3] - .37f) < 1e-3 && q.p.patch.filter.t1 == 77 && q.p.patch.name == r.p.patch.name && (int) q.p.get("cutoff") == 33 && (int) q.p.get("curve") == 2 && patchToTree(q.p.patch).isEquivalentTo(patchToTree(r.p.patch))); }
    { Rig r; r.p.setCurrentProgram(4); const auto f = juce::File::createTempFile("syx"); check("voice data saves", r.p.saveSysex(f)); Rig q; check("and loads", q.p.loadSysex(f).isEmpty() && q.p.bankIndex == 0); q.run(1); q.note(60, true); check("a loaded voice plays", q.run(60) > .01);
      juce::MemoryBlock s; q.p.getStateInformation(s); Rig t; t.p.setStateInformation(s.getData(), (int) s.getSize()); check("loaded voices are kept in the song", t.p.bankIndex == 0 && t.p.bank.size() == 1); f.replaceWithText("not voice data"); check("a wrong file is refused", t.p.loadSysex(f).isNotEmpty() && t.p.bankIndex == 0); f.deleteFile(); }
    if (argc > 1) for (int k = 0; k < 3; ++k) {
        Rig r; r.p.setCurrentProgram(k == 0 ? 0 : k == 1 ? 6 : 2); for (int n : { 48, 55, 60, 64 }) r.note(n, true); r.run(4); std::unique_ptr<juce::AudioProcessorEditor> ed(r.p.createEditor()); ed->setSize(ui::kW, ui::kH); auto& pn = dynamic_cast<ZwanzigerEditor*>(ed.get())->panel; pn.select(k == 0 ? ui::Harmonics : k == 1 ? ui::FilterPage : ui::Play, 0); pn.hold = 0; pn.note = {}; if (k == 1) { pn.bank.hover = 1; } pn.timerCallback();
        const auto img = ed->createComponentSnapshot(ed->getLocalBounds(), true, 2.f); juce::FileOutputStream out(juce::File(juce::String(argv[1])).getChildFile("panel-" + juce::String(k == 0 ? "harmonics" : k == 1 ? "filter" : "play") + ".png")); out.setPosition(0); out.truncate(); juce::PNGImageFormat().writeImageToStream(img, out);
    }
    bad += learnChecks<ZwanzigerProcessor>("Zwanziger", argc > 1 ? juce::File(juce::String(argv[1])) : juce::File());
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
