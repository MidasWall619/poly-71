// The older runic row, 24 letters, and what the plugin does with them: an inscription is a tune for the LFO, one rune a step, one place in the row a semitone.
#pragma once
#include <array>
#include <string>
namespace nib {
struct Rune { const char* letter; const char* name; const char* means; const char* cut; };      // cut: strokes in a box .6 wide and 1 high
constexpr int kRunes = 24, kLetters = 32, kDivider = -1, kEnd = -2;
// Names and meanings are reconstructions of Proto-Germanic ones; none is recorded in Burgundian. The z with arms at both ends is the form on the Charnay brooch.
inline constexpr Rune kRune[kRunes] = {
    { "f", "FEHU", "cattle, wealth", "0 0 0 1|0 .38 .5 .05|0 .64 .5 .31" }, { "u", "URUZ", "the wild ox", "0 1 0 0 .5 .3 .5 1" }, { "\xc3\xbe", "THURISAZ", "giant", "0 0 0 1|0 .22 .42 .46 0 .7" }, { "a", "ANSUZ", "a god", "0 0 0 1|0 .02 .5 .3|0 .28 .5 .56" },
    { "r", "RAIDO", "the ride, the journey", "0 1 0 0 .45 .22 0 .48 .5 1" }, { "k", "KAUNA", "a boil", ".46 .12 .06 .5 .46 .88" }, { "g", "GEBO", "gift", "0 .04 .6 .96|.6 .04 0 .96" }, { "w", "WUNJO", "joy", "0 0 0 1|0 .02 .44 .27 0 .52" },
    { "h", "HAGALAZ", "hail", "0 0 0 1|.5 0 .5 1|0 .35 .5 .62" }, { "n", "NAUDIZ", "need", ".25 0 .25 1|0 .36 .5 .6" }, { "i", "ISAZ", "ice", ".25 0 .25 1" }, { "j", "JERA", "the good year", ".3 .1 0 .36 .3 .62|.3 .38 .6 .64 .3 .9" },
    { "\xc3\xaf", "IWAZ", "yew", ".3 1 .3 0 .56 .22|.3 1 .04 .78" }, { "p", "PERTHO", "nobody knows", "0 0 0 1|0 0 .26 .22 .52 0|0 1 .26 .78 .52 1" }, { "z", "ALGIZ", "elk", ".3 0 .3 1|0 0 .3 .3 .6 0|0 1 .3 .7 .6 1" }, { "s", "SOWILO", "sun", ".44 0 .06 .3 .44 .64 .06 1" },
    { "t", "TIWAZ", "the god Tiw", ".3 0 .3 1|0 .3 .3 0 .6 .3" }, { "b", "BERKANAN", "birch", "0 0 0 1|0 0 .42 .25 0 .5 .42 .75 0 1" }, { "e", "EHWAZ", "horse", "0 1 0 0 .3 .3 .6 0 .6 1" }, { "m", "MANNAZ", "human", "0 1 0 0 .6 .42|.6 1 .6 0 0 .42" },
    { "l", "LAGUZ", "water", "0 1 0 0 .46 .3" }, { "\xc5\x8b", "INGWAZ", "the god Ing", ".3 .2 .58 .5 .3 .8 .02 .5 .3 .2" }, { "o", "OTHALA", "inheritance", "0 1 .52 .42 .28 .06 .04 .42 .56 1" }, { "d", "DAGAZ", "day", "0 0 0 1 .6 0 .6 1 0 0" },
};
using Words = std::array<signed char, kLetters>;                    // places in the row; kDivider holds the last rune one step longer; kEnd after the last
inline int runeOf(const char* letter) { for (int i = 0; i < kRunes; ++i) if (std::string(kRune[i].letter) == letter) return i; return -1; }
// Latin letters, or runes, to places in the row, by sound: th and ng are one rune, c and q are k, v is w, y is i, x is ks.
inline Words carve(const std::string& s) {
    Words w; w.fill(kEnd); int n = 0; auto put = [&](int r) { if (n < kLetters && !(r == kDivider && (n == 0 || w[(size_t) n - 1] == kDivider))) w[(size_t) n++] = (signed char) r; };
    for (size_t i = 0; i < s.size();) {
        const unsigned char c = (unsigned char) s[i]; unsigned code = c; size_t len = 1; if (c >= 0xe0 && i + 2 < s.size()) { code = (c & 15u) << 12 | ((unsigned char) s[i + 1] & 63u) << 6 | ((unsigned char) s[i + 2] & 63u); len = 3; } else if (c >= 0xc0 && i + 1 < s.size()) { code = (c & 31u) << 6 | ((unsigned char) s[i + 1] & 63u); len = 2; }
        i += len; if (code >= 'A' && code <= 'Z') code += 32; const char next = i < s.size() ? (char) (s[i] >= 'A' && s[i] <= 'Z' ? s[i] + 32 : s[i]) : 0;
        if (code >= 0x16a0 && code <= 0x16ea) { static constexpr unsigned u[kRunes] = { 0x16a0, 0x16a2, 0x16a6, 0x16a8, 0x16b1, 0x16b2, 0x16b7, 0x16b9, 0x16ba, 0x16be, 0x16c1, 0x16c3, 0x16c7, 0x16c8, 0x16c9, 0x16ca, 0x16cf, 0x16d2, 0x16d6, 0x16d7, 0x16da, 0x16dc, 0x16df, 0x16de }; for (int k = 0; k < kRunes; ++k) if (u[k] == code) put(k); continue; }
        if (code == 't' && next == 'h') { put(2); ++i; continue; } if (code == 'n' && next == 'g') { put(21); ++i; continue; }
        if (code == 0xfe || code == 0xde) put(2); else if (code == 0x14b) put(21); else if (code == 0xef || code == 0xcf) put(12); else if (code == 'x') { put(5); put(15); } else if (code == 'c' || code == 'q') put(5); else if (code == 'v') put(7); else if (code == 'y') put(10);
        else if (code >= 'a' && code <= 'z') { const char t[2] = { (char) code, 0 }; put(runeOf(t)); } else if (code == ' ' || code == ':' || code == '.' || code == '-') put(kDivider);
        else if (code >= 0xc0 && code <= 0xff) { const unsigned l = code & 31u; put(runeOf(l < 6 ? "a" : l >= 8 && l < 12 ? "e" : l >= 12 && l < 16 ? "i" : l >= 18 && l < 24 ? "o" : "u")); }
    }
    return w;
}
inline int lettersIn(const Words& w) { int n = 0; while (n < kLetters && w[(size_t) n] != kEnd) ++n; return n; }
inline std::string spell(const Words& w) { std::string s; for (int i = 0; i < lettersIn(w); ++i) s += w[(size_t) i] == kDivider ? ":" : kRune[w[(size_t) i]].letter; return s; }
constexpr const char* kBroochLine = "u\xc3\xbe" "fn\xc3\xbe" "ai:iddan:liano";                 // as read on the Charnay brooch, found in Burgundy, mid-500s; its meaning is not certain
inline double runeStep(int r) { return (r - 12) / 18.0; }           // at full modulation, which is three octaves from end to end, one place in the row is one semitone
}
