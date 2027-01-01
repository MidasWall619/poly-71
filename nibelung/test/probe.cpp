// Bends the circuits by the thousand, plays the same phrase through each, and writes down what came out.   probe how-many-random [seed: leaves out the single bends] > table.tsv
// Columns: ring, bend, level, peak, how far from the unbent ring (dB, over 30 bands), level after the playing stopped, flutter (movement the unbent ring lacks), sub (share below the lowest note it should make), noise-likeness, answers to the playing (correlation of loudness)
#include "dsp/Engine.h"
#include <complex>
#include <cstdio>
#include <memory>
#include <random>
#include <thread>
using namespace nib;
constexpr int kRate = 48000, kLen = 48000, kStop = 36000;
struct Heard { double rms = 0, peak = 0, tail = 0, flat = 0, sub = 0, bands[30] {}; std::vector<double> loud; };
static std::vector<float> phrase() {       // three plucked notes, a fifth and an octave apart, the last one left to die, then a quarter of a second of nothing
    std::vector<float> v(kLen); const double f[3] = { 196, 294, 392 }; for (int i = 0; i < kStop; ++i) { const int n = i / 12000; const double t = (i % 12000) / (double) kRate, e = std::exp(-5 * t) * std::min(1.0, t * 300); double y = 0; for (int h = 1; h < 7; ++h) y += std::sin(2 * kPi * f[n] * h * t) / h * std::exp(-h * 2 * t); v[(size_t) i] = (float) (.4 * e * y); } return v;
}
static void fft(std::vector<std::complex<double>>& a) { const size_t n = a.size(); for (size_t i = 1, j = 0; i < n; ++i) { size_t b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) std::swap(a[i], a[j]); } for (size_t l = 2; l <= n; l <<= 1) { const auto w = std::polar(1., -2 * kPi / (double) l); for (size_t i = 0; i < n; i += l) { std::complex<double> q = 1; for (size_t k = 0; k < l / 2; ++k) { const auto u = a[i + k], v = a[i + k + l / 2] * q; a[i + k] = u + v; a[i + k + l / 2] = u - v; q *= w; } } } }
static Heard listen(const Settings& s, const std::vector<float>& in) {
    auto e = std::make_unique<Engine>(); e->s = s; e->prepare(kRate); std::vector<float> l(kLen), r(kLen); for (int i = 0; i < kLen; i += 64) e->process(&in[(size_t) i], &in[(size_t) i], nullptr, nullptr, &l[(size_t) i], &r[(size_t) i], 64);
    Heard h; double tail = 0; for (int i = 0; i < kLen; ++i) { h.rms += l[(size_t) i] * l[(size_t) i]; h.peak = std::max(h.peak, (double) std::abs(l[(size_t) i])); if (i > kLen - 6000) tail += l[(size_t) i] * l[(size_t) i]; } h.rms = std::sqrt(h.rms / kLen); h.tail = std::sqrt(tail / 6000);
    for (int i = 0; i + 480 <= kLen; i += 480) { double q = 0; for (int k = 0; k < 480; ++k) q += l[(size_t) (i + k)] * l[(size_t) (i + k)]; h.loud.push_back(std::sqrt(q / 480)); }
    std::vector<double> p(2049); for (int at = 9000; at + 4096 <= kStop; at += 4096) { std::vector<std::complex<double>> a(4096); for (int i = 0; i < 4096; ++i) a[(size_t) i] = l[(size_t) (at + i)] * (.5 - .5 * std::cos(2 * kPi * i / 4096)); fft(a); for (int i = 0; i <= 2048; ++i) p[(size_t) i] += std::norm(a[(size_t) i]); }
    double all = 1e-20, low = 0, geo = 0, ari = 1e-20; int n = 0; for (int i = 2; i < 1400; ++i) { const double f = i * 11.71875; all += p[(size_t) i]; if (f < 80) low += p[(size_t) i]; const int b = std::clamp((int) (3 * std::log2(f / 23)), 0, 29); h.bands[b] += p[(size_t) i]; geo += std::log(p[(size_t) i] + 1e-14); ari += p[(size_t) i]; ++n; } h.sub = low / all; h.flat = std::exp(geo / n) / (ari / n);
    for (double& b : h.bands) b = 10 * std::log10(b / all + 1e-5); return h;
}
int main(int argc, char** argv) {
    const int more = argc > 1 ? std::atoi(argv[1]) : 2000; const auto in = phrase(); std::vector<std::pair<int, std::string>> jobs; const char* place[8] = { "x=0 y=1", "x=.7071 y=.7071", "x=1 y=0", "x=.7071 y=-.7071", "x=0 y=-1", "x=-.7071 y=-.7071", "x=-1 y=0", "x=-.7071 y=.7071" };
    auto num = [](double v) { char b[16]; std::snprintf(b, sizeof b, "%.3g", v); return std::string(b); }; auto part = [&](int r, int p, int how) { const std::string id = std::string(1, (char) ('1' + r)) + (char) ('1' + p); const double at[4] = { 0, .25, .75, 1 }; return how < 4 ? "part" + id + "=" + num(at[how]) : "fit" + id + "=" + (how == 4 ? "1" : "2"); };
    for (int r = 0; r < 8; ++r) { jobs.push_back({ r, "" }); if (argc > 2) continue; for (int p = 0; p < 6; ++p) for (int h = 0; h < 6; ++h) jobs.push_back({ r, part(r, p, h) });
        for (int a = 0; a < 4; ++a) for (int b = 0; b < kAllPoints; ++b) { const int o = r * 4 + a; if (b == o || (b / 4 == r && b < o)) continue; for (double g : { .45, .75, 1. }) if (b >= oPlus || b / 4 == r || g < 1) jobs.push_back({ r, pointId(o) + "~" + pointId(b) + " clip1=" + num(g) }); } }
    std::mt19937 rng(argc > 2 ? (unsigned) std::atoi(argv[2]) : 1934u); auto pick = [&](int n) { return (int) (rng() % (unsigned) n); };
    for (int i = 0; i < more; ++i) { const int r = pick(8); std::string t; for (int k = 1 + pick(3), c = 0; c < k; ++c) t += part(r, pick(6), pick(6)) + " "; for (int k = 1 + pick(2), c = 0; c < k; ++c) { const int a = r * 4 + pick(4); int b; do b = pick(3) ? r * 4 + pick(4) : pick(kAllPoints); while (b == a); t += pointId(a) + "~" + pointId(b) + " clip" + (char) ('1' + c) + "=" + num(.3 + .7 * pick(101) / 100.) + " "; } if (!pick(4)) t += "battery=" + num(.1 + .1 * pick(8)); jobs.push_back({ r, t }); }
    std::vector<Heard> got(jobs.size()); std::atomic<size_t> next { 0 }; std::vector<std::thread> crew; for (unsigned c = 0; c < std::max(1u, std::thread::hardware_concurrency()); ++c) crew.emplace_back([&] { for (size_t i; (i = next++) < jobs.size();) { Settings s; if (!dial(s, std::string(place[jobs[i].first]) + " freq1=277 wave1=0 drive=4 " + jobs[i].second)) std::fprintf(stderr, "cannot read: %s\n", jobs[i].second.c_str()); got[i] = listen(s, in); } }); for (auto& c : crew) c.join();
    size_t stock[8] {}; for (size_t i = 0; i < jobs.size(); ++i) if (jobs[i].second.empty()) stock[jobs[i].first] = i;
    for (size_t i = 0; i < jobs.size(); ++i) { const auto& h = got[i]; const auto& o = got[stock[jobs[i].first]]; double far = 0; for (int b = 0; b < 30; ++b) far += std::abs(h.bands[b] - o.bands[b]); far /= 30;
        double fl = 0, xy = 0, xx = 1e-12, yy = 1e-12, mx = 0, my = 0; const size_t n = 75; for (size_t k = 1; k < n; ++k) { const double a = 20 * std::log10((h.loud[k] + 1e-3) / (h.loud[k - 1] + 1e-3)), b = 20 * std::log10((o.loud[k] + 1e-3) / (o.loud[k - 1] + 1e-3)); fl += std::max(0., std::abs(a) - std::abs(b)); } fl /= n;
        std::vector<double> x(n); for (size_t k = 0; k < n; ++k) { double q = 0; for (size_t j = 0; j < 480; ++j) q += in[k * 480 + j] * in[k * 480 + j]; x[k] = std::sqrt(q / 480); mx += x[k] / n; my += h.loud[k] / n; } for (size_t k = 0; k < n; ++k) { xy += (x[k] - mx) * (h.loud[k] - my); xx += (x[k] - mx) * (x[k] - mx); yy += (h.loud[k] - my) * (h.loud[k] - my); }
        std::printf("%s\t%s\t%.4f\t%.3f\t%.1f\t%.5f\t%.2f\t%.3f\t%.4f\t%.2f\n", kRingName[jobs[i].first], jobs[i].second.c_str(), h.rms, h.peak, far, h.tail, fl, h.sub, h.flat, xy / std::sqrt(xx * yy)); }
}
