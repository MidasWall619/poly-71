#pragma once
#include "Program.h"
// One voice chip: a Z8 microcontroller and an 8-bit converter.
//
// It keeps one cycle of the wave in 64 bytes and puts out a sample each time its
// timer runs out, so the sample rate follows the note. Low notes are drawn with
// 8, 4 or 2 averaged points between wave points, high notes skip points.
// The timer counts 1.5 MHz pulses; the three bits below one count are spread
// over eight samples.
namespace ex20 {

constexpr double kTimerHz = 1.5e6;

struct NoteTiming { int octave = 6, key = 1, last = 1, period = 0x600; bool formant = false; };

// Which octave, key number and base period belong to a note (0 = MIDI 24).
inline NoteTiming noteTiming(int n, bool formantWave) {
    NoteTiming t; n = std::clamp(n, 0, 90);
    t.key = std::clamp(3 * (n - 5), 1, 255);
    const double f = 440.0 * std::pow(2.0, (n + 24 - 69) / 12.0);
    if (!formantWave) {
        t.octave = n <= 12 ? 5 : std::min(10, 6 + (n - 13) / 12);
        t.period = (int) std::lround(12.0e6 / f / (double) (1 << (12 - t.octave)));
        t.last = t.key; return t;
    }
    // Formant waves keep one speed; the note sets how soon the wave starts again.
    int steps; int oct = 5;
    if (n < 18) { steps = 320; if (n < 2) oct = 4; }
    else steps = (int) std::lround(48.0e6 / f / 1704.5);
    t.octave = oct; t.formant = true;
    t.period = (int) std::lround(48.0e6 / f / steps / (oct == 4 ? 2 : 1));
    if (steps > 64) { t.octave |= 0x10; t.last = steps - 65; }
    else t.last = steps - 1;
    return t;
}

struct NoteOn {
    const u8* waveBlock = nullptr;   // 212 bytes: level, bass 64, tenor 64, alto 32, soprano 16, rest formant
    const u8* pitchProgram = nullptr;// 32 bytes
    NoteTiming timing; int period = 0; int dynamics = 0x40; bool wheel = true, effectBit = false;
};

// Offsets stored behind the waves: one correction per possible cycle length, so
// that a shortened formant wave still averages to the middle.
inline int formantRestIndex(int last) {
    if (last < 4 || last >= 63) return 0;
    if (last <= 20) return 0xb1 + last - 4;
    static const u8 firsts[] = { 22, 23, 24, 26, 28, 29, 31, 33, 35, 37, 39, 42, 44, 47, 50, 53, 56, 59 };
    int i = 0xc1; for (u8 f : firsts) if (last >= f) ++i;
    return i;
}

class VoiceChip {
public:
    Program pitch;
    u8 out = 0x80;                   // what the converter holds
    bool running = false;

    // Pitch wheel as the chip gets it: a sign, seven bits of size and a two-bit range.
    void setBend(double semitones) {
        const double r = std::pow(2.0, -semitones / 12.0), d = std::abs(r - 1.0);
        bendUp = r < 1.0; bendShift = 0;
        while (bendShift < 3 && d * (double) (2 << bendShift) < 0.996) ++bendShift;
        bendSize = std::min(127, (int) std::lround(d * 128.0 * (double) (1 << bendShift)));
    }
    void setBendRaw(bool up, int size, int shift) { bendUp = up; bendSize = size; bendShift = shift; }

    static int waveStart(const NoteTiming& t) {
        if (!t.formant) { const int o = t.octave & 15; return o <= 7 ? 0x01 : o == 8 ? 0x41 : o == 9 ? 0x81 : 0xa1; }
        if (t.octave & 0x10) return t.key > 0x5d ? 0x41 : 0x01;
        return t.last >= 0x20 ? 0x41 : t.last >= 0x10 ? 0x81 : 0xa1;
    }

    void noteOn(const NoteOn& n) {
        timing = n.timing; basePeriod = n.period & 0xfff; wheel = n.wheel;
        len = timing.last; r15 = len;
        loadWave(n.waveBlock);
        pos = timing.formant && !(timing.octave & 0x10) ? 0 : 0x40;
        if (!timing.formant) pos = 0;
        pitch.load(n.pitchProgram, 32, true); pitch.effectBit = n.effectBit; pitch.begin(timing.key, n.dynamics);
        const int e = n.pitchProgram[1];
        next = e == 0xf2 ? Short : e >= 0xc4 ? Skip : Silent; now = Silent;
        running = true; started = false; repeat = true;
        pitch.tick(); compute();
        // The first value is used when the clock line ticks; then the timer starts.
    }
    void release(int dyn) { if (running && pitch.hasRelease()) { pitch.jumpTo(pitch.mem[1], dyn); repeat = false; pitch.tick(); compute(); } }
    void stop() { running = false; out = 0x80; }

    // The clock line, every 5.12 ms. Values are worked out one tick ahead.
    void tick() {
        if (!running) return;
        apply();
        if (!started) { started = true; now = next; load = count = timerPeriod; return; }
        if (repeat) repeat = false;
        pitch.tick();
        if (pitch.stopped) { stop(); return; }
        compute();
    }

    // Timer pulses (1.5 MHz) until the next sample.
    int interval() const { return started ? count * scale : 64; }
    void sample() {
        if (!started || !running) return;
        count = load; scale = prescale;            // the timer reloads by itself, then the program runs
        dither = (u8) ((dither << 1) | (dither >> 7));
        load = following + (dither & 1); following = timerPeriod;
        step();
    }
    double sampleRate() const { return kTimerHz / (timerPeriod * prescale); }
    const u8* wave() const { return R; }
    int periodCount() const { return timerPeriod; }
    int row() const { return tableRow; }

private:
    enum H { Silent, X8a, X8b, X8c, X8d, X8e, X8f, X8g, X8h, X4a, X4b, X4c, X4d, X2a, X2b, Skip, Paused, PausedB, PausedC, Short };
    static bool isStride(int h) { return h >= Skip; }

    u8 R[64] {};
    int pos = 0, r14 = 0x80, r15 = 0x80, len = 0;
    int now = Silent, next = Silent;
    int timerPeriod = 100, prescale = 1, scale = 1, load = 100, following = 100, count = 100, tableRow = 0; u8 dither = 0;
    bool started = false, repeat = false;
    NoteTiming timing; int basePeriod = 0x600; bool wheel = true;
    bool bendUp = false; int bendSize = 0, bendShift = 3;
    int pendingPeriod = 0x3500, pendingRow = 0x26;

    static int avg(int a, int b) { return (a + b) >> 1; }
    int W() const { return R[pos & 63]; }

    void loadWave(const u8* b) {
        const int s = waveStart(timing);
        if (!timing.formant) {
            const int o = timing.octave & 15;
            if (o < 9) { std::memcpy(R, b + s, 64); return; }
            int a = b[s];
            if (o == 9) {
                for (int i = 31; i > 0; i -= 2) {
                    const int k = (i - 1) * 2; int v = b[s + i];
                    R[k + 2] = (u8) v; a = avg(a, v); R[k + 3] = (u8) a;
                    a = b[s + i - 1]; R[k] = (u8) a; R[k + 1] = (u8) avg(v, a);
                }
                return;
            }
            for (int i = 15; i >= 0; --i) {
                const int k = i * 4, v = b[s + i], m = avg(v, a);
                R[k] = (u8) v; R[k + 2] = (u8) m; R[k + 3] = (u8) avg(a, m); R[k + 1] = (u8) avg(m, v); a = v;
            }
            return;
        }
        if (!(timing.octave & 0x10)) {
            const int ri = formantRestIndex(len), off = ri ? b[ri] : 0;
            for (int i = 0; i <= len && i < 64; ++i) R[i] = (u8) (b[s + i] - off);
            return;
        }
        // The wave waits at its last point until the note's period is over; that
        // point is chosen so that the pause adds no offset.
        int hi = b[s + 63], acc = hi << 7;             // half the last point, in 8.8
        acc += 0x100; acc += len << 8; int c = acc >> 16; acc = ((acc & 0xffff) >> 1) | (c << 15);
        int den = 0x41 + len; c = den >> 8; den = ((den & 0xff) << 7) | (c << 15);
        int q = 0;
        for (int i = 0; i < 8; ++i) { q <<= 1; if (acc >= den) { acc -= den; q |= 1; } den >>= 1; }
        R[63] = (u8) q; const int d = q - b[s + 63];
        for (int i = 62; i >= 0; --i) R[i] = (u8) (b[s + i] + d);
    }

    void compute() {
        const u32 v = pitch.D; u32 acc = 0; bool over = false; int oct = timing.octave & 15;
        for (int i = 0; i < 12; ++i) { if (basePeriod >> i & 1) acc += v; if (i < 11) acc >>= 1; }
        if (acc > 0xffff) { over = true; acc >>= 1; }
        bool down = over;
        if (wheel && bendSize) {
            u32 b = 0, c = 0;
            for (int i = 0; i < 7; ++i) { if (bendSize >> i & 1) b += acc; c = b & 1; b >>= 1; }
            for (int i = 0; i < bendShift; ++i) { c = b & 1; b >>= 1; }
            if (bendUp) acc = (acc - b - c) & 0xffff;
            else { acc += b + c; if (acc > 0xffff) { acc >>= 1; if (over) oct = std::max(0, oct - 1); down = true; } }
        }
        if (down) oct = std::max(0, oct - 1);
        else while ((acc >> 8) < 0x1e) { if (oct >= 15) { acc = 0x1e00; break; } ++oct; acc = (acc << 1) & 0xffff; }
        pendingPeriod = (int) acc;
        pendingRow = (timing.formant ? timing.octave & 0x10 : 0x20) + oct;
        if (next == Short && strideOf(pendingRow) * 2 >= r15) pendingRow = 0x0f;
    }
    static int strideOf(int row) {
        const int o = row & 15;
        if (row >= 0x20) return o <= 7 ? 0x80 : o <= 13 ? 1 << (o - 8) : 0;
        return o <= 5 ? 1 : o <= 10 ? 1 << (o - 5) : 0;
    }
    void apply() {
        timerPeriod = following = pendingPeriod >> 8;
        static const u8 spread[8] = { 0x00, 0x01, 0x11, 0x15, 0x55, 0xea, 0xee, 0xfe };
        dither = spread[(pendingPeriod >> 5) & 7];
        const int row = pendingRow, o = row & 15, st = strideOf(row);
        tableRow = row; prescale = o <= 5 ? 32 >> o : 1;
        if (st == 0x80) {                              // drawn between the points
            const int h = o <= 5 ? X8a : o == 6 ? X4a : X2a;
            if (isStride(next)) { r14 = r15 = W(); now = h; }
            next = h;
        } else {
            const int h = st == 0 ? Silent : row < 0x10 ? Short : row < 0x20 ? Paused : Skip;
            r14 = st; if (!isStride(next)) now = h;
            next = h;
        }
    }

    void step() {
        switch (now) {
            case Silent: out = 0x80; pos = 0x40; now = next; break;
            case X8a: out = (u8) r15; now = X8b; pos |= 0x40; r15 = avg(r15, r14); break;
            case X8b: out = (u8) r15; now = X8c; r15 = avg(r14, W()); break;
            case X8c: out = (u8) r14; now = X8d; ++pos; r14 = W(); break;
            case X8d: out = (u8) r15; now = X8e; --pos; r14 = avg(r14, W()); r15 = r14; break;
            case X8e: out = (u8) W(); now = X8f; r14 = avg(avg(r14, W()), W()); break;
            case X8f: out = (u8) r14; now = X8g; r14 = avg(W(), r15); ++pos; break;
            case X8g: out = (u8) r14; now = X8h; pos &= 63; r14 = avg(r14, r15); break;
            case X8h: out = (u8) r14; now = next; r14 = avg(W(), r15); break;
            case X4a: out = (u8) r15; now = X4b; pos = (pos + 1) & 63; r15 = avg(r15, r14); break;
            case X4b: out = (u8) r15; now = X4c; r15 = avg(W(), r14); break;
            case X4c: out = (u8) r14; now = X4d; r14 = avg(r14, r15); break;
            case X4d: out = (u8) r14; now = next; r14 = W(); break;
            case X2a: out = (u8) r15; now = X2b; pos = (pos + 1) & 63; r15 = W(); break;
            case X2b: out = (u8) r14; now = next; r15 = avg(r15, r14); r14 = W(); break;
            case Skip: out = (u8) W(); now = next; pos = (pos + r14) & 63; break;
            case Paused: out = (u8) W(); pos += r14; if (pos & 0x80) { pos = (pos - r15) & 0xff; now = PausedB; } break;
            case PausedB: { pos = (pos - 0x81) & 0xff; pos += r14; if (pos > 0xff) { pos = 0x40; now = Paused; } else now = PausedC; break; }
            case PausedC: pos += r14; if (pos > 0xff) { pos = 0x40; now = Paused; } break;
            case Short: out = (u8) W(); if ((pos & 0x7f) >= r15) { pos = 0; now = Short; } else pos += r14; break;
        }
    }
};
}
