// Drives the plugin like a host would.   hosttest [folder for panel pictures]
#include "LearnChecks.h"
#include "plugin/PluginProcessor.h"
#include "plugin/PluginEditor.h"
#include <cstdio>
static int bad = 0;
static void check(const char* what, bool ok, const juce::String& got = {}) { std::printf("%s  %s %s\n", ok ? "ok  " : "FAIL", what, got.toRawUTF8()); bad += !ok; }
struct Rig {
    QuadPhaseProcessor p; juce::AudioBuffer<float> b{2, 512}; juce::MidiBuffer m; double t = 0; float l = 0, r = 0;
    Rig() { p.setRateAndBufferSizeDetails(48000, 512); p.prepareToPlay(48000, 512); }
    float run(int blocks, float right = 1) { float pk = 0; l = r = 0; for (int i = 0; i < blocks; ++i) { for (int k = 0; k < 512; ++k, ++t) { const float s = .1f * (float)(std::sin(t * .02) + std::sin(t * .071) + std::sin(t * .23)); b.setSample(0, k, s); b.setSample(1, k, s * right); } p.processBlock(b, m); l = juce::jmax(l, b.getMagnitude(0, 0, 512)); r = juce::jmax(r, b.getMagnitude(1, 0, 512)); pk = juce::jmax(l, r); } return pk; }
};
int main(int argc, char** argv) {
    juce::ScopedJuceInitialiser_GUI gui;
    { Rig r; float lo = 9, hi = 0; for (int i = 0; i < r.p.getNumPrograms(); ++i) { r.p.setCurrentProgram(i); r.run(40); const float pk = r.run(150); lo = juce::jmin(lo, pk); hi = juce::jmax(hi, pk); } check("every preset passes sound at a sane level (input peak 0.3)", lo > .1f && hi < 1.f, juce::String(lo, 2) + " to " + juce::String(hi, 2)); }
    { Rig r; bool ok = true; for (int i = 0; i < r.p.getNumPrograms(); ++i) { r.p.setCurrentProgram(i); const auto a = r.p.read(), b = qp::build(qp::presets()[(size_t)i]); ok &= a.quad == b.quad; for (int k = 0; k < 4; ++k) ok &= std::abs(a.gen[k].rate - b.gen[k].rate) < 1e-4 && a.gen[k].square == b.gen[k].square && std::abs(a.ph[k].depth - b.ph[k].depth) < 1e-4 && std::abs(a.ph[k].feedback - b.ph[k].feedback) < 1e-4 && a.ph[k].source == b.ph[k].source && a.ph[k].sync == b.ph[k].sync && a.ph[k].input == b.ph[k].input && a.ph[k].on == b.ph[k].on; } check("presets arrive in the engine unchanged", ok); }
    { Rig r; r.p.setCurrentProgram(9); r.run(100, 0); r.run(20, 0); check("true stereo pair: a left-only track stays left", r.l > .05f && r.r < 1e-4f, juce::String(r.l, 3) + " / " + juce::String(r.r, 5)); }
    { Rig r; r.p.setCurrentProgram(10); r.p.setParam("fbC", 3.3f); r.p.setParam("quad", 0); juce::MemoryBlock s; r.p.getStateInformation(s); Rig q; q.p.setStateInformation(s.getData(), (int)s.getSize()); check("saved state comes back", q.p.getCurrentProgram() == 10 && std::abs(q.p.get("fbC") - 3.3f) < 1e-3 && q.p.get("quad") < .5f && q.p.get("srcD") > 2.5f); }
    { Rig r; r.p.setCurrentProgram(7); for (int i = 0; i < 40; ++i) { r.p.setParam("quad", (float)(i & 1)); r.p.setParam("inB", (float)(i % 3)); r.p.setParam("fbA", (float)(i % 11)); if (r.run(3) > 2.f) { check("switching while playing stays bounded", false); break; } } check("switching while playing", true); }
    if (argc > 1) for (int k : {7, 2}) {
        Rig r; r.p.setCurrentProgram(k); r.run(60); std::unique_ptr<juce::AudioProcessorEditor> ed(r.p.createEditor()); ed->setSize(Panel::W, Panel::H); const auto img = ed->createComponentSnapshot(ed->getLocalBounds(), true, 2.f);
        juce::FileOutputStream out(juce::File(juce::String(argv[1])).getChildFile(k == 7 ? "panel-quad-phase.png" : "panel-bi-phase.png")); out.setPosition(0); out.truncate(); juce::PNGImageFormat().writeImageToStream(img, out);
    }
    bad += learnChecks<QuadPhaseProcessor>("Quad-Phase", argc > 1 ? juce::File(juce::String(argv[1])) : juce::File());
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
