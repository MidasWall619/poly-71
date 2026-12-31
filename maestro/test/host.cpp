// Drives the plugin like a host would.   hosttest [folder for panel pictures]
#include "LearnChecks.h"
#include "plugin/PluginProcessor.h"
#include "plugin/PluginEditor.h"
#include <cstdio>
#include <cstring>
static int bad = 0;
static void check(const char* what, bool ok, const juce::String& got = {}) { std::printf("%s  %s %s\n", ok ? "ok  " : "FAIL", what, got.toRawUTF8()); bad += !ok; }
struct Rig {
    MaestroProcessor p; juce::AudioBuffer<float> b{2, 512}; juce::MidiBuffer m; double rate = 48000;
    Rig() { p.setRateAndBufferSizeDetails(rate, 512); p.prepareToPlay(rate, 512); }
    double run(int blocks) { double pk = 0; for (int i = 0; i < blocks; ++i) { p.processBlock(b, m); m.clear(); pk = juce::jmax(pk, (double)b.getMagnitude(0, 512)); } return pk; }
    void note(int n, bool on) { m.addEvent(on ? juce::MidiMessage::noteOn(1, n, (juce::uint8)100) : juce::MidiMessage::noteOff(1, n), 0); }
};
int main(int argc, char** argv) {
    juce::ScopedJuceInitialiser_GUI gui;
    { Rig r; check("silent until played", r.run(20) < 1e-4); double lo = 9, hi = 0; for (int i = 0; i < 20; ++i) { r.p.setCurrentProgram(i); r.note(57, true); const double pk = r.run(30); lo = juce::jmin(lo, pk); hi = juce::jmax(hi, pk); r.note(57, false); r.run(60); } check("all 20 programs sound, at sane levels", lo > .05 && hi < .6, juce::String(lo, 2) + " to " + juce::String(hi, 2)); check("silent again after release", r.run(100) < .02); }
    { Rig r; r.p.setCurrentProgram(6); for (int n : {48, 55, 60, 64}) r.note(n, true); const double pk = r.run(100); check("a four-note chord does not clip at the default volume", pk < 1, juce::String(pk, 2)); }
    { Rig r; r.p.setCurrentProgram(6); r.p.setParam("decay", 0); r.m.addEvent(juce::MidiMessage::controllerEvent(1, 64, 127), 0); r.note(60, true); r.run(20); r.note(60, false); const double held = r.run(60); r.m.addEvent(juce::MidiMessage::controllerEvent(1, 64, 0), 0); r.run(60); check("sustain pedal holds and lets go", held > .05 && r.run(10) < .01); }
    { Rig r; r.p.keys.noteOn(1, 60, .8f); const double a = r.run(20); r.p.keys.noteOff(1, 60, 0); check("the on-screen keyboard plays", a > .05); }
    { Rig r; r.m.addEvent(juce::MidiMessage::pitchWheel(1, 16383), 0); r.m.addEvent(juce::MidiMessage::controllerEvent(1, 1, 127), 0); r.run(1); check("wheels move the joystick", r.p.shownBend == 1.f && r.p.shownStick == 1.f); }
    { Rig r; r.p.setCurrentProgram(17); r.p.setParam("cutoff", 3.3f); r.p.english = true; juce::MemoryBlock s; r.p.getStateInformation(s); Rig q; q.p.setStateInformation(s.getData(), (int)s.getSize()); check("saved state comes back", q.p.getCurrentProgram() == 17 && std::abs(q.p.get("cutoff") - 3.3f) < 1e-3 && q.p.english); }
    { Rig a, b; for (auto& m : kModInfo) b.p.setParam(juce::String(m.id) + "_a", 10); bool same = true; for (int prog : {0, 6, 11, 17}) { for (auto* r : {&a, &b}) { r->p.setCurrentProgram(prog); r->note(57, true); } for (int i = 0; i < 40; ++i) { a.run(1); b.run(1); same &= std::memcmp(a.b.getReadPointer(0), b.b.getReadPointer(0), 512 * sizeof(float)) == 0; } }
      check("mods off: stock sound to the last bit", same && !b.p.anyMod()); }
    { Rig r; r.p.setParam("m_sub_on", 1); r.p.setParam("m_sub_a", 8); r.p.modsOpen = true; juce::MemoryBlock s; r.p.getStateInformation(s); Rig q; q.p.setStateInformation(s.getData(), (int)s.getSize()); check("mods come back with the song", q.p.anyMod() && std::abs(q.p.get("m_sub_a") - 8) < 1e-3 && q.p.modsOpen);
      auto x = juce::AudioProcessor::getXmlFromBinary(s.getData(), (int)s.getSize()); for (int i = x->getNumChildElements(); --i >= 0;) if (x->getChildElement(i)->getStringAttribute("id").startsWith("m_")) x->removeChildElement(x->getChildElement(i), true); juce::MemoryBlock old; juce::AudioProcessor::copyXmlToBinary(*x, old); Rig o; o.p.setStateInformation(old.getData(), (int)old.getSize()); check("a song saved before the mods loads with them off", !o.p.anyMod()); }
    if (argc > 1) for (int en = 0; en < 4; ++en) {
        Rig r; const bool mods = en > 1; r.p.english = en & 1; r.p.modsOpen = mods; if (mods) for (int i : {0, 1, 4}) r.p.setParam(juce::String(kModInfo[i].id) + "_on", 1); r.p.setCurrentProgram(en & 1 ? 16 : 7); if (en == 1) { r.p.setParam("arp_start", 1); r.p.setParam("arp_back", 1); r.p.uiBend = .6f; r.p.uiStick = .5f; } r.p.setParam("chorus", 4); for (int n : {48, 55, 58, 64}) r.note(n, true); r.run(2);
        std::unique_ptr<juce::AudioProcessorEditor> ed(r.p.createEditor()); ed->setSize(ui::kW, ui::kH); const auto img = ed->createComponentSnapshot(ed->getLocalBounds(), true, 2.f);
        juce::FileOutputStream out(juce::File(juce::String(argv[1])).getChildFile(juce::String(mods ? "mods-" : "panel-") + (en & 1 ? "english.png" : "russian.png"))); out.setPosition(0); out.truncate(); juce::PNGImageFormat().writeImageToStream(img, out);
    }
    bad += learnChecks<MaestroProcessor>("Dirizhor", argc > 1 ? juce::File(juce::String(argv[1])) : juce::File());
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
