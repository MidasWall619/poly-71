// Drives the plugin like a host would.   hosttest [folder for panel pictures]
#include "LearnChecks.h"
#include "plugin/PluginProcessor.h"
#include "plugin/PluginEditor.h"
#include <cstdio>
static int bad = 0;
static void check(const char* what, bool ok, const juce::String& got = {}) { std::printf("%s  %s %s\n", ok ? "ok  " : "FAIL", what, got.toRawUTF8()); bad += !ok; }
struct Rig {
    BrioConProcessor p; juce::AudioBuffer<float> b { 2, 512 }; juce::MidiBuffer m;
    Rig() { p.setRateAndBufferSizeDetails(48000, 512); p.prepareToPlay(48000, 512); }
    double run(int blocks) { double pk = 0; for (int i = 0; i < blocks; ++i) { p.processBlock(b, m); m.clear(); pk = juce::jmax(pk, (double) b.getMagnitude(0, 512)); } return pk; }
    void note(int n, bool on, int ch = 1) { m.addEvent(on ? juce::MidiMessage::noteOn(ch, n, (juce::uint8) 100) : juce::MidiMessage::noteOff(ch, n), 0); }
};
static void picture(juce::Component& c, const juce::File& f) { const auto img = c.createComponentSnapshot(c.getLocalBounds(), true, 1.5f); f.deleteFile(); juce::FileOutputStream out(f); juce::PNGImageFormat().writeImageToStream(img, out); }
int main(int argc, char** argv) {
    juce::ScopedJuceInitialiser_GUI gui; const juce::File folder = argc > 1 ? juce::File(juce::String(argv[1])) : juce::File();
    { Rig r; check("silent until played", r.run(20) < 1e-4); double lo = 9, chord = 0; juce::String loud; for (int i = 0; i < r.p.getNumPrograms(); ++i) { r.p.setCurrentProgram(i); r.run(1); r.note(57, true); lo = juce::jmin(lo, r.run(60)); r.note(57, false); r.run(20); for (int n : { 48, 55, 60, 64 }) r.note(n, true); if (const double c = r.run(60); c > chord) { chord = c; loud = r.p.getProgramName(i); } for (int n : { 48, 55, 60, 64 }) r.note(n, false); r.m.addEvent(juce::MidiMessage::allSoundOff(1), 1); r.run(4); } check("every program sounds", lo > .02, juce::String(lo, 3)); check("chords stay under full scale at the default volume", chord < 1, juce::String(chord, 2) + " " + loud); }
    { Rig r; r.p.setCurrentProgram(68); r.note(60, true, 2); check("channel 2 plays the upper keyboard", r.run(30) > .01); r.p.keys.noteOn(1, 40, 1); r.run(10); check("the on-screen keyboard plays", r.p.keys.isNoteOn(1, 40)); }
    { Rig r; r.p.setCurrentProgram(71); r.p.editOsc([](ads::Osc& o) { o.ratio = 3.5f; o.phase = .25f; }); r.p.setParam("sv_table", 2); r.p.setParam("ul_arp", 1); r.p.tapeDo([](ads::Recorder& t) { t.track[2].push_back({ 1.5, 1, 60, true, 1 }); t.length = 8; t.mute[1] = true; }); juce::MemoryBlock s; r.p.getStateInformation(s); Rig q; q.p.setStateInformation(s.getData(), (int) s.getSize());
      check("saved state brings everything back", q.p.program == 71 && ads::toText(q.p.ens) == ads::toText(r.p.ens) && q.p.get("sv_table") == 2 && q.p.get("ul_arp") > .5f && q.p.tape.track[2].size() == 1 && q.p.tape.track[2][0].beat == 1.5 && q.p.tape.track[2][0].manual == 1 && q.p.tape.length == 8 && q.p.tape.mute[1]); }
    { Rig r; r.p.setCurrentProgram(49); const auto f = juce::File::createTempFile("briocon"); r.p.save(f, false); Rig q; check("a voice file loads", q.p.load(f).isEmpty() && q.p.sound().name == "SAXYFM"); r.p.save(f, true); check("so does an ensemble", q.p.load(f).isEmpty()); f.replaceWithText("nonsense"); check("a wrong file is refused", q.p.load(f).isNotEmpty()); f.deleteFile(); }
    {   // every button, pressed twice, on several voices, while notes sound
        Rig r; std::unique_ptr<juce::AudioProcessorEditor> ed(r.p.createEditor()); auto& pn = dynamic_cast<BrioConEditor*>(ed.get())->panel; bool fine = true; int n = 0; for (int prog : { 48, 25, 71 }) { r.p.setCurrentProgram(prog); for (auto& l : pn.lamps) { if (l->id == "load" || l->id == "save" || l->id == "ensfinish") continue; for (int k = 0; k < 2; ++k) { r.note(50 + n % 20, n % 2 == 0, 1 + n % 3); pn.press(l->id, n % 5 == 0); const double x = r.run(2); fine &= std::isfinite(x) && x < 8; ++n; } } } check("every button can be pressed at any time", fine, juce::String(n));
        r.p.setCurrentProgram(0); pn.press("no", false); pn.intoPart = false; pn.press("n5", false); pn.press("n5", false); check("typing 55 brings BRASS1", r.p.sound().name == "BRASS1"); pn.press("part3", false); pn.press("slot1", false); pn.press("n2", false); pn.press("n5", false); check("typing into a part changes only that part", r.p.ens.sec[3].slot[1].on && r.p.ens.sec[3].slot[1].sound.name == "BELL1" && !r.p.ens.sec[0].slot[1].on);
        pn.press("allkeys", false); pn.press("normal", false); r.p.keys.reset(); r.p.panic = true; r.run(4); pn.timerCallback(); pn.chord[0].clear(); for (int k : { 50, 54, 57 }) r.note(k, true); r.run(1); pn.timerCallback(); pn.press("couple", false); check("INTERVAL COUPLE keeps the played chord", r.p.ens.sec[2].chord == std::vector<int> { 0, 4, 7 }); for (int k : { 50, 54, 57 }) r.note(k, false); r.run(1); pn.timerCallback(); pn.press("split", false); r.note(67, true); r.run(1); pn.timerCallback(); check("KEYBOARD SPLIT takes the next key", juce::roundToInt(r.p.get("split_lower")) == 67); }
    if (argc > 1) for (int k = 0; k < 6; ++k) {
        Rig r; static const int prog[6] = { 55, 43, 48, 68, 71, 49 }; r.p.setCurrentProgram(prog[k]); for (int n : { 48, 55, 60, 64 }) r.note(n, true); r.note(72, true, 2); r.run(20); std::unique_ptr<juce::AudioProcessorEditor> ed(r.p.createEditor()); ed->setSize(ui::kW, ui::kH); auto& pn = dynamic_cast<BrioConEditor*>(ed.get())->panel; if (k == 5) r.p.focus(0, 0, 1); pn.open(k); pn.hold = 0; pn.timerCallback(); static const char* const n[6] = { "envelope", "routing", "voices", "parts", "setup", "service" }; picture(*ed, folder.getChildFile("panel-" + juce::String(n[k]) + ".png"));
    }
    bad += learnChecks<BrioConProcessor>("BrioCon", folder);
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
