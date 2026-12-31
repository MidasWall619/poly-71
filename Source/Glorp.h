// GLORP engine: monophonic warp-bass synth. No framework dependency, no allocation while playing.
// Two warped wavetable oscillators -> fold/drive -> squelch filter + vowel filter -> high-pass -> leveller -> slime
// A clean mono sine sub runs on its own path and never passes through any of that.
#pragma once
#include <cmath>
#include <cstdint>
#include <atomic>

namespace glorp {
constexpr double PI = 3.14159265358979323846;
enum Param { WARP, GLORP_, GOOP, STUPID, SUB, TAB_A, TAB_B, MIX, MODE, POS, POS_B, STEPS, WOB_RATE, WOB_AMT,
             DIVE, DIVE_TIME, DETUNE, SWING, RETRIG, TRICK, LEVEL, CLICK, NOTES,
             A_RATE, A_LEN, A_AMT, B_RATE, B_LEN, B_AMT, W_RATE, W_LEN, W_AMT, P_RATE, P_LEN, P_AMT, NPARAM };
enum Move { SNAP, SLIDE, BOING, STUTTER };
constexpr int LANES = 4, T_ORGAN = 6, T_USER = 7; // lanes: wave A, wave B, warp, pitch
constexpr double STEP[8] = { 1, 0.5, 1.0 / 3, 0.25, 1.0 / 6, 0.125, 1.0 / 12, 0.0625 }; // beats per step
constexpr int TABLES = 8, FRAMES = 16, MIPS = 9, LEN = 2048, LANE = 16;
constexpr double RATES[8] = { 8, 4, 2, 1, 0.5, 1.0 / 3, 0.25, 1.0 / 6 }; // beats per LFO cycle

struct SVF { // trapezoidal state-variable filter
    float a = 0, b = 0, g = 0, k = 1, h = 1;
    void set(double f, double q, double sr) { double m = sr * 0.45; if (f > m) f = m; if (f < 10) f = 10; g = (float)tan(PI * f / sr); k = (float)(1 / q); h = 1 / (1 + g * (g + k)); }
    void run(float x, float& lp, float& bp) { float hp = (x - (g + k) * a - b) * h, v = g * hp; bp = v + a; a = v + bp; v = g * bp; lp = v + b; b = v + lp; }
};

class Synth {
public:
    float p[NPARAM] = {};
    float wob[LANE], lane[LANES][LANE], move[LANES][LANE];
    float bend12 = 0; // pitch bend, semitones
    float bars[4][9]; // four drawbar settings, spread across the organ table: 16, 5 1/3, 8, 4, 2 2/3, 2, 1 3/5, 1 1/3, 1
    // for the picture
    float showVowel = 0, showWob = 0, showFrame = 0, showLevel = 0; int showStep[LANES] = {}, showWobStep = 0; float shape[128] = {};

    void prepare(double rate) {
        sr = rate; os = rate * 2; if (!built) build();
        for (int i = 0; i < 31; i++) { double x = i - 15, h = x == 0 ? 0.5 : sin(PI * x / 2) / (PI * x); fir[i] = (float)(h * (0.42 + 0.5 * cos(PI * x / 15.5) + 0.08 * cos(2 * PI * x / 15.5))); }
        reset();
    }
    void reset() { gate = false; env = 0; held = 0; phA = phB = phS = phC = 0; level = 0.1f; ctl = 0; hp1 = hp2 = SVF(); lp = SVF(); for (auto& f : form) f = SVF();
        for (auto& v : dl) v = 0; for (auto& v : hist) v = 0; bub = 0; dive = 0; knock = 0; for (auto& l : run) l = Run(); }

    void noteOn(int n) {
        for (int i = 0; i < held; i++) if (stack[i] == n) { for (int j = i; j < held - 1; j++) stack[j] = stack[j + 1]; held--; break; }
        bool legato = held > 0; if (held < 16) stack[held++] = n;
        target = n; if (env < 0.01f) { pitch = n; phA = phB = phS = 0; } 
        if (!legato || true) { dive = 1; noteBeat = beat; count++; knock = 1; phK = 0; }
        gate = true;
    }
    void noteOff(int n) {
        for (int i = 0; i < held; i++) if (stack[i] == n) { for (int j = i; j < held - 1; j++) stack[j] = stack[j + 1]; held--; break; }
        if (held) target = stack[held - 1]; else gate = false;
    }
    void allOff() { held = 0; gate = false; }

    void render(float* L, float* R, int n, double startBeat, double beatsPerSample) {
        for (int i = 0; i < n; i++) { beat = startBeat + i * beatsPerSample; if (--ctl <= 0) { ctl = 16; control(16 / sr); } tick(L[i], R[i]); }
    }
    static double swingMap(double b, double s) { double c = floor(b * 2) / 2, x = (b - c) * 2, m = 0.5 + 0.17 * s; return c + (x < m ? x / m * 0.5 : 0.5 + (x - m) / (1 - m) * 0.5) / 2; }

    // Rebuild the organ table after moving a drawbar
    void setBars() { for (int f = 0; f < FRAMES; f++) { double q = f / 5.0; int i = (int)q; if (i > 2) i = 2; q -= i; static const int H[9] = { 1, 3, 2, 4, 6, 8, 10, 12, 16 };
        clear(); for (int b = 0; b < 9; b++) { double v = bars[i][b] + q * (bars[i + 1][b] - bars[i][b]); A[H[b]] = v * v * (b > 3 ? 0.8 : 1); Ph[H[b]] = b * 0.7; } if (A[1] < 0.02) A[1] = 0.02; fill(T_ORGAN, f); } flip(T_ORGAN); }

    // Eat a sound: 16 slices, one wave from each. mouth = keep the formants where they were in the recording.
    void eat(const float* x, int n, double rate, bool mouth) {
        float pk = 0; for (int i = 0; i < n; i++) if (fabsf(x[i]) > pk) pk = fabsf(x[i]); if (pk < 1e-5f) return;
        int a = 0, b = n; while (a < b && fabsf(x[a]) < pk * 0.04f) a++; while (b > a && fabsf(x[b - 1]) < pk * 0.04f) b--;
        auto X = [&](double p) { int i = (int)floor(p); float u = (float)(p - i), v = i >= 0 && i < n ? x[i] : 0, w = i + 1 >= 0 && i + 1 < n ? x[i + 1] : 0; return v + u * (w - v); };
        static double re[LEN], im[LEN]; const int W = 1200; double seg = (b - a) / 16.0;
        for (int f = 0; f < FRAMES; f++) {
            double best = -1, c = 0; for (int k = 0; k < 7; k++) { double q = a + seg * (f + 0.15 + 0.115 * k), e = 0; for (int i = -400; i < 400; i += 3) { float v = X(q + i); e += v * v; } if (e > best) { best = e; c = q; } }
            // pitch of this slice
            int lo = (int)(rate / 700), hi = (int)(rate / 60); double top = 0, P = rate / 110; static double r[1200]; if (hi > 1199) hi = 1199;
            for (int l = lo; l <= hi; l++) { double s1 = 0, e = 1e-9; for (int i = 0; i < W; i += 2) { float u = X(c - W / 2 + i), v = X(c - W / 2 + i + l); s1 += u * v; e += u * u + v * v; } r[l] = 2 * s1 / e; if (r[l] > top) top = r[l]; }
            if (top > 0.55) for (int l = lo + 1; l < hi; l++) if (r[l] > 0.9 * top && r[l] >= r[l - 1] && r[l] >= r[l + 1]) { P = l; break; }
            clear();
            if (mouth) {
                for (int i = 0; i < LEN; i++) { re[i] = X(c + (i - LEN / 2) * rate / 48000) * (0.5 - 0.5 * cos(2 * PI * i / LEN)); im[i] = 0; } fft(re, im);
                double bin = 48000.0 / LEN, hw = rate / P; hw = (hw < 90 ? 90 : hw) * 0.75 / bin;
                for (int h = 1; h <= 400; h++) { double q = h * 49.0 / bin, s1 = 0, w = 1e-9; if (q > LEN / 2 - 30) break; for (int j = (int)(q - hw); j <= q + hw; j++) { int m = j < 1 ? 1 : j; double g = 1 - fabs(j - q) / (hw + 1); s1 += g * (re[m] * re[m] + im[m] * im[m]); w += g; } A[h] = sqrt(s1 / w); Ph[h] = PI * h * h / 180.0; }
            } else {
                for (int i = 0; i < LEN; i++) { double u = i / (double)LEN; re[i] = X(c + u * P) * u + X(c + P + u * P) * (1 - u); im[i] = 0; } fft(re, im);
                double t1 = atan2(im[1], re[1]); for (int h = 1; h <= 900; h++) { A[h] = sqrt(re[h] * re[h] + im[h] * im[h]); Ph[h] = PI / 2 - (atan2(im[h], re[h]) - h * t1); }
            }
            fill(T_USER, f);
        }
        flip(T_USER);
    }
    void thumb(int t, int f, float* o) const { for (int i = 0; i < 64; i++) o[i] = get(t)[f][2][i * 32]; }

private:
    struct Run { double x = 0, from = 0, v = 0, target = 0; int64_t id = -1; } run[LANES];
    double A[901], Ph[901], phK = 0; float knock = 0;
    void clear() { for (int i = 0; i < 901; i++) A[i] = Ph[i] = 0; }
    // One lane: where it is right now, given its step length, its own loop length and the move on each step
    double lanePos(int l, double b, double dt, int S) {
        Run& q = run[l]; const float* P = p + A_RATE + l * 3; double pos = b / STEP[(int)(P[0] + 0.5f) & 7]; int len = (int)(P[1] + 0.5f); if (len < 1) len = 1; if (len > 16) len = 16;
        double fl = floor(pos), fr = pos - fl; int64_t id = (int64_t)fl; int i = (int)(((id % len) + len) % len), m = (int)(move[l][i] + 0.5f); showStep[l] = i;
        double t = lane[l][i]; if (S > 1 && l < 2) t = floor(t * (S - 1) + 0.5) / (S - 1); q.target = t;
        if (id != q.id) { q.from = q.id < 0 ? t : q.x; q.id = id; q.v = 0; }
        if (m == SLIDE) q.x = q.from + (t - q.from) * (0.5 - 0.5 * cos(PI * fr));
        else if (m == BOING) { const double w = 2 * PI * 13; for (int k = 0; k < 2; k++) { q.v += (w * w * (t - q.x) - 2 * 0.13 * w * q.v) * dt / 2; q.x += q.v * dt / 2; } }
        else if (m == STUTTER) q.x = ((int)(fr * 4) & 1) ? q.from : t;
        else q.x = t;
        return q.x;
    }
    double sr = 48000, os = 96000, phA = 0, phB = 0, phS = 0, phC = 0, incA = 0, incB = 0, incS = 0, beat = 0, noteBeat = 0, pitch = 36, target = 36;
    using Frame = float[MIPS][LEN + 1];
    float table[T_ORGAN][FRAMES][MIPS][LEN + 1], spare[2][3][FRAMES][MIPS][LEN + 1]; // organ and user tables rotate through three copies, so they can be rebuilt while playing
    std::atomic<const Frame*> tab[TABLES] {}; int turn[2] = {}; bool built = false;
    const Frame* get(int t) const { return tab[t].load(std::memory_order_acquire); }
    Frame* back(int t) { return t < T_ORGAN ? table[t] : spare[t - T_ORGAN][(turn[t - T_ORGAN] + 1) % 3]; }
    void flip(int t) { Frame* b = back(t); if (t >= T_ORGAN) turn[t - T_ORGAN] = (turn[t - T_ORGAN] + 1) % 3; tab[t].store(b, std::memory_order_release); }
    float s[NPARAM] = {}, fir[31] = {}, hist[64] = {}; int hw = 0;
    SVF lp, form[3], hp1, hp2; float fg[3] = {}; double incK = 0; float env = 0, dive = 0, level = 0.1f, gain = 1;
    float frameA = 0, frameB = 0, wantA = 0, wantB = 0, bend = 0.5f, sync = 1, fm = 0, fold = 0, squeeze = 0, drive = 1, vmix = 0; int mipA = 0, mipB = 0, mode = 0;
    bool gate = false; int stack[16], held = 0, ctl = 0, count = 0; uint32_t seed = 77; float bub = 0, bubF = 500, bubP = 0; float dl[2048] = {}; int dw = 0;
    static float c01(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    float rnd() { seed = seed * 1664525u + 1013904223u; return (seed >> 8) / 16777216.f; }

    // ---- wavetables: all drawn from harmonics here, 16 frames each, band-limited copies for high notes
    static double bell(double x, double c, double w) { double d = (x - c) / w; return exp(-d * d); }
    static void harmonic(int t, double f, int h, double& a, double& ph) { // f = 0..1 through the table
        ph = 0; a = 0; double n = h;
        switch (t) {
            case 0: { // Organ: drawbars that open up, then turn reedy
                static const int bar[8] = { 1, 2, 3, 4, 6, 8, 10, 16 }; for (int i = 0; i < 8; i++) if (h == bar[i]) a = c01((float)(f * 7 - i + 1.4)) / (1 + 0.35 * i);
                a += f * f * 0.55 / n * (h % 2 ? 1 : 0.4); break; }
            case 1: a = (1 / n) * (1 - f * (h % 2 ? 0 : 1)) * (f > 0.5 ? 1 + 2 * (f - 0.5) * sin(n * 0.7) : 1); break; // Saw to square to hollow
            case 2: { double F1 = 3 + 9 * f, F2 = 8 + 22 * (1 - fabs(2 * f - 1)); a = (1.1 * bell(n, F1, 2.2) + 0.8 * bell(n, F2, 3) + 0.35 * bell(n, 38, 6) + (h == 1 ? 0.5 : 0)); ph = n * 0.4; break; } // Throat
            case 3: a = (1 / pow(n, 0.75)) * pow(fabs(cos(n * (0.25 + f * 1.25))), 3); ph = n * n * 0.05 * f; break; // Slime: a comb that slides
            case 4: { int k = 1 + (int)(f * 7.99); a = (h == 1 ? 0.6 : 0) + (h % k == 0 ? 1.0 / sqrt(n) : 0.05 / n) * (h < 90); break; } // Steps: a new pitch in every pair of frames
            case 5: a = (1 / n) * (0.25 + fabs(sin(n * 2.399 * (1 + floor(f * 15.99))))) * (h < 200); ph = 2.7 * n * floor(f * 15.99); break; // Junk drawer: 16 unrelated waves
        }
    }
    void build() {
        for (int t = 0; t < T_ORGAN; t++) for (int f = 0; f < FRAMES; f++) { clear(); for (int h = 1; h <= 900; h++) harmonic(t, f / 15.0, h, A[h], Ph[h]); fill(t, f); if (f == FRAMES - 1) flip(t); }
        for (int f = 0; f < FRAMES; f++) { clear(); A[1] = 1; fill(T_USER, f); } flip(T_USER); setBars();
        built = true;
    }
    void fill(int t, int f) { // harmonics -> one frame, with band-limited copies
        static double re[LEN], im[LEN]; double norm = 1;
        for (int m = 0; m < MIPS; m++) {
            int top = 900 >> m; for (int i = 0; i < LEN; i++) re[i] = im[i] = 0;
            for (int h = 1; h <= top; h++) { re[h] = A[h] * sin(Ph[h]); im[h] = -A[h] * cos(Ph[h]); }
            fft(re, im); float* o = back(t)[f][m];
            if (m == 0) { double e = 0, pk = 0; for (int i = 0; i < LEN; i++) { e += re[i] * re[i]; if (fabs(re[i]) > pk) pk = fabs(re[i]); } norm = 0.38 / sqrt(e / LEN + 1e-12); if (norm * pk > 1.6) norm = 1.6 / pk; }
            for (int i = 0; i < LEN; i++) o[i] = (float)(re[i] * norm); o[LEN] = o[0];
        }
    }
    static void fft(double* a, double* b) {
        for (int i = 1, j = 0; i < LEN; i++) { int k = LEN >> 1; for (; j & k; k >>= 1) j ^= k; j ^= k; if (i < j) { double t = a[i]; a[i] = a[j]; a[j] = t; t = b[i]; b[i] = b[j]; b[j] = t; } }
        for (int l = 2; l <= LEN; l <<= 1) for (int k = 0; k < l / 2; k++) { double w = 2 * PI * k / l, c = cos(w), q = sin(w);
            for (int i = k; i < LEN; i += l) { int j = i + l / 2; double x = a[j] * c - b[j] * q, y = a[j] * q + b[j] * c; a[j] = a[i] - x; b[j] = b[i] - y; a[i] += x; b[i] += y; } }
    }
    float read(int t, float frame, int mip, double ph) const {
        float f = frame * (FRAMES - 1); int i = (int)f; if (i > FRAMES - 2) i = FRAMES - 2; f -= i; ph -= floor(ph); double x = ph * LEN; int k = (int)x; if (k >= LEN) k = LEN - 1; float u = (float)(x - k);
        const Frame* T = get(t); const float *a = T[i][mip], *b = T[i + 1][mip]; float va = a[k] + u * (a[k + 1] - a[k]), vb = b[k] + u * (b[k + 1] - b[k]); return va + f * (vb - va);
    }
    double warpPhase(double ph) const {
        ph -= floor(ph);
        switch (mode) {
            case 0: return ph < bend ? 0.5 * ph / bend : 0.5 + 0.5 * (ph - bend) / (1 - bend);
            case 1: return ph * sync;
            case 3: { double q = ph < 0.5 ? ph * 2 : 2 - ph * 2; return ph + (q * 0.5 * (1 + squeeze * 3) - ph) * squeeze; } // mirror
            default: return ph;
        }
    }
    static float smooth(const float* l, double ph) { double x = ph * LANE; int i = (int)x & (LANE - 1); double u = x - floor(x); u = 0.5 - 0.5 * cos(PI * u); return (float)(l[i] + u * (l[(i + 1) & (LANE - 1)] - l[i])); }

    void control(double dt) {
        float k = (float)(1 - exp(-dt / 0.012)); for (int i = 0; i < NPARAM; i++) s[i] += (p[i] - s[i]) * k;
        const float st = s[STUPID], goop = s[GOOP], warp = s[WARP]; mode = (int)(p[MODE] + 0.5f);
        // --- LFOs, both locked to the song
        static const double TR[8] = { 1, 1.5, 2, 1, 3, 0.5, 2, 4 };
        double sb = swingMap(beat, s[SWING]), nb = swingMap(noteBeat, s[SWING]);
        double wl = RATES[(int)(p[WOB_RATE] + 0.5f) & 7]; if (p[TRICK] > 0.5f) wl /= TR[count & 7];
        double wp = (p[RETRIG] > 0.5f ? sb - nb : sb) / wl; wp -= floor(wp);
        float w = smooth(wob, wp) * s[WOB_AMT]; showWob = w; showWobStep = (int)(wp * LANE);
        // --- step lanes: each jumps, slides, springs or stutters on its own loop
        int S = (int)(p[STEPS] + 0.5f); double lv[LANES]; for (int l = 0; l < LANES; l++) lv[l] = lanePos(l, sb, dt, S);
        auto place = [](double v) { v = v - 2 * floor(v / 2); return (float)(v > 1 ? 2 - v : v); };
        auto spot = [&](double v) { float q = place(v); return q; };
        wantA = spot(s[POS] + lv[0] * s[A_AMT]); wantB = spot(s[POS_B] + lv[1] * s[B_AMT]); showFrame = wantA;
        double semi = (lv[3] - 0.5) * 24; { // pitch lane lands on musical notes; moves are heard between them
            static const int N1[] = { 0, 7, 12 }, N2[] = { 0, 3, 5, 7, 10, 12 }; int mode_ = (int)(p[NOTES] + 0.5f); double tar = (run[3].target - 0.5) * 24, sg = tar < 0 ? -1 : 1, bestd = 99, snap = tar;
            if (mode_ == 0) snap = floor(tar + 0.5); else { const int* N = mode_ == 1 ? N1 : N2; int c = mode_ == 1 ? 3 : 6; for (int i = 0; i < c; i++) { double k = sg > 0 ? N[i] : N[i] - 12, d = fabs(k - tar); if (d < bestd) { bestd = d; snap = k; } } if (fabs(tar) < bestd) snap = 0; }
            semi = (semi + snap - tar) * s[P_AMT]; }
        // --- pitch
        double gl = 0.004 + 0.2 * goop * goop; pitch += (target - pitch) * (1 - exp(-dt / gl));
        dive *= (float)exp(-dt / (0.012 + 0.35 * s[DIVE_TIME] * s[DIVE_TIME]));
        double silly = st > 0.45f ? (st - 0.45) * 14 * (w - 0.35) : 0, top = pitch + s[DIVE] * dive + silly + semi + bend12, f = 440 * pow(2, (top - 69) / 12);
        incA = f / os; incB = f * pow(2, s[DETUNE] * 0.35 / 12) / os; incS = 440 * pow(2, (pitch + s[DIVE] * dive * 0.3 + bend12 - 69) / 12) / sr;
        // --- warp amounts: the wobble always leans on them
        float a = c01(warp * (0.35f + 0.9f * w) + st * 0.25f * w + (float)lv[2] * s[W_AMT]); incK = 440 * pow(2, (pitch - 69) / 12) / sr; bend = 0.5f - 0.455f * a; sync = 1 + a * (5 + 5 * st); fm = mode == 2 ? a * (0.55f + 0.7f * st) : 0; squeeze = mode == 3 ? a : 0; fold = (mode == 4 ? a * 1.6f : 0) + st * 0.9f * (0.3f + w);
        double slope = mode == 0 ? 0.5 / bend : mode == 1 ? sync : mode == 2 ? 1 + 8 * fm : mode == 3 ? 1 + 3 * squeeze : 1;
        auto mip = [&](double inc) { double m = log2(inc * slope * 900 / 0.5); int i = m <= 0 ? 0 : (int)ceil(m); return i > MIPS - 1 ? MIPS - 1 : i; }; mipA = mip(incA); mipB = mip(incB);
        drive = 1.2f + 2.2f * warp + 4 * st;
        // --- squelch and mouth
        double fc = 150 * pow(2, 1.0 + 1.6 * warp + 3.4 * w + 0.8 * st); lp.set(fc > 13000 ? 13000 : fc, 0.75 + 5.5 * goop * goop + 2 * st, os);
        static const float V[5][6] = { { 310, 800, 2250, 1, .35f, .08f }, { 450, 900, 2450, 1, .5f, .12f }, { 760, 1250, 2600, 1, .75f, .25f }, { 520, 1900, 2650, 1, .7f, .4f }, { 290, 2300, 3100, 1, .65f, .5f } };
        float v = c01(w * 1.05f); showVowel = v; v *= 3.999f; int vi = (int)v; float u = v - vi; double size = pow(2, 0.35 * st);
        for (int i = 0; i < 3; i++) { double F = V[vi][i] * pow(V[vi + 1][i] / V[vi][i], u); form[i].set(F * size, 5 + 5 * s[GLORP_], os); fg[i] = V[vi][3 + i] + u * (V[vi + 1][3 + i] - V[vi][3 + i]); }
        vmix = s[GLORP_]; hp1.set(115, 0.707, sr); hp2.set(115, 0.707, sr);
        gain = 0.21f / (level + 0.03f); if (gain > 3.2f) gain = 3.2f;
        if (goop > 0.3f && gate && rnd() < (goop - 0.3f) * dt * 16) { bub = 0.16f * goop; bubF = 260 + 700 * rnd(); }
        for (int i = 0; i < 128; i++) { float z = osc(i / 128.0, i / 128.0); shape[i] = z; }
    }
    float osc(double a, double b) const {
        double m = fm > 0 ? fm * sin(2 * PI * b * 2) * 0.5 : 0;
        float x = read((int)(p[TAB_A] + 0.5f) % TABLES, frameA, mipA, warpPhase(a) + m), y = read((int)(p[TAB_B] + 0.5f) % TABLES, frameB, mipB, warpPhase(b) - m * 0.5);
        if (mode == 1) { double e = a - floor(a); if (e > 0.94) { float z = (float)((1 - e) / 0.06); x *= z; } e = b - floor(b); if (e > 0.94) y *= (float)((1 - e) / 0.06); }
        float z = x + s[MIX] * (y - x); if (fold > 0.001f) { float c = c01(fold * 2); z += c * (sinf(z * (1 + 4.5f * fold)) * 0.62f - z); } return z;
    }
    float half(float a, float b) { hist[hw] = hist[hw + 32] = a; hw = (hw + 1) & 31; hist[hw] = hist[hw + 32] = b; hw = (hw + 1) & 31; const float* h = hist + hw; float o = 0; for (int i = 0; i < 31; i++) o += fir[i] * h[i + 1]; return o; }

    void tick(float& L, float& R) {
        float e = gate ? 1.f : 0.f; env += (e - env) * (float)(1 - exp(-1 / (sr * (gate ? 0.0025 : 0.03))));
        float d[2], k = (float)(1 - exp(-1 / (os * 0.0011))); // wave jumps are rounded over about 1 ms so they pop without clicking
        for (int i = 0; i < 2; i++) {
            frameA += (wantA - frameA) * k; frameB += (wantB - frameB) * k; phA += incA; phB += incB; if (phA >= 1) phA -= 1; if (phB >= 1) phB -= 1;
            float x = tanhf(osc(phA, phB) * drive) * env, l, b, y; lp.run(x, l, b); y = l * (1 - 0.8f * vmix);
            float v = 0; for (int j = 0; j < 3; j++) { form[j].run(x, l, b); v += b * form[j].k * fg[j]; } d[i] = y + v * vmix * 2.6f;
        }
        float x = half(d[0], d[1]), l, b; hp1.run(x, l, b); x = x - hp1.k * b - l; // clears room for the sub
        float m = fabsf(x); level += (m - level) * (float)(1 - exp(-1 / (sr * (m > level ? 0.012 : 0.12)))); x = tanhf(x * gain);
        if (bub > 0.0005f) { bubF *= (float)(1 + 14 / sr); bubP += (float)(bubF / sr); if (bubP > 1) bubP -= 1; x += bub * sinf(6.2831853f * bubP); bub *= (float)(1 - 22 / sr); }
        if (knock > 0.001f) { // key click, then a wooden knock falling onto the note
            knock *= (float)exp(-1 / (sr * 0.034)); phK += incK * (2 + 5 * knock * knock); if (phK >= 1) phK -= 1; float k3 = knock * knock * knock, n = rnd() * 2 - 1;
            x += s[CLICK] * (0.75f * knock * sinf((float)(2 * PI * phK)) + 0.5f * k3 * k3 * k3 * k3 * n); }
        // slime: a short wandering delay, opposite on each side, so mono stays intact
        dl[dw] = x; phC += 0.37 / sr; if (phC >= 1) phC -= 1; double t = sr * (0.007 + 0.0035 * sin(2 * PI * phC)), r = dw - t; int i = (int)floor(r); float u = (float)(r - i), w = dl[i & 2047] + u * (dl[(i + 1) & 2047] - dl[i & 2047]); dw = (dw + 1) & 2047; w *= 0.55f * s[GOOP];
        phS += incS; if (phS >= 1) phS -= 1; float sub = sinf((float)(2 * PI * phS)) * env; sub = (sub + 0.12f * sub * sub * sub) * s[SUB] * 0.54f;
        float o = x * 0.8f, g = s[LEVEL]; L = lim((sub + o + w) * g); R = lim((sub + o - w) * g); showLevel += (fabsf(x) * env - showLevel) * 0.002f;
    }
    static float lim(float x) { float a = fabsf(x); return a < 0.7f ? x : (x > 0 ? 1.f : -1.f) * (0.7f + 0.28f * tanhf((a - 0.7f) / 0.28f)); }
};
} // namespace glorp
