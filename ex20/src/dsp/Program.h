#pragma once
#include <cmath>
#include <cstdint>
#include <cstring>
#include <algorithm>
// The small programs that shape every note.
//
// On the instrument a sound's loudness and pitch are each described by a short
// program of 6-byte modules. The loudness programs run in the second main
// processor, the pitch programs inside the voice chips. Both step once every
// 5.12 ms and share one instruction set, with a few differences in rounding.
// Written from the behaviour of the machine; the arithmetic is integer, as there.
namespace ex20 {
using u8 = uint8_t; using u16 = uint16_t; using u32 = uint32_t;

constexpr double kTickSeconds = 10240.0 / 2.0e6; // timer 3 of the 2 MHz bus

inline int quarterSine(int i) { // 0..64 -> 0..127
    if (i == 5) return 16;      // two steps of the machine's sine sit one unit off
    if (i == 49) return 118;
    return std::min(127, (int) std::floor(127.2 * std::sin(i * 3.14159265358979 / 128.0) + 0.35));
}
struct SineTable { u8 t[65]; SineTable() { for (int i = 0; i < 65; ++i) t[i] = (u8) quarterSine(i); } };
inline const u8* sineTable() { static const SineTable s; return s.t; }

struct Program {
    static constexpr int kSize = 48;
    u8  mem[kSize + 4] {};      // [0] start, [1] release start, then the modules. Some instructions write here.
    int len = 44;               // 44 for loudness, 32 for pitch
    bool pitch = false;
    u16 D = 0, A = 0, C = 0;    // value, two work registers
    u8  n1 = 0, n2 = 0, hold = 0;
    u16 lfsr = 0;
    u16 rate = 0, depth = 0; u8 base = 0;  // slow vibrato, pitch side
    bool effectBit = false;     // set: vibrato instructions rest
    bool freeRun = false;       // the noise instruction asked not to wait for the next tick
    bool stopped = false;
    int  pc = 0; bool done = false;

    void load(const u8* src, int n, bool isPitch) {
        std::memset(mem, 0, sizeof mem); std::memcpy(mem, src, (size_t) n); len = n; pitch = isPitch;
    }
    void begin(int keyByte, int dynByte) {
        D = 0; A = (u16) (keyByte << 8 | (A & 255)); C = (u16) (dynByte << 8 | (C & 255)); // low bytes stay from the last note
        n1 = n2 = hold = 0; stopped = false; done = false;
        lfsr = (u16) (pitch ? 0xDB00 : lfsr);
        pc = mem[0];
    }
    void jumpTo(int offset, int dynByte) { // release
        C = (u16) (dynByte << 8 | (C & 255)); n1 = n2 = hold = 0; done = false; pc = offset;
    }
    bool hasRelease() const { return (mem[1] & 0x80) == 0; }

    // One tick. Returns the new value.
    u16 tick() {
        freeRun = false;
        for (int guard = 0; guard < 64; ++guard) if (step()) break;
        return D;
    }

private:
    static u16 sat(u32 v) { return (u16) std::min<u32>(v, 0xffff); }
    u16 mul(u16 v, int m) const {
        if (!pitch) return (u16) ((v * (u32) m) >> 8);
        u32 acc = 0, c = 0; for (int i = 0; i < 8; ++i) { if (m >> i & 1) acc += v; c = acc & 1; acc >>= 1; }
        return (u16) (acc + c);
    }
    u16 mad(u16 v, int m) const {
        if (!pitch) return sat((u32) v + mul(v, m));
        return sat((u32) v + mul(v, m));
    }
    int at(int i) const { return i >= 0 && i < kSize ? mem[i] : 0; }
    void put(int i, int v) { if (i >= 0 && i < kSize) mem[i] = (u8) v; }

    void jump(int cond) {                    // pc already past the condition byte
        int a = cond & 0x3f;
        if (a < 0x30) pc = a;
        else if (a < 0x38) pc += (u8) ((a - 0x2f) * (A >> 8));
        else pc += (u8) ((a - 0x37) * (C >> 8));
    }
    void condition(int cmp) {                // 1 true, 0 equal, -1 false
        int c = at(pc++); bool j;
        if (cmp > 0) j = (c & 0xc0) != 0;
        else if (cmp == 0) j = (c & 0x80) == 0;
        else j = (c & 0xc0) == 0x80;
        if (j) jump(c);
    }
    void flagJump() {                        // always, or depending on the effect switch
        int c = at(pc++);
        if (!(c & 0x80) || (((c >> 6) & 1) == (effectBit ? 1 : 0))) jump(c);
    }
    void counter(u8& n, int reload) {        // pc points at the condition byte
        if (n == 0) { n = (u8) reload; if (n == 0) { ++pc; return; } flagJump(); return; }
        if (n & 0x80) { flagJump(); return; }
        if (--n) flagJump(); else ++pc;
    }
    static int cmp(u16 a, u16 b) { return a > b ? 1 : a == b ? 0 : -1; }
    void clock() {
        if (pitch) { int r = lfsr >> 8; bool c = r & 0x80; r = (r << 1) & 0xff; if (c) r ^= 0x1d; lfsr = (u16) ((r << 8) | (lfsr & 0xff)); return; }
        if (lfsr == 0) lfsr = 0xDB00;
        bool c = lfsr & 0x8000; lfsr = (u16) (lfsr << 1); if (c) lfsr ^= 0x1d87;
    }
    u16 randomSpread(int p) {                // signed, plus or minus p/2 in the high byte
        clock(); int r = lfsr >> 8;
        if (!pitch) return (u16) (p * r - (p << 7));
        u32 acc = 0; int c = 0; u16 v = (u16) (p << 8);
        for (int i = 0; i < 8; ++i) { if (r >> i & 1) acc += v; c = acc & 1; acc >>= 1; }
        u16 h = (u16) ((c << 15) | (v >> 1));
        return (u16) (acc - h);
    }
    bool transfer(u16& reg) {                // move between a register and the program's own bytes
        int p = at(pc++), a = p & 0x3f; bool isD = &reg == &D;
        if (a >= 0x30) {
            if (p & 0x40) return false;
            a -= 0x30;
            if (p & 0x80) reg = (u16) ((!pitch && &reg == &A) ? 0 : a << 8); else reg = (u16) a;
            return isD;
        }
        if (p & 0x40) { put(a, reg >> 8); if (!(p & 0x80)) put(a + 1, reg & 0xff); return isD && pitch; }
        reg = (u16) (at(a) << 8 | ((p & 0x80) ? 0 : at(a + 1)));
        return isD;
    }

    bool step() { // true when the tick is over
        if (pitch) {
            if (pc >= 0x20) {
                if (pc == 0x20 && !done) { done = true; return true; }
                if (pc > 0x20) D = pc < 0x26 ? 0x2d00 : pc == 0x26 ? 0x4000 : pc < 0x2e ? 0x8000 : 0xffff;
                pc = 0x20; done = true; return true;
            }
        } else {
            if (pc >= 0x2c) { if (pc == 0x31) D = 0xffff; else if (pc >= 0x32) D = 0; return true; }
        }
        const int op0 = pc, op = at(pc++);
        if (op & 3) {
            const u16 y = (u16) (at(pc++) << 8 | (op & 0xf0));
            u16& r = (op & 3) == 1 ? D : (op & 3) == 2 ? A : C;
            switch (op & 0x0c) {
                case 0x00: r = y; return (op & 3) == 1;
                case 0x04: r = (u16) (r + y); return (op & 3) == 1;
                case 0x08: condition(cmp(r, y)); return false;   // y < r
                default:   condition(cmp(y, r)); return false;   // y > r
            }
        }
        switch (op) {
            case 0x00: { // stay for so many ticks
                int n = at(pc);
                if (n == 0) { ++pc; return false; }
                if (n & 0x80) { if (n == 0xff && pitch) stopped = true; pc = op0; return true; }
                if (hold == 0) { hold = (u8) n; pc = op0; return true; }
                if (--hold) { pc = op0; return true; }
                ++pc; return false; }
            case 0x04: ++pc; counter(n1, at(pc - 1)); return false;
            case 0x08: counter(n1, A >> 8); return false;
            case 0x0c: counter(n1, C >> 8); return false;
            case 0x14: ++pc; counter(n2, at(pc - 1)); return false;
            case 0x18: counter(n2, A >> 8); return false;
            case 0x1c: counter(n2, C >> 8); return false;
            case 0x10: return noise(op0);
            case 0x20: A = randomSpread(at(pc++)); return false;
            case 0x30: C = randomSpread(at(pc++)); return false;
            case 0x24: condition(cmp(D, A)); return false;
            case 0x28: condition(cmp(D, C)); return false;
            case 0x2c: condition(cmp(A, C)); return false;
            case 0x34: condition(cmp(A, D)); return false;
            case 0x38: condition(cmp(C, D)); return false;
            case 0x3c: condition(cmp(C, A)); return false;
            case 0x40: A = (u16) -A; return false;
            case 0x44: D = A; return true;
            case 0x48: D = C; return true;
            case 0x4c: A = C; return false;
            case 0x50: C = (u16) -C; return false;
            case 0x54: A = D; return false;
            case 0x58: C = D; return false;
            case 0x5c: C = A; return false;
            case 0x60: std::swap(A, C); return false;
            case 0x64: D = (u16) (D + A); return true;
            case 0x68: D = sat((u32) D + C); return true;
            case 0x6c: A = (u16) (A + C); return false;
            case 0x70: flagJump(); return false;
            case 0x74: A = (u16) (A + D); return false;
            case 0x78: C = (u16) (C + D); return false;
            case 0x7c: C = (u16) (C + A); return false;
            case 0x80: return quickVibrato(op0);
            case 0x84: D = (u16) (D - A); return true;
            case 0x88: D = D < C ? 0 : (u16) (D - C); return true;
            case 0x8c: A = (u16) (A - C); return false;
            case 0x90: return slowVibrato(op0);
            case 0x94: A = (u16) (A - D); return false;
            case 0x98: C = (u16) (C - D); return false;
            case 0x9c: C = (u16) (C - A); return false;
            case 0xa0: return arpeggio(op0);
            case 0xa4: return transfer(D);
            case 0xa8: return transfer(A);
            case 0xac: return transfer(C);
            case 0xb0: A = sat((u32) A * (u32) at(pc++)); return pitch;
            case 0xc0: C = sat((u32) C * (u32) at(pc++)); return pitch;
            case 0xb4: D = mul(D, at(pc++)); return true;
            case 0xb8: A = mul(A, at(pc++)); return false;
            case 0xbc: C = mul(C, at(pc++)); return false;
            case 0xc4: D = mad(D, at(pc++)); return true;
            case 0xc8: A = mad(A, at(pc++)); return false;
            case 0xcc: C = mad(C, at(pc++)); return false;
            case 0xd0: D = mul(D, A >> 8); return true;
            case 0xd4: D = mul(D, pitch ? lfsr >> 8 : C >> 8); return true; // the voice chip really reads its random byte here
            case 0xd8: A = mul(A, C >> 8); return false;
            case 0xdc: C = mul(C, C >> 8); return false;
            case 0xe0: D = mad(D, A >> 8); return true;
            case 0xe4: D = mad(D, C >> 8); return true;
            case 0xe8: A = mad(A, C >> 8); return false;
            case 0xec: C = mad(C, A >> 8); return false;
            case 0xf0: if (A >> 8) D = mul(D, 256 - (A >> 8)); return true;
            case 0xf4: if (C >> 8) D = mul(D, 256 - (C >> 8)); return true;
            case 0xf8: if (C >> 8) A = mul(A, 256 - (C >> 8)); return false;
            case 0xfc: if (A >> 8) C = mul(C, 256 - (A >> 8)); return false;
        }
        return true;
    }

    bool quickVibrato(int op0) { // value jumps down and up by a ratio every so many ticks
        if (effectBit) { pc = op0; return true; }
        if (n1 == 0) { hold = (u8) ~hold; n1 = (u8) at(op0 + 3); if (n1 == 0) { pc = op0; return true; } }
        --n1; pc = op0;
        D = hold ? mul(D, at(op0 + 1)) : mad(D, at(op0 + 2));
        return true;
    }
    bool slowVibrato(int op0) { // sine with rising speed and depth
        pc = op0;
        if (effectBit) return true;
        const u8* T = sineTable();
        if (pitch) {
            if (hold == 0) {
                hold = (u8) at(op0 + 1); if (hold == 0) return true;
                put(op0 + 1, D & 0xff); lfsr = (u16) ((D & 0xff00) | (lfsr & 0xff));
                rate = (u16) at(op0 + 2); depth = (u16) at(op0 + 3); C = 0x4000;
                n1 = 0; n2 = (u8) rate; A = depth;
            } else {
                if (hold != 1) { --hold; rate = (u16) (rate + at(op0 + 2)); depth = (u16) (depth + at(op0 + 3)); n1 = (u8) (rate >> 8); n2 = (u8) rate; A = depth; }
                C = (u16) (C + rate);
            }
            int p = C >> 8; if (p & 0x40) p = -p; p &= 0x7f; int v = 0;
            if (p) { u32 acc = 0; for (int i = 0; i < 8; ++i) { if (T[p] >> i & 1) acc += depth; acc >>= 1; } v = (int) (acc >> 3); if (C & 0x8000) v = -v; }
            D = (u16) (v + ((lfsr & 0xff00) | at(op0 + 1)));
        } else {
            if (hold == 0) {
                hold = (u8) at(op0 + 1); if (hold == 0) return true;
                A = D; C = 0; rate = (u16) at(op0 + 2); depth = (u16) at(op0 + 3);
            } else if (hold != 1) { --hold; rate = (u16) (rate + at(op0 + 2)); depth = (u16) (depth + at(op0 + 3)); }
            n1 = (u8) (rate >> 8); n2 = (u8) rate; lfsr = depth;
            C = (u16) (C + rate);
            int p = C >> 8; if (p & 0x40) p = -p; p &= 0x7f;
            int lo = T[p] * (depth & 0xff); int v = T[p] * (depth >> 8) + (lo >> 8) + (lo >> 7 & 1);
            D = (u16) std::clamp((int) A + (C & 0x8000 ? -v : v), 0, 0xffff);
        }
        return true;
    }
    bool noise(int op0) {
        if (pitch) {
            if (hold == 0) { hold = (u8) at(op0 + 3); if (hold == 0) { pc = op0 + 4; return false; } clock(); }
            else if (hold & 0x80) {
                int p = at(op0 + 3), r = lfsr >> 8; bool c1 = p & 0x80; p = (p << 1) & 0xff; bool c2 = r & 0x80; r = ((r << 1) | c1) & 0xff;
                if (c2) { p ^= 0x87; r ^= 0x1d; }
                put(op0 + 3, p); lfsr = (u16) ((r << 8) | (lfsr & 0xff)); freeRun = true;
            } else { if (--hold == 0) { pc = op0 + 4; return false; } clock(); }
            int p = at(op0 + 2), r = lfsr >> 8, acc = 0, c = 0;
            for (int i = 0; i < 8; ++i) { if (p >> i & 1) acc += r; c = acc & 1; acc >>= 1; }
            acc += c; int now = (acc & 0xff) - (p >> 1);
            int prev = (int8_t) at(op0 + 1); put(op0 + 1, now & 0xff);
            D = (u16) (D + (((now - prev) * 16) & 0xfff0));
            pc = op0; return true;
        }
        if (hold == 0) { put(op0 + 1, D >> 8); hold = (u8) at(op0 + 3); if (hold == 0) { pc = op0 + 4; return false; } }
        else if (!(hold & 0x80)) { if (--hold == 0) { pc = op0 + 4; return false; } }
        clock(); int p = at(op0 + 2), v = ((p * (lfsr >> 8)) >> 8) - (p >> 1) + at(op0 + 1);
        D = (u16) (((v & 0xff) << 8) | (D & 0xff));
        pc = op0; return true;
    }
    bool arpeggio(int op0) { // up to six steps, each a time and a 16-bit change of the value
        if (hold == 0) hold = 3;
        bool expired;
        if (n1 == 0) { n1 = (u8) at(op0 + hold); expired = n1 == 0; }
        else { if (n1 & 0x80) { pc = op0; return true; } --n1; expired = n1 == 0; }
        while (expired) {
            hold = (u8) (hold + 3);
            if (hold > 18) {
                pc = op0 + hold; D = (u16) (at(pc - 2) << 8 | at(pc - 1)); hold = 0; n1 = 0; return true;
            }
            n1 = (u8) at(op0 + hold); expired = n1 == 0;
        }
        D = (u16) (D + (at(op0 + hold - 2) << 8 | at(op0 + hold - 1)));
        pc = op0; return true;
    }
};
}
