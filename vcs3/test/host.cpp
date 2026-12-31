// Drives the plugin like a host and a hand would.   hosttest [folder for panel pictures]
#include "LearnChecks.h"
#include "plugin/PluginProcessor.h"
#include "plugin/PluginEditor.h"
#include <cstdio>
static int bad = 0;
static void check(const char* what, bool ok, const juce::String& got = {}) { std::printf("%s  %s %s\n", ok ? "ok  " : "FAIL", what, got.toRawUTF8()); bad += !ok; }
struct Rig {
    DeodarProcessor p; juce::AudioBuffer<float> b { 2, 512 }; juce::MidiBuffer m; bool feed = false; Rig() { p.setRateAndBufferSizeDetails(48000, 512); p.prepareToPlay(48000, 512); }
    double run(int blocks) { double pk = 0; for (int i = 0; i < blocks; ++i) { b.clear(); if (feed) for (int c = 0; c < 2; ++c) for (int s = 0; s < 512; ++s) b.setSample(c, s, .4f * std::sin((float) (i * 512 + s) * .03f)); p.processBlock(b, m); m.clear(); pk = juce::jmax(pk, (double) b.getMagnitude(0, 512)); } return pk; }
    void note(int n, bool on) { m.addEvent(on ? juce::MidiMessage::noteOn(1, n, (juce::uint8) 100) : juce::MidiMessage::noteOff(1, n), 0); }
};
struct Hand {                                                   // a mouse
    ui::Bench& b; ui::Panel& panel; juce::Time t = juce::Time::getCurrentTime();
    juce::MouseEvent at(ui::Pt p, ui::Pt down, bool moved, int mods = juce::ModifierKeys::leftButtonModifier) { return { juce::Desktop::getInstance().getMainMouseSource(), p, juce::ModifierKeys(mods), 0, 0, 0, 0, 0, &b, &b, t, down, t, 1, moved }; }
    void grab(ui::Pt a) { b.mouseDown(at(a, a, false)); } void carry(ui::Pt a, ui::Pt z) { for (int i = 1; i <= 12; ++i) { b.mouseDrag(at(a + (z - a) * ((float) i / 12), a, true)); b.tick(); } for (int i = 0; i < 8; ++i) b.tick(); }
    void drop(ui::Pt a, ui::Pt z) { b.mouseUp(at(z, a, a != z)); for (int i = 0; i < 6; ++i) b.tick(); } void drag(ui::Pt a, ui::Pt z) { grab(a); carry(a, z); drop(a, z); } void click(ui::Pt a) { grab(a); drop(a, a); }
};
static void picture(juce::Component& c, const char* folder, const juce::String& name) { const auto img = c.createComponentSnapshot(c.getLocalBounds(), true, 1.25f); juce::FileOutputStream out(juce::File(juce::String(folder)).getChildFile(name)); out.setPosition(0); out.truncate(); juce::PNGImageFormat().writeImageToStream(img, out); }
int main(int argc, char** argv) {
    using namespace vcs; juce::ScopedJuceInitialiser_GUI gui;
    { Rig r; int quiet = 0; double loud = 0; for (int i = 0; i < r.p.getNumPrograms(); ++i) { r.p.setCurrentProgram(i); r.feed = presets()[(size_t) i].group == "Treat a sound"; r.run(1); r.note(60, true); const double v = r.run(150); r.note(60, false); r.run(40); loud = juce::jmax(loud, v); if (v < .03 && presets()[(size_t) i].group != "Empty") { ++quiet; std::printf("      %s %.3f\n", r.p.getProgramName(i).toRawUTF8(), v); } } check("every preset sounds", quiet == 0); check("none goes past the guard", loud < 1.31, juce::String(loud, 2)); }
    { Rig r; r.p.keys.noteOn(1, 60, .8f); check("the on-screen keyboard plays", r.run(100) > .02); }
    { Rig r; r.p.setCurrentProgram(0); r.run(60); const double before = r.run(60); auto b = r.p.board(); b.cable[pKeyGate][sAttack] = false; r.p.rewire(b); r.note(60, true); check("without the contact cable the keys stay silent", r.run(100) < .02 && before < .02); r.p.undo(); check("undo plugs it in again", r.p.board().cable[pKeyGate][sAttack] && r.run(60) > .05); }
    { Rig r; r.p.setCurrentProgram(3); auto b = r.p.board(); b.pin[5][9] = Green; b.pin[0][1] = Red; b.cable[pOut2][sIn1] = true; r.p.rewire(b); r.p.set(FFreq, 3.25); r.p.set(Volume, 5); juce::MemoryBlock s; r.p.getStateInformation(s); Rig q; q.p.setStateInformation(s.getData(), (int) s.getSize()); check("pins, cables and knobs are kept in the song", q.p.board() == b && std::abs(q.p.get(FFreq) - 3.25) < 1e-3 && q.p.getCurrentProgram() == 3 && std::abs(q.p.get(O2Freq) - r.p.get(O2Freq)) < 1e-4); q.p.setCurrentProgram(5); check("a preset keeps your volume", std::abs(q.p.get(Volume) - 5) < 1e-3); q.p.choose(6); q.p.undo(); check("undo brings back the patch before a preset", q.p.getCurrentProgram() == 5 && q.p.board() == Board { presets()[5].patch.pin, presets()[5].patch.cable }); }
    { Rig r; r.p.setCurrentProgram(0); r.p.set(In2, 4); r.p.set(O1Freq, 5.03); check("TUNE works", r.p.tune() && std::abs(Engine::tracking(r.p.patch(), cO1) - 1) < .002, juce::String(Engine::tracking(r.p.patch(), cO1), 4)); r.p.undo(); check("and can be undone", std::abs(r.p.get(In2) - 4) < 1e-3); }
    {   // hands on the panel
        Rig r; std::unique_ptr<juce::AudioProcessorEditor> ed(r.p.createEditor()); ed->setSize(ui::kW, ui::kH); auto& pn = dynamic_cast<DeodarEditor*>(ed.get())->panel; pn.stopTimer(); Hand h { pn.bench, pn }; const int empty = r.p.getNumPrograms() - 1; r.p.setCurrentProgram(empty); pn.bench.tick(); const auto pinAt = [&](int a, int b) { return (int) r.p.board().pin[(size_t) a][(size_t) b]; };
        h.drag(ui::bowl(Red), ui::hole(1, 7) + ui::Pt(5, -4)); check("a pin from the tray lands in the hole", pinAt(1, 7) == Red && r.p.board().pins() == 1); h.drag(ui::hole(1, 7), ui::hole(3, 1)); check("it can be moved", pinAt(3, 1) == Red && r.p.board().pins() == 1); r.p.undo(); pn.bench.tick(); check("moving is one step to undo", pinAt(1, 7) == Red && r.p.board().pins() == 1);
        h.click(ui::hole(1, 7)); check("a click does not lose the pin", pinAt(1, 7) == Red); h.click(ui::hole(9, 1)); check("a click on an empty hole adds one", pinAt(9, 1) == Red); h.drag(ui::hole(9, 1), { 700, 800 }); check("a pin dropped on the floor is out", r.p.board().pins() == 1); h.drag(ui::hole(1, 7), ui::bowl(White)); check("a pin goes back into the tray", r.p.board().pins() == 0);
        h.drag(ui::plugAt(pOut1), ui::socketAt(sIn1)); check("a cable can be plugged in", r.p.board().cable[pOut1][sIn1]); h.drag(ui::socketAt(sIn1), ui::socketAt(sAttack)); check("and moved to another socket", r.p.board().cable[pOut1][sAttack] && !r.p.board().cable[pOut1][sIn1]); h.drag(ui::socketAt(sAttack), { 300, 400 }); check("and pulled out", !r.p.board().cable[pOut1][sAttack]); h.drag(ui::socketAt(sIn2), { 300, 400 }); h.drag(ui::socketAt(sIn2), ui::plugAt(pOut2)); check("a cable can start at an input", r.p.board().cable[pOut2][sIn2]); { const auto was = r.p.board(); h.click(ui::socketAt(sIn2)); check("a click on a plug leaves it in", r.p.board() == was); }
        pn.stick.move({ .5f, -.4f }); check("the stick moves its two controls", std::abs(r.p.get(StickX) - .5) < 1e-3 && std::abs(r.p.get(StickY) + .4) < 1e-3); pn.attack.press(true); r.run(20); check("the attack button lights", r.p.lamp); pn.attack.press(false);
        if (argc > 1) {
            const auto settle = [&] { pn.bench.mouseExit(h.at({}, {}, false)); for (int i = 0; i < 160; ++i) pn.timerCallback(); }; r.p.choose(0); r.note(48, true); r.run(30); settle(); picture(*ed, argv[1], "panel-bass.png");
            h.grab(ui::bowl(Green)); h.carry(ui::bowl(Green), ui::hole(6, 7) + ui::Pt(40, 30)); h.carry(ui::hole(6, 7) + ui::Pt(40, 30), ui::hole(6, 7) + ui::Pt(6, 6)); for (int i = 0; i < 6; ++i) pn.timerCallback(); picture(*ed, argv[1], "panel-pin.png"); h.drop(ui::bowl(Green), ui::hole(6, 7));
            r.p.choose(16); settle(); h.grab(ui::plugAt(pOut2)); h.carry(ui::plugAt(pOut2), { 330, 830 }); for (int i = 0; i < 6; ++i) pn.timerCallback(); pn.stick.move({ -.6f, .7f }); for (int i = 0; i < 6; ++i) pn.timerCallback(); picture(*ed, argv[1], "panel-cable.png"); h.drop(ui::plugAt(pOut2), ui::socketAt(sIn1));
        }
    }
    bad += learnChecks<DeodarProcessor>("Deodar", argc > 1 ? juce::File(juce::String(argv[1])) : juce::File());
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
