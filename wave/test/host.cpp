// Drives the plugin like a host would.   hosttest [folder for panel pictures]
#include "LearnChecks.h"
#include "plugin/PluginProcessor.h"
#include "plugin/PluginEditor.h"
#include <cstdio>
static int bad = 0;
static void check(const char* what, bool ok, const juce::String& got = {}) { std::printf("%s  %s %s\n", ok ? "ok  " : "FAIL", what, got.toRawUTF8()); bad += !ok; }
struct Rig {
    BrandungProcessor p; juce::AudioBuffer<float> b { 2, 512 }; juce::MidiBuffer m; Rig() { p.setRateAndBufferSizeDetails(48000, 512); p.prepareToPlay(48000, 512); }
    double run(int blocks) { double pk = 0; for (int i = 0; i < blocks; ++i) { p.processBlock(b, m); m.clear(); pk = juce::jmax(pk, (double) b.getMagnitude(0, 512)); } return pk; }
    void note(int n, bool on, int v = 100) { m.addEvent(on ? juce::MidiMessage::noteOn(1, n, (juce::uint8) v) : juce::MidiMessage::noteOff(1, n), 0); }
};
int main(int argc, char** argv) {
    juce::ScopedJuceInitialiser_GUI gui;
    { Rig r; const auto fade = [&] { for (int i = 0; i < 60 && r.run(50) > 1e-4; ++i) {} }; check("silent until played", r.run(20) < 1e-4); double lo = 9, chord = 0; for (int i = 0; i < r.p.getNumPrograms(); ++i) { r.p.setCurrentProgram(i); r.run(1); r.note(60, true); lo = juce::jmin(lo, r.run(200)); r.note(60, false); fade(); for (int n : { 48, 55, 60, 64, 67, 72 }) r.note(n, true, 127); const double now = r.run(200); if (now > .95) std::printf("      %s %.2f\n", r.p.getProgramName(i).toRawUTF8(), now); chord = juce::jmax(chord, now); for (int n : { 48, 55, 60, 64, 67, 72 }) r.note(n, false); fade(); }
      check("every program sounds", lo > .01, juce::String(lo, 3)); check("loud chords stay under full scale", chord < 1, juce::String(chord, 2)); check("silent again after release", r.run(100) < .001); }
    { Rig r; r.p.keys.noteOn(1, 60, .8f); check("the on-screen keyboard plays", r.run(100) > .005); }
    { Rig r; juce::MemoryBlock d(wave::kDumpBytes, true); for (int n = 0; n < 100; ++n) { const auto o = (size_t) n * 51; d[o] = (char) (n % 28 | 1 << 5); d[o + 1] = 0; d[o + 3] = (char) (n % 2 ? 0 : 1 << 6); } const auto f = juce::File::createTempFile("bin"); f.replaceWithData(d.getData(), d.getSize());
      check("a file of PPG programs loads", r.p.loadPrograms(f).isEmpty() && r.p.total() == r.p.getNumPrograms() + 100 && r.p.chosen() == r.p.getNumPrograms()); r.p.choose(r.p.getNumPrograms() + 9); check("they can be chosen", r.p.get("table") == 9 && r.p.get("keyb") == 1 && !r.p.edited()); r.p.set("a_cutoff", 30); juce::MemoryBlock s; r.p.getStateInformation(s); Rig q; q.p.setStateInformation(s.getData(), (int) s.getSize()); check("and are kept in the song", q.p.chosen() == r.p.chosen() && q.p.total() == r.p.total() && q.p.edited() && q.p.get("a_cutoff") == 30); q.p.setCurrentProgram(2); check("the host's own choice still works", q.p.chosen() == 2);
      f.replaceWithText("not programs"); check("another file is refused", r.p.loadPrograms(f).isNotEmpty() && r.p.total() == r.p.getNumPrograms() + 100); f.deleteFile(); }
    { Rig r; r.p.setCurrentProgram(7); r.p.set("a_cutoff", 17); r.p.set("b_sw", 2); r.p.set("tune", 443); check("an edit is noticed", r.p.edited()); juce::MemoryBlock s; r.p.getStateInformation(s); Rig q; q.p.setStateInformation(s.getData(), (int) s.getSize()); check("saved state comes back", q.p.getCurrentProgram() == 7 && q.p.get("a_cutoff") == 17 && q.p.get("b_sw") == 2 && q.p.get("tune") == 443 && q.p.get("table") == 26); q.p.setCurrentProgram(3); check("a program change keeps the tuning", q.p.get("tune") == 443 && !q.p.edited()); }
    { Rig r; const auto f = juce::File::createTempFile("bin"); juce::MemoryBlock rom; for (int t = 0; t < 28; ++t) { rom.append("\0\3\0\5\x3c", 5); } rom.append("\0\7\0\x9\x3c", 5); rom.setSize(768, true); for (int w = 0; w < 256; ++w) for (int i = 0; i < 64; ++i) { const juce::uint8 v = (juce::uint8) (w + 100); rom.append(&v, 1); }
      f.replaceWithData(rom.getData(), rom.getSize()); r.note(60, true); r.run(4); check("a chip image loads while a note sounds", r.p.loadChips(f).isEmpty() && r.run(50) > .001); const auto t = r.p.tables(); check("its tables are read and blended", t->table[0][0][5] == 103 - 128 && t->table[0][30][5] == 104 - 128 && t->table[wave::kUpper][0][0] == 107 - 128 && t->table[28] == wave::ownTables()->table[28]);
      juce::MemoryBlock s; r.p.getStateInformation(s); Rig q; q.p.setStateInformation(s.getData(), (int) s.getSize()); check("and are kept in the song", q.p.tables()->table[5] == t->table[5]); f.replaceWithText("not waves"); check("a wrong file is refused", r.p.loadChips(f).isNotEmpty() && r.p.loadRecording(f).isNotEmpty()); f.deleteFile(); }
    { Rig r; const auto f = juce::File::createTempFile("wav"); { juce::AudioBuffer<float> b(1, 2048 * 16); for (int i = 0; i < b.getNumSamples(); ++i) b.setSample(0, i, .5f * std::sin((float) i * juce::MathConstants<float>::twoPi * (float) (1 + i / 2048) / 2048)); juce::WavAudioFormat w; auto os = f.createOutputStream(); std::unique_ptr<juce::AudioFormatWriter> wr(w.createWriterFor(os.release(), 48000, 1, 16, {}, 0)); wr->writeFromAudioSampleBuffer(b, 0, b.getNumSamples()); }
      check("a wavetable file loads into table 31", r.p.loadRecording(f).isEmpty() && r.p.get("table") == 31 && r.p.tables()->table[31][0][32] > 120); r.note(60, true); check("and plays", r.run(100) > .01); f.deleteFile(); }
    if (argc > 2) { Rig r; const auto e = r.p.loadPrograms(juce::File(juce::String(argv[2]))); check("the given file of PPG programs loads", e.isEmpty(), e + juce::String(r.p.total() - r.p.getNumPrograms())); }
    if (argc > 1) for (int k = 0; k < 3; ++k) {
        Rig r; r.p.setCurrentProgram(k == 0 ? 0 : k == 1 ? 1 : 6); for (int n : { 48, 55, 60, 64 }) r.note(n, true); r.run(110); std::unique_ptr<juce::AudioProcessorEditor> ed(r.p.createEditor()); ed->setSize(ui::kW, ui::kH); auto& pn = dynamic_cast<BrandungEditor*>(ed.get())->panel; pn.setPage(k); pn.choose(k == 1 ? 3 : k); pn.timerCallback();
        const auto img = ed->createComponentSnapshot(ed->getLocalBounds(), true, 2.f); juce::FileOutputStream out(juce::File(juce::String(argv[1])).getChildFile(juce::String("panel-") + (k == 0 ? "program" : k == 1 ? "digital" : "tuning") + ".png")); out.setPosition(0); out.truncate(); juce::PNGImageFormat().writeImageToStream(img, out);
    }
    bad += learnChecks<BrandungProcessor>("Brandung", argc > 1 ? juce::File(juce::String(argv[1])) : juce::File());
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
