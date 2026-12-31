// Writes demonstrations as WAV.   render <folder>
#include "../src/dsp/Engine.h"
#include "../src/dsp/Presets.h"
#include <cstring>
using namespace ads;
struct Take {
    Engine e; std::vector<float> l, r; Take() { e.perf.volume = .75f; e.prepare(48000); }
    void use(const Ensemble& x) { e.swapEnsemble(std::make_shared<Ensemble>(x)); } void use(const char* n) { use(single(soundNumber(n))); }
    void run(double s) { const size_t a = l.size(), n = (size_t) (s * 48000); l.resize(a + n); r.resize(a + n); for (size_t i = 0; i < n; i += 256) e.process(l.data() + a + i, r.data() + a + i, (int) std::min<size_t>(256, n - i)); }
    void play(std::initializer_list<int> k, double on, double off = 0, int m = 0) { for (int n : k) e.noteOn(m, n, 1); run(on); for (int n : k) e.noteOff(m, n); run(off); }
    void save(const std::string& f) { std::vector<int16_t> d; for (size_t i = 0; i < l.size(); ++i) for (float x : { l[i], r[i] }) d.push_back((int16_t) std::lround(std::clamp(x, -1.f, 1.f) * 32767)); FILE* o = std::fopen(f.c_str(), "wb"); if (!o) return; const uint32_t n = (uint32_t) d.size() * 2; auto w4 = [&](uint32_t v) { std::fwrite(&v, 4, 1, o); }; auto w2 = [&](uint16_t v) { std::fwrite(&v, 2, 1, o); }; std::fwrite("RIFF", 1, 4, o); w4(36 + n); std::fwrite("WAVEfmt ", 1, 8, o); w4(16); w2(1); w2(2); w4(48000); w4(192000); w2(4); w2(16); std::fwrite("data", 1, 4, o); w4(n); std::fwrite(d.data(), 1, n, o); std::fclose(o); }
};
int main(int argc, char** argv) {
    const std::string to = argc > 1 ? std::string(argv[1]) + "/" : "";
    { Take t; t.use("TPBAK"); for (int n : { 71, 76, 78, 83, 81, 76 }) t.play({ n }, .9, .15); t.play({ 64, 71, 76, 83 }, 3, 2); t.save(to + "1 glasses.wav"); }
    { Take t; t.use(ensembles()[1]); t.play({ 48, 55, 64, 67, 72 }, 1.4); t.play({ 45, 57, 60, 64, 69 }, 1.4); t.play({ 41, 53, 60, 65, 69 }, 1.4); t.play({ 43, 55, 59, 62, 67, 74 }, 1.4); t.play({ 36, 48, 55, 64, 72, 76 }, 3, 1.5); t.save(to + "2 cathedral organ.wav"); }
    { Take t; t.use("BELL1"); for (int n : { 72, 76, 79, 84 }) t.play({ n }, .07, .55); t.run(2.5); for (int n : { 72, 76, 79, 84 }) t.play({ n }, .62); t.run(1.5); t.use("SAXYFM"); for (int n : { 58, 58, 61 }) t.play({ n }, .05, .3); t.play({ 63 }, 1.6, .4); t.save(to + "3 tapped, then held.wav"); }
    { Take t; t.e.perf.volume = .55f; t.use(ensembles()[0]); t.play({ 50, 57, 62, 66, 69 }, 2.6); t.play({ 47, 54, 62, 66, 71 }, 2.6); t.play({ 43, 55, 59, 62, 71 }, 2.6); t.play({ 45, 57, 61, 64, 73 }, 3.2, 1.5); t.save(to + "4 strings.wav"); }
    { Take t; Sound s = sounds()[(size_t) soundNumber("QED2FM")]; s.count = 2; s.osc[0].amp = make::flat(); s.osc[0].amp.to(.02f, 0); s.osc[1] = s.osc[0]; s.osc[1].to = 1; s.osc[1].how = FM; s.osc[1].level = .25f; auto x = single(0); t.e.perf.volume = .6f; uint32_t d = 7; for (int i = 0; i < 64; ++i) { d = d * 1664525u + 1013904223u; s.osc[0].fixed = s.osc[1].fixed = true; s.osc[0].ratio = 6 + (float) (d >> 27) * 1.8f; s.osc[1].ratio = 3 + (float) ((d >> 20) & 63); for (auto& c : x.sec) c.slot[0].sound = s; t.use(x); t.play({ 60 }, .14, .01); } t.save(to + "5 random numbers.wav"); }
    { Take t; t.use(ensembles()[7]); t.play({ 36, 43 }, 5, 2.5); t.use("WARPSPD"); t.play({ 48 }, 2.6, 1.8); t.use("ERCHO"); t.play({ 72 }, .2, 2.5); t.save(to + "6 starship.wav"); }
    { Take t; t.use("CHUB1"); auto x = single(soundNumber("CHUB1")); for (int c : { 2, 3 }) x.sec[(size_t) c].slot[0].sound = sounds()[(size_t) soundNumber("AFMRBA")]; for (int c : { 2, 3 }) { x.sec[(size_t) c].slot[1].on = true; x.sec[(size_t) c].slot[1].sound = sounds()[(size_t) soundNumber("VIBE1")]; t.e.perf.roll[c] = true; } t.use(x); const int b[4] = { 41, 44, 46, 39 }; const int m[8] = { 72, 75, 77, 80, 84, 80, 77, 75 }; for (int i = 0; i < 64; ++i) { if (i % 4 == 0) t.e.noteOn(0, b[i / 16], 1); if (i % 4 == 3) t.e.noteOff(0, b[i / 16]); const int n = m[(i * 3) % 8] + (i / 16 == 3 ? -2 : 0); t.play({ n }, .09, .03, 1); } t.run(1.5); t.save(to + "7 roll mode.wav"); }
    { Take t; t.use("SAXYFM"); t.play({ 53, 56, 60 }, .35, .05); t.play({ 53, 56, 60 }, .12, .3); t.play({ 55, 58, 63 }, 1.6, .3); t.use("BRASS1"); t.play({ 53, 60, 65, 68, 72 }, .3, .1); t.play({ 51, 58, 63, 67, 70 }, .3, .1); t.play({ 53, 60, 65, 69, 72 }, 1.8, .8); t.save(to + "8 brass.wav"); }
}
