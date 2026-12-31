// Two more banks. "1982 tour" follows the list of factory programs printed in the owner's manual (chapter 28): the same
// kind of sound, on the wavetable and keyboard mode the list names. Every setting is ours, found without the originals.
#pragma once
#include "Program.h"
#include <initializer_list>
#include <vector>

namespace wave {
struct Make {                                                // writes both groups until b() is called, then only group B
    Program p; int from = 0;
    Make(const char* name, int table, int mode = 0) : p(name) { p.s[TableNo] = table; p.s[Keyb] = mode; for (auto& g : p.g) { g[S1] = 0; g[Detu] = 2; } }
    Make& set(int id, int v) { for (int g = from; g < 2; ++g) p.g[(size_t) g][(size_t) id] = v; return *this; }
    Make& b() { from = 1; return *this; }
    Make& loud(int v) { for (auto& g : p.g) g[Env2Loud] = v; return *this; }
    Make& balance(int a, int c) { p.g[0][Env2Loud] = a; p.g[1][Env2Loud] = c; return *this; }
    Make& waves(int osc, int sub, int env = 0) { return set(WavesOsc, osc).set(WavesSub, sub).set(Env1Waves, env); }
    Make& alone(int osc, int sub, int env = 0) { return waves(osc, sub, env).set(SW, 1); }                    // the sub's wave stands still
    Make& vcf(int cut, int emph = 0, int env = 0) { return set(Cutoff, cut).set(Emphasis, emph).set(Env1Vcf, env); }
    Make& env1(int a, int d, int s, int r) { return set(A1, a).set(D1, d).set(S1, s).set(R1, r); }
    Make& env2(int a, int d, int s, int r) { return set(A2, a).set(D2, d).set(S2, s).set(R2, r); }
    Make& bend(int d, int att, bool sub = true, int a = 0) { return set(A3, a).set(D3, d).set(Att3, att).set(EO, 1).set(ES, sub); }
    Make& lfo(int rate, int depth, int shape = 0, int delay = 0) { return set(LfoRate, rate).set(ModDepth, depth).set(LfoShape, shape).set(LfoDelay, delay); }
    Make& moves(int pitch, int wave, int filter = 0, int loudness = 0) { return set(MO, pitch).set(MS, pitch).set(MW, wave).set(MF, filter).set(ML, loudness); }
    Make& semis(std::initializer_list<int> l) { for (size_t i = 0; i < 8; ++i) p.s[Sem1 + i] = *(l.begin() + i % l.size()); return *this; }
    Make& split(int n) { p.s[Split] = n; return *this; }
    operator Program() const { return p; }
};
enum LfoShapes { Triangle = 0, Down = 20, Up = 36, Square = 52 };

inline std::vector<Program> wild() {
    using M = Make; return {
        M("One Finger Cinema", 28, 3).waves(6, 5, 14).env1(32, 28, 30, 24).env2(20, 18, 60, 26).vcf(40, 10, 14).set(Detu, 3).semis({ 12, 24, 31, 36, 39, 43, 46, 50 }).loud(52),
        M("Angry Bees", 24, 3).waves(24, 9).env2(4, 18, 63, 10).vcf(46, 26).lfo(62, 40, Triangle).moves(1, 1).b().lfo(52, 46, Triangle).b().set(Detu, 4).semis({ 24, 25, 23, 24, 36, 35, 24, 37 }).loud(60),
        M("Whale Song", 27).waves(8, 6, 30).env1(32, 30, 0, 26).env2(24, 28, 40, 30).vcf(42, 22, 14).bend(30, 48, true, 28).lfo(8, 26).set(Detu, 3).semis({ 12 }).loud(63),
        M("Laser Tag", 28).waves(12, 7, 40).env1(0, 12, 0, 8).env2(0, 20, 0, 14).vcf(52, 24, 12).bend(10, 63).set(Detu, 6).loud(63),
        M("Melting Clocks", 2).waves(12, 10, 26).env1(0, 24, 0, 24).env2(0, 26, 20, 28).vcf(54).bend(32, 5, false).set(Detu, 3).loud(58),
        M("Broken Music Box", 2).waves(20, 12, 20).env1(0, 12, 0, 12).env2(0, 20, 0, 20).vcf(58).set(Detu, 6).lfo(4, 14).semis({ 24, 36, 31, 48, 24, 43, 36, 55 }).loud(60),
        M("Alien Voicemail", 27).waves(18, 3, 20).env1(8, 14, 10, 12).env2(4, 18, 50, 12).vcf(56, 22).lfo(22, 34, Square).moves(0, 1).bend(12, 14).set(Detu, 4).loud(63),
        M("Dial-Up Seance", 20).waves(25, 7).env2(8, 28, 56, 28).vcf(50, 20).lfo(62, 48, Up).moves(0, 1).set(Detu, 6).set(A3, 0).b().lfo(14, 48, Square).loud(63),
        M("Gong Under Water", 4, 3).waves(8, 5, 30).env1(0, 28, 0, 28).env2(0, 30, 0, 32).vcf(36, 20, 20).lfo(6, 14).set(Detu, 4).semis({ 0, 12, 18, 23, 26, 32, 37, 41 }).loud(63),
        M("Growler", 26, 3).waves(24, 3, 8).env1(0, 18, 24, 8).env2(0, 18, 63, 8).vcf(24, 40, 14).lfo(26, 46, Triangle).moves(0, 1, 1).set(Detu, 3).semis({ 0, 12, 12, 0 }).loud(62),
        M("Glass Elevator", 4, 1).waves(4, 9, 50).env1(40, 32, 0, 30).env2(12, 28, 50, 28).vcf(54).set(Detu, 6).b().waves(34, 3, 0).lfo(2, 40, Down).moves(0, 1).set(Detu, 3).loud(60),
        M("Haunted Carousel", 15, 1).waves(10, 14).env2(4, 18, 56, 10).vcf(44, 16).lfo(16, 26).moves(1, 0, 0, 1).set(Detu, 6).b().lfo(10, 34).set(Detu, 4).semis({ 24, 36 }).loud(63),
        M("Submarine Ping", 22).waves(0, 0, 30).env1(0, 32, 0, 32).env2(0, 32, 0, 32).vcf(48, 40, 10).set(Detu, 1).set(KF, 3).semis({ 36 }).loud(63),
        M("Two Planets", 21, 1).waves(6, 4, 40).env1(48, 32, 10, 32).env2(28, 28, 56, 32).vcf(52, 14).set(Detu, 3).b().waves(32, 5, 0).lfo(0, 40).moves(0, 1).set(Detu, 4).semis({ 12, 36 }).loud(62),
        M("Zipper Teeth", 28).waves(0, 12, 54).env1(0, 8, 0, 6).env2(0, 16, 20, 6).vcf(62, 8).set(Detu, 2).set(TW, 1).loud(60),
        M("Moth At The Lamp", 11).waves(28, 4).env2(12, 22, 63, 22).vcf(58, 12).lfo(62, 56).moves(0, 1, 1, 1).set(Detu, 5).b().lfo(60, 50).loud(62),
        M("Iron Cathedral", 13, 2).waves(26, 10, 20).env1(0, 28, 10, 28).env2(8, 32, 54, 32).vcf(60).set(Detu, 6).b().waves(14, 8).set(Detu, 3).semis({ 12, 24, 31, 36, 12, 24, 31, 36 }).loud(63),
        M("Endless Stairs", 23).waves(25, 6).env2(8, 28, 58, 24).vcf(54, 14).lfo(0, 48, Up).moves(0, 1).set(Detu, 3).loud(54),
        M("Robot Lullaby", 25).waves(24, 9, 10).env1(0, 14, 0, 14).env2(4, 18, 40, 18).vcf(56, 18, 8).lfo(12, 24, Square).moves(0, 1).set(Detu, 6).loud(63),
        M("Collapsing Star", 16, 3).waves(44, 8).env1(0, 36, 0, 36).env2(0, 36, 0, 36).vcf(22, 30, 40).bend(42, 0).set(Detu, 4).semis({ 24, 31, 36, 43, 24, 19, 12, 48 }).loud(60),
        M("Neon Rain", 20).waves(4, 11, 42).env1(0, 18, 0, 18).env2(0, 14, 0, 24).vcf(58, 10).set(Detu, 7).semis({ 24, 24, 36, 24, 31, 24, 36, 43 }).loud(63),
        M("Thunder Table", 13, 3).waves(28, 0, 0).env1(0, 24, 0, 24).env2(0, 26, 0, 28).vcf(46, 16, 20).bend(18, 12).lfo(62, 44, Square).moves(0, 1).set(Detu, 4).set(KW, 0).semis({ 0, 1, 7, 12, 6, 0, 13, 8 }).loud(63),
        M("Split Personality", 28, 8).waves(18, 9, 30).env1(0, 18, 14, 8).env2(0, 18, 56, 8).vcf(50, 26).lfo(34, 14, Triangle, 26).set(Detu, 3).b().waves(2, 3, 12).vcf(20, 44, 30).env1(0, 12, 0, 6).env2(0, 18, 40, 6).lfo(34, 0).semis({ 24, 12, 24, 12, 36, 0, 24, 12 }).loud(63),
        M("Last Transmission", 22, 1).waves(2, 4, 52).env1(0, 38, 0, 36).env2(0, 36, 0, 36).vcf(52, 24, 12).lfo(62, 30, Square).moves(0, 0, 1).set(Detu, 2).b().set(UW, 1).waves(18, 9, 0).env2(32, 30, 44, 36).lfo(0, 30).moves(0, 1).semis({ 24, 36 }).loud(62),
    };
}

inline std::vector<Program> tour() {
    using M = Make; return {
        M("E-Bass", 15).waves(26, 5, 24).env1(0, 12, 0, 6).env2(0, 20, 24, 6).vcf(30, 14, 24).set(Detu, 1).semis({ 12 }).loud(62),
        M("Percussive Polysynth", 30).waves(4, 2, 8).env1(0, 12, 6, 8).env2(0, 18, 30, 8).vcf(42, 16, 24).set(Detu, 2).loud(63),
        M("Stage Piano", 8).alone(8, 2, 18).env1(0, 14, 0, 10).env2(0, 24, 0, 10).vcf(48, 0, 12).set(Detu, 1).set(VF, 1).loud(63),
        M("Reed Piano", 8).waves(22, 4, 20).env1(0, 14, 0, 8).env2(0, 20, 0, 6).vcf(52, 0, 14).set(Detu, 1).set(VF, 1).loud(63),
        M("Vibes With Tremolo", 0).waves(2, 4, 10).env1(0, 10, 0, 10).env2(0, 24, 0, 18).vcf(60).lfo(34, 40).moves(0, 0, 0, 1).set(Detu, 1).set(EO, 0).loud(63),
        M("Blue Wave", 17).waves(2, 8, 46).env1(20, 26, 16, 22).env2(8, 22, 54, 18).vcf(52, 12).set(Detu, 3).loud(62),
        M("Percussion With Fifth", 24).waves(14, 0, 14).env1(0, 10, 0, 8).env2(0, 16, 20, 8).vcf(54).set(Detu, 5).loud(63),
        M("Bright Wave", 8).waves(30, 6, 20).env1(8, 20, 10, 16).env2(4, 20, 50, 14).vcf(60, 6, 6).set(Detu, 3).loud(63),
        M("Wave Sound 8", 0).waves(8, 6, 40).env1(0, 20, 8, 16).env2(4, 20, 48, 14).vcf(56, 10).set(Detu, 3).loud(63),
        M("Wave Modulation", 6, 1).waves(26, 5).env2(8, 22, 58, 16).vcf(52).lfo(4, 44).moves(0, 1).set(Detu, 3).b().lfo(2, 44).set(Detu, 2).loud(48),
        M("Grand Piano", 13).waves(2, 4, 14).env1(0, 14, 0, 12).env2(0, 30, 0, 10).vcf(63).set(Detu, 1).set(VF, 1).set(KL, 5).loud(63),
        M("Click Sustain", 24, 1).waves(6, 6, 48).env1(0, 6, 0, 6).env2(0, 14, 50, 10).vcf(58).set(Detu, 2).b().set(Detu, 6).loud(60),
        M("Percussive", 24).waves(4, 12, 36).env1(0, 10, 0, 8).env2(0, 14, 0, 10).vcf(58).set(Detu, 2).loud(63),
        M("Power Spinet", 13, 1).waves(28, 12, 16).env1(0, 14, 0, 10).env2(0, 22, 0, 8).vcf(62).set(Detu, 2).set(VL, 0).b().set(Detu, 6).loud(63),
        M("Percussive Sync", 28).waves(6, 3, 44).env1(0, 12, 0, 8).env2(0, 18, 26, 8).vcf(58).set(Detu, 2).loud(60),
        M("Space Spinet", 5).waves(14, 8, 34).env1(0, 18, 0, 18).env2(0, 28, 0, 26).vcf(58).set(Detu, 3).lfo(6, 8).loud(63),
        M("Wave Sound 16", 18).waves(2, 6, 50).env1(12, 24, 24, 18).env2(4, 20, 54, 14).vcf(52, 14).set(Detu, 3).loud(56),
        M("Bright Piano", 23).waves(16, 6, 24).env1(0, 14, 0, 10).env2(0, 24, 0, 8).vcf(50, 0, 12).set(Detu, 1).set(VF, 1).loud(56),
        M("Banana", 20, 1).waves(4, 3, 10).env1(8, 12, 0, 8).env2(4, 16, 40, 10).vcf(44, 28, 24).bend(8, 20).set(Detu, 2).b().set(Detu, 3).loud(63),
        M("Run Through The Table", 15).waves(0, 2, 58).env1(40, 32, 0, 26).env2(4, 28, 60, 22).vcf(56).set(Detu, 3).loud(52),
        M("Synthesizer", 0).waves(40, 4).env1(4, 18, 20, 12).env2(4, 18, 54, 12).vcf(46, 18, 20).set(Detu, 2).loud(63),
        M("Pulse Width Synth", 28).waves(13, 6).env2(4, 18, 58, 12).vcf(48, 10).lfo(6, 24).moves(0, 1).set(Detu, 3).loud(58),
        M("Resonant Attack", 14).waves(48, 6).env1(0, 12, 0, 8).env2(0, 18, 54, 12).vcf(46, 30, 26).set(Detu, 2).loud(63),
        M("Pling", 24).waves(40, 6, 16).env1(0, 8, 0, 8).env2(0, 12, 0, 14).vcf(62).set(Detu, 6).loud(60),
        M("Long Saw Modulation", 28).waves(22, 4).env2(16, 26, 58, 26).vcf(50, 12).lfo(6, 40, Down).moves(0, 1).set(Detu, 3).loud(58),
        M("Long Resonant Sweep", 27).waves(36, 6, 0).env1(32, 30, 10, 28).env2(12, 26, 58, 28).vcf(28, 38, 40).set(Detu, 3).loud(63),
        M("Resonant Percussion", 9).waves(12, 9, 24).env1(0, 10, 0, 8).env2(0, 24, 20, 12).vcf(54, 22, 18).set(Detu, 2).loud(63),
        M("Steel Percussion", 13, 1).waves(34, 10, 14).env1(0, 10, 0, 10).env2(0, 22, 0, 16).vcf(62).set(Detu, 2).b().set(Detu, 6).loud(63),
        M("Bell Percussion", 2).waves(30, 10, 22).env1(0, 12, 0, 12).env2(0, 18, 0, 18).vcf(62).set(Detu, 3).loud(60),
        M("Hard Bell Percussion", 4).waves(24, 13, 30).env1(0, 10, 0, 10).env2(0, 18, 0, 18).vcf(63).set(Detu, 6).loud(63),
        M("Bell", 4).waves(20, 8, 24).env1(0, 22, 0, 22).env2(0, 26, 0, 26).vcf(60).set(Detu, 5).loud(63),
        M("Long Space Bell", 24).waves(12, 7, 40).env1(0, 28, 0, 28).env2(0, 30, 0, 32).vcf(56, 8).lfo(2, 10).set(Detu, 6).loud(58),
        M("Bell Tones", 4, 1).waves(10, 14, 30).env1(0, 18, 0, 18).env2(0, 24, 0, 24).vcf(60).set(Detu, 3).b().set(Detu, 6).waves(30, 6, 14).loud(60),
        M("Soft Percussion", 0).waves(3, 3, 14).env1(0, 10, 0, 8).env2(4, 18, 0, 14).vcf(50).set(Detu, 2).loud(60),
        M("Xylophone", 2).waves(24, 0, 28).env1(0, 6, 0, 6).env2(0, 14, 0, 12).vcf(62).set(Detu, 1).semis({ 36 }).loud(63),
        M("Marimba", 2, 1).waves(6, 4, 24).env1(0, 6, 0, 6).env2(0, 12, 0, 12).vcf(48).set(Detu, 1).b().set(Detu, 2).loud(60),
        M("Vibraphone", 2).waves(8, 5, 14).env1(0, 12, 0, 12).env2(0, 24, 0, 18).vcf(62).set(Detu, 1).lfo(30, 22).moves(0, 0, 0, 1).loud(63),
        M("Poly Table Run", 9).waves(4, 6, 48).env1(0, 24, 0, 18).env2(4, 20, 56, 16).vcf(60, 6).set(Detu, 3).loud(63),
        M("Wood And Wire", 13).waves(18, 14, 20).env1(0, 8, 0, 8).env2(0, 24, 0, 12).vcf(60, 0, 8).set(Detu, 2).loud(63),
        M("Reedy Percussion", 15).waves(34, 6, 20).env1(0, 10, 0, 8).env2(0, 16, 10, 8).vcf(46, 16, 18).set(Detu, 2).loud(63),
        M("Saxophone", 9).waves(24, 8, 14).env1(8, 14, 34, 8).env2(4, 18, 56, 8).vcf(48, 10, 10).set(Detu, 1).lfo(30, 10, Triangle, 28).bend(6, 24).set(VF, 1).set(TF, 1).loud(63),
        M("Brass 1", 26).waves(6, 4, 36).env1(8, 14, 36, 8).env2(4, 18, 58, 8).vcf(36, 8, 20).set(Detu, 2).set(VF, 1).loud(56),
        M("Trumpets", 26, 1).waves(20, 5, 26).env1(4, 12, 40, 8).env2(4, 18, 58, 8).vcf(42, 10, 14).set(Detu, 2).lfo(34, 8, Triangle, 28).b().set(Detu, 3).loud(54),
        M("Percussive And Long", 6).waves(18, 4, 34).env1(0, 12, 10, 18).env2(0, 18, 36, 24).vcf(46, 14, 14).set(Detu, 3).loud(58),
        M("Dark Brass", 7).waves(14, 6, 26).env1(8, 18, 30, 10).env2(8, 18, 58, 10).vcf(34, 6, 12).set(Detu, 2).loud(52),
        M("Trombones", 26).waves(10, 3, 22).env1(8, 16, 36, 8).env2(8, 18, 60, 8).vcf(30, 10, 18).set(Detu, 2).semis({ 12 }).loud(54),
        M("Brass Ensemble", 26, 1).waves(10, 6, 30).env1(8, 16, 36, 10).env2(4, 18, 58, 10).vcf(38, 6, 14).set(Detu, 3).b().set(A1, 8).set(Detu, 2).loud(54),
        M("Mixed Brass", 26, 1).waves(8, 5, 34).env1(8, 16, 34, 10).env2(4, 18, 58, 10).vcf(36, 8, 18).set(Detu, 3).b().waves(18, 6, 20).semis({ 24, 12 }).loud(52),
        M("High Flute", 3).waves(6, 3, 8).env1(4, 10, 16, 8).env2(8, 16, 56, 8).vcf(46).set(Detu, 1).lfo(30, 12, Triangle, 24).semis({ 36 }).loud(54),
        M("Flute", 3).waves(8, 3, 10).env1(4, 10, 16, 8).env2(8, 16, 56, 8).vcf(40).set(Detu, 1).lfo(30, 12, Triangle, 24).loud(54),
        M("Strings 1", 16, 1).waves(12, 6).env2(16, 22, 58, 18).vcf(42).lfo(2, 8).moves(0, 1).set(Detu, 3).b().waves(17, 5).set(Detu, 2).loud(50),
        M("Strings 2", 29, 1).waves(14, 7).env2(12, 22, 58, 16).vcf(42).lfo(16, 10).moves(0, 1).set(Detu, 3).b().lfo(10, 12).set(Detu, 4).loud(50),
        M("Strings 3", 29, 1).waves(22, 6).env2(20, 22, 58, 18).vcf(48).lfo(12, 12).moves(0, 1).set(Detu, 3).b().lfo(8, 14).semis({ 24, 36 }).loud(50),
        M("Strings 4", 29, 1).waves(8, 10).env2(16, 22, 58, 18).vcf(38).lfo(14, 12).moves(0, 1).set(Detu, 3).b().lfo(8, 12).semis({ 24, 12 }).loud(46),
        M("Abstract Strings", 29).waves(4, 12, 40).env1(32, 28, 20, 24).env2(20, 22, 56, 24).vcf(44, 14).set(Detu, 4).loud(56),
        M("Abstract Strings Wide", 29, 1).waves(6, 14, 34).env1(32, 28, 20, 24).env2(20, 22, 56, 24).vcf(46, 18).set(Detu, 3).b().set(A1, 24).set(Detu, 5).loud(58),
        M("Poly Sync Effect", 28, 1).waves(4, 5, 50).env1(16, 24, 10, 16).env2(4, 20, 54, 14).vcf(56, 8).set(Detu, 2).b().set(A1, 24).set(Detu, 3).loud(54),
        M("Harmonica", 15).waves(12, 6, 8).env1(8, 12, 30, 8).env2(8, 16, 58, 6).vcf(48, 12).set(Detu, 1).lfo(30, 12, Triangle, 20).set(TW, 1).loud(56),
        M("Oboe", 10).waves(26, 3, 6).env1(4, 12, 30, 8).env2(4, 16, 58, 6).vcf(58, 0).set(Detu, 0).lfo(30, 10, Triangle, 26).loud(63),
        M("Piano And Sax", 9, 4).waves(24, 8, 14).env1(8, 14, 34, 8).env2(4, 18, 56, 8).vcf(48, 10, 10).set(Detu, 1).lfo(30, 10, Triangle, 28).b().waves(44, 4, 8).env1(0, 14, 0, 10).env2(0, 24, 0, 8).vcf(54, 0, 10).lfo(30, 0).split(60).loud(63),
        M("Drawbars 1", 20).waves(0, 1).env2(0, 18, 63, 4).vcf(58).set(Detu, 6).lfo(46, 10).set(VL, 0).loud(48),
        M("Drawbars 2", 20).waves(1, 0).env2(0, 18, 63, 4).vcf(56).set(Detu, 5).lfo(46, 12).set(VL, 0).loud(52),
        M("Drawbars With Vibrato", 14).waves(20, 6).env2(0, 18, 63, 4).vcf(60).set(Detu, 6).lfo(52, 20).set(VL, 0).loud(46),
        M("Pipe Organ", 14).waves(56, 0).env2(4, 18, 63, 10).vcf(60).set(Detu, 6).set(VL, 0).loud(48),
        M("Organ With Click", 14).waves(28, 6, 26).env1(0, 6, 0, 4).env2(0, 18, 63, 4).vcf(62).set(Detu, 6).set(VL, 0).loud(44),
        M("High Stops", 24).waves(34, 10, 20).env1(0, 10, 0, 6).env2(0, 18, 50, 6).vcf(62).set(Detu, 6).set(VL, 0).loud(56),
        M("Organ Percussion", 24).waves(8, 6, 20).env1(0, 8, 0, 6).env2(0, 14, 0, 6).vcf(60).set(Detu, 5).set(VL, 0).loud(60),
        M("Drawbars 3", 14).waves(38, 4).env2(0, 18, 63, 4).vcf(58).set(Detu, 6).lfo(6, 12).set(VL, 0).loud(46),
        M("Wave Organ", 18).waves(10, 38).env2(0, 18, 63, 6).vcf(54).set(Detu, 6).lfo(40, 10).set(VL, 0).loud(44),
        M("Drawbars 1 Again", 20).waves(0, 4, 12).env1(0, 8, 0, 6).env2(0, 18, 63, 4).vcf(60).set(Detu, 6).lfo(52, 14).set(VL, 0).loud(46),
        M("Raw Choir", 27).waves(24, 6, 8).env1(12, 16, 30, 12).env2(12, 22, 58, 14).vcf(44, 10).set(KW, 1).lfo(26, 9, Triangle, 20).set(Detu, 3).loud(62),
        M("Mixed Choir", 27, 1).waves(32, 5, 6).env1(16, 18, 30, 14).env2(16, 22, 58, 16).vcf(46).set(KW, 1).lfo(26, 9, Triangle, 18).set(Detu, 3).b().waves(24, 6, 8).lfo(22, 9, Triangle, 18).semis({ 24, 24 }).loud(56),
        M("Abstract Choir", 21, 1).waves(8, 6, 30).env1(28, 26, 24, 22).env2(20, 22, 56, 22).vcf(54, 8).set(Detu, 3).b().waves(14, 8, 24).set(Detu, 4).loud(63),
        M("Abstract Choir 2", 27, 1).waves(4, 9, 46).env1(32, 28, 24, 24).env2(20, 24, 56, 24).vcf(44, 14).set(Detu, 3).b().set(A1, 48).set(Detu, 6).loud(52),
        M("Filter Modulation", 14).waves(48, 8).env2(4, 20, 58, 14).vcf(44, 30).lfo(16, 48).moves(0, 0, 1).set(Detu, 3).loud(63),
        M("Poly", 17).waves(4, 2, 20).env1(4, 16, 20, 12).env2(4, 18, 54, 12).vcf(42, 16, 18).set(Detu, 3).loud(62),
        M("Effects", 25).waves(30, 0).env2(4, 22, 58, 22).vcf(56, 16).lfo(2, 60).moves(0, 1).set(Detu, 6).bend(18, 48, false).loud(62),
        M("Space Poly", 16, 1).waves(20, 8, 28).env1(28, 26, 10, 24).env2(12, 24, 56, 26).vcf(46, 16).set(Detu, 3).b().waves(8, 6, 40).set(A1, 40).set(Detu, 5).loud(56),
        M("Effect Poly", 20, 1).waves(6, 9, 40).env1(20, 22, 0, 18).env2(4, 22, 48, 20).vcf(50, 18).set(Detu, 3).b().waves(34, 7, 0).lfo(10, 30, Up).moves(0, 1).set(Detu, 6).loud(58),
        M("Question Marks", 26).waves(24, 11).env2(4, 20, 50, 16).vcf(48, 24, 12).lfo(40, 46, Square).moves(0, 1).bend(10, 50, false).set(Detu, 5).loud(63),
        M("Piano Strings", 13, 1).waves(6, 4, 14).env1(0, 14, 0, 12).env2(0, 26, 0, 12).vcf(58, 0, 10).set(Detu, 1).b().waves(20, 6, 0).env2(20, 24, 56, 18).vcf(40).set(Detu, 3).loud(63),
        M("Piano With Wave", 13, 1).waves(6, 4, 14).env1(0, 14, 0, 12).env2(0, 26, 0, 12).vcf(58, 0, 10).set(Detu, 1).b().waves(4, 8, 44).env1(24, 26, 0, 22).env2(8, 26, 48, 22).vcf(50, 12).set(Detu, 3).loud(63),
        M("Sax Over Piano", 9, 4).waves(28, 6, 12).env1(8, 14, 30, 8).env2(8, 18, 56, 8).vcf(48, 12, 10).set(Detu, 2).lfo(26, 12, Triangle, 26).set(TF, 1).b().waves(40, 6, 10).env1(0, 16, 0, 12).env2(0, 26, 0, 10).vcf(54, 0, 10).lfo(26, 0).split(66).loud(63),
        M("Echo Effect", 25).waves(12, 3, 44).env1(0, 28, 0, 28).env2(0, 28, 0, 28).vcf(54, 10).set(Detu, 2).loud(56),
        M("Sample And Hold", 20).waves(29, 0).env2(4, 22, 58, 16).vcf(56, 16).lfo(10, 56, Down).moves(0, 1).set(Detu, 2).loud(62),
        M("Echo", 25).waves(4, 2, 54).env1(0, 24, 0, 24).env2(0, 24, 0, 24).vcf(58).set(Detu, 3).loud(58),
        M("Pitch Bend", 0).waves(20, 5, 10).env1(4, 14, 14, 10).env2(4, 18, 54, 10).vcf(50, 14, 14).bend(12, 10).set(BI, 3).set(Detu, 2).loud(62),
        M("Effect", 13).waves(8, 20, 28).env1(8, 18, 0, 16).env2(4, 22, 63, 18).vcf(63, 6).lfo(60, 30).moves(1, 0, 1).set(Detu, 4).loud(63),
        M("Locomotive", 13, 3).waves(30, 0).env2(4, 18, 63, 14).vcf(54, 6).lfo(20, 54, Down).moves(0, 1, 1, 1).set(Detu, 4).semis({ 0, 1, 6, 0, 13, 7, 12, 3 }).loud(63),
        M("Sequencer Percussion", 0).waves(6, 4, 24).env1(0, 10, 0, 6).env2(0, 18, 0, 6).vcf(46, 20, 26).set(Detu, 2).loud(63),
    };
}
}
