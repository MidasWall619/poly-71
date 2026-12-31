// Staircase engine: real-time monophonic pitch correction with a continuous "Age" morph.
// Header-only, no allocation while processing, no framework dependency.
//
// One engine, not two crossfaded ones. The voice is rebuilt one pitch cycle at a time:
//   - grain SPACING sets the pitch you hear (exact, comes from the target note)
//   - grain READ RATE sets where the formants land
// Vintage reads each cycle faster/slower with the pitch (formants drift, like resampling with
// cycle splices). Modern reads it at natural speed (formants stay put). Age moves between them.
#pragma once
#include <cmath>
#include <cstdint>

class StaircaseEngine {
public:
    // All 0..1 unless noted
    float age = 1.f;      // 0 modern .. 1 vintage
    float robot = 1.f;    // 0 natural .. 1 hard
    float wear = 0.f;     // how often tracking slips
    float vocode = 0.f;   // averages neighbouring cycles: removes human jitter and breath
    float throat = 0.f;   // semitones, moves formants on purpose
    int scaleMask = 0xFFF; // bit 0 = C ... bit 11 = B
    int midiNote = -1;    // >= 0 overrides the scale

    float inNote = 0, outNote = 0; // telemetry, MIDI note numbers, 0 = unvoiced

    void prepare(double sampleRate, float lowestHz = 80.f) {
        sr = sampleRate; minF = lowestHz;
        D = (int)(sr / 12000.0 + 0.5); if (D < 1) D = 1;
        dsr = sr / D;
        maxLag = (int)(dsr / minF) + 2; if (maxLag > 400) maxLag = 400;
        minLag = (int)(dsr / 1000.0);
        lat = (int)(1.65 * sr / minF);
        double s = 0; // windowed-sinc anti-alias filter for the detector
        for (int i = 0; i < NF; i++) {
            double x = i - (NF - 1) / 2.0, fc = 0.4 / D;
            double h = x == 0 ? 2 * fc : sin(2 * PI * fc * x) / (PI * x);
            fir[i] = (float)(h * (0.54 - 0.46 * cos(2 * PI * i / (NF - 1)))); s += fir[i];
        }
        for (int i = 0; i < NF; i++) fir[i] /= (float)s;
        reset();
    }
    void reset() {
        for (int i = 0; i < N; i++) in[i] = dec[i] = 0;
        t = 0; dt = 0; dcount = 0; since = 0; voiced = wasVoiced = false; period = sr / 200;
        corr = 0; slow = vib = 0; note = -1; slip = 0; seed = 22222;
        cur = Grain(); nxt = Grain(); cur.t = 0; cur.a[0] = -lat; nxt = cur; nxt.t = 1; nxt.a[0] = 1 - lat;
    }
    int latency() const { return lat; }

    void process(const float* x, float* y, int n) { for (int i = 0; i < n; i++) y[i] = tick(x[i]); }

private:
    static constexpr double PI = 3.14159265358979323846;
    static constexpr int N = 65536, M = N - 1, NF = 47, K = 6;
    struct Grain { double t = 0, a[K] = {}, rate = 1; int n = 1; bool v = false; };

    double sr = 48000, dsr = 12000, period = 240, corr = 0, slow = 0, vib = 0;
    float minF = 80, fir[NF] = {}, in[N], dec[N], nsdf[402];
    int D = 4, maxLag = 150, minLag = 12, lat = 990, dcount = 0, note = -1, slip = 0;
    int64_t t = 0, dt = 0; int since = 0;
    double slipMul = 1; bool voiced = false, wasVoiced = false; uint32_t seed = 1;
    Grain cur, nxt; float glass = 0;

    static float clamp01(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    float rnd() { seed = seed * 1664525u + 1013904223u; return (seed >> 8) / 16777216.f; }
    float at(int64_t i) const { return in[i & M]; }

    float rd(double p) const { // cubic read, softening to linear at the vintage end
        double f = floor(p); int64_t i = (int64_t)f; float u = (float)(p - f);
        float a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
        float lin = b + u * (c - b);
        float cub = b + 0.5f * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
        return cub + (lin - cub) * clamp01(age);
    }
    float grain(const Grain& g, double off) const {
        double o = off * g.rate; float s = rd(g.a[0] + o);
        float m = g.v ? glass : 0; if (m <= 0 || g.n < 2) return s;
        float w = 1; for (int k = 1; k < g.n; k++) { s += m * rd(g.a[k] + o); w += m; }
        return s / w;
    }

    float tick(float x) {
        in[t & M] = (x == x && fabsf(x) < 1e6f) ? x : 0.f;
        if (++dcount >= D) {
            dcount = 0; float s = 0;
            for (int i = 0; i < NF; i++) s += fir[i] * at(t - i);
            dec[dt & M] = s; dt++;
            // modern re-reads the pitch every 2.5 ms, vintage about every 10 ms
            if (++since >= (int)(dsr * (0.0025 + 0.0075 * clamp01(age)))) { detect(since / dsr); since = 0; }
        }
        while ((double)t >= nxt.t) advance();
        double T = nxt.t - cur.t, u = ((double)t - cur.t) / T;
        float w = (float)(0.5 + 0.5 * cos(PI * u));
        float y = w * grain(cur, (double)t - cur.t) + (1 - w) * grain(nxt, (double)t - nxt.t);
        t++; return y;
    }

    void detect(double step) {
        const int W = maxLag; const int64_t e = dt - 1; float a = clamp01(age);
        double en = 0; for (int j = 0; j < W; j++) { float v = dec[(e - j) & M]; en += v * v; }
        bool ok = false; double lag = 0;
        if (en / W > 1e-7) {
            double m0 = 0; for (int j = 0; j < W; j++) { float p = dec[(e - j - minLag + 1) & M]; m0 += p * p; }
            float best = 0;
            for (int L = minLag; L <= maxLag; L++) {
                float p = dec[(e - W + 1 - L) & M], q = dec[(e - L + 1) & M]; m0 += p * p - q * q;
                double c = 0; for (int j = 0; j < W; j++) c += dec[(e - j) & M] * dec[(e - j - L) & M];
                nsdf[L] = (float)(2 * c / (en + m0 + 1e-12)); 
            }
            for (int L = minLag + 1; L < maxLag; L++)
                if (nsdf[L] > nsdf[L - 1] && nsdf[L] >= nsdf[L + 1] && nsdf[L] > best) best = nsdf[L];
            float need = (wasVoiced ? 0.55f : 0.72f) - 0.15f * a; // vintage grabs at breaths
            if (best > need)
                for (int L = minLag + 1; L < maxLag; L++)
                    if (nsdf[L] > nsdf[L - 1] && nsdf[L] >= nsdf[L + 1] && nsdf[L] > 0.9f * best) {
                        double y0 = nsdf[L - 1], y1 = nsdf[L], y2 = nsdf[L + 1], den = y0 - 2 * y1 + y2;
                        lag = (L + (den != 0 ? 0.5 * (y0 - y2) / den : 0)) * D; ok = true; break;
                    }
            if (ok) lag = refine(lag);
        }
        if (slip > 0) slip--;
        else if (wear > 0 && rnd() < wear * wear * 14 * step) { // a tracking mistake
            slip = 1 + (int)(rnd() * 0.05 / step); float r = rnd(); slipMul = r < 0.45 ? 2 : r < 0.75 ? 0.5 : r < 0.9 ? 0.749 : 1.335;
        }
        if (ok && slip > 0) lag *= slipMul;
        double lo = sr / 1100, hi = sr / (minF * 0.98); if (lag < lo || lag > hi) { if (slip > 0) lag = lag < lo ? lo : hi; else ok = false; }
        voiced = ok;
        if (!ok) { wasVoiced = false; inNote = outNote = 0; return; }
        period = lag;
        double p = 69 + 12 * log2(sr / lag / 440.0);
        if (!wasVoiced) { slow = vib = p; corr = 0; note = -1; }
        else {
            slow += (p - slow) * (1 - exp(-step / (0.004 + 0.03 * (1 - a))));
            vib += (p - vib) * (1 - exp(-step / 0.12));
            if (fabs(p - vib) > 0.9) vib = p; // a new note, not vibrato
        }
        wasVoiced = true;
        double c = 1.2 * (1 - a); if (c > 1) c = 1; // younger settings choose notes from the vibrato's centre
        pick(slow + (vib - slow) * c, 0.02 + 0.18 * (1 - a));
        float rb = clamp01(robot);
        double keep = (1 - a) * (1 - 0.45 * rb), base = p + (vib - p) * keep;
        double want = note - base, tau = 0.16 * (1 - rb) * (1 - rb) + 0.03 * (1 - a); // modern always rounds the corner a little
        corr = tau < 1e-4 ? want : corr + (want - corr) * (1 - exp(-step / tau));
        inNote = (float)p; outNote = (float)(p + corr);
    }

    void pick(double p, double hyst) {
        if (midiNote >= 0) { note = midiNote; return; }
        int mask = scaleMask & 0xFFF; if (!mask) { note = (int)floor(p + 0.5); return; }
        int best = -1; double bd = 99; int c = (int)floor(p + 0.5);
        for (int k = c - 7; k <= c + 7; k++) {
            if (!((mask >> (((k % 12) + 12) % 12)) & 1)) continue;
            double d = fabs(k - p); if (d < bd) { bd = d; best = k; }
        }
        bool have = note >= 0 && ((mask >> (note % 12)) & 1);
        if (!have || fabs(note - p) > bd + hyst * 2) note = best;
    }

    double refine(double L) const { // full-rate check around the coarse answer
        int c = (int)(L + 0.5), W = (int)(2 * L); if (W > 2048) W = 2048; int R = D + 1; if (R > 10) R = 10;
        double v[24], b = -9; int bi = 0;
        for (int k = -R; k <= R; k++) {
            double s = 0, e = 1e-12; for (int j = 0; j < W; j++) { float p = at(t - j), q = at(t - j - c - k); s += p * q; e += p * p + q * q; }
            v[k + R] = 2 * s / e; if (v[k + R] > b) { b = v[k + R]; bi = k + R; }
        }
        double f = 0; if (bi > 0 && bi < 2 * R) { double d = v[bi - 1] - 2 * v[bi] + v[bi + 1]; if (d != 0) f = 0.5 * (v[bi - 1] - v[bi + 1]) / d; }
        return c + bi - R + f;
    }

    // Find the point one or more cycles on that best continues the last one
    double align(double from, double guess, double p) const {
        const int J = 72; int R = (int)(p * 0.1); if (R < 2) R = 2; if (R > 40) R = 40;
        double v[84], b = -1e9; int bi = 0, st = R > 16 ? 2 : 1, cnt = 0;
        for (int k = -R; k <= R; k += st, cnt++) {
            double s = 0, e = 1e-9;
            for (int j = 0; j < J; j++) { double o = p * j / J - p * 0.75; float x = rd(from + o), y = rd(guess + k + o); s += x * y; e += x * x + y * y; }
            v[cnt] = 2 * s / e - 0.0004 * abs(k); if (v[cnt] > b) { b = v[cnt]; bi = cnt; }
        }
        double f = 0; if (bi > 0 && bi < cnt - 1) { double d = v[bi - 1] - 2 * v[bi] + v[bi + 1]; if (d != 0) f = 0.5 * (v[bi - 1] - v[bi + 1]) / d; }
        return guess - R + (bi + f) * st;
    }

    void advance() {
        cur = nxt; Grain g;
        { float a = clamp01(age), f = 0.5f * a * a * clamp01(robot); glass = f + (1 - f) * clamp01(vocode); } // vintage glassiness
        if (!voiced) {
            double T = sr * 0.004; g.t = cur.t + T; g.a[0] = g.t - lat; g.rate = 1; g.n = 1; g.v = false; nxt = g; return;
        }
        double p = period, r = pow(2.0, corr / 12.0); if (r < 0.25) r = 0.25; if (r > 4) r = 4;
        double hold = 1 - clamp01(age); hold = hold * (2 - hold) ; // formants settle early in the dial
        g.t = cur.t + p / r; g.v = true;
        g.rate = pow(r, 1 - hold) * pow(2.0, throat / 12.0);
        double want = g.t - lat;
        if (!cur.v) { // starting a voiced sound: sit on the strongest part of the cycle
            double bestE = -1, pos = want;
            for (int k = -16; k < 16; k++) { double c = want + p * k / 32, e = 0; for (int j = -4; j <= 4; j++) { float q = rd(c + p * j / 36); e += q * q; } if (e > bestE) { bestE = e; pos = c; } }
            g.a[0] = pos; g.n = 1; nxt = g; return;
        }
        int n = (int)floor((want - cur.a[0]) / p + 0.5);
        if (n == 0) { for (int k = 0; k < cur.n; k++) g.a[k] = cur.a[k]; g.n = cur.n; }
        else {
            g.a[0] = align(cur.a[0], cur.a[0] + n * p, p);
            g.n = cur.n < K ? cur.n + 1 : K; for (int k = 1; k < g.n; k++) g.a[k] = cur.a[k - 1];
        }
        nxt = g;
    }
};
