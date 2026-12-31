#pragma once
#include "Patch.h"
#include <functional>
// Sounds made for this plugin. None of them is taken from the instrument.
namespace ex20 {

inline void bars(LayerSettings& s, std::initializer_list<float> b, float upper = 0) { int i = 0; for (auto& x : s.bar) x = 0; for (float v : b) if (i < 16) s.bar[i++] = v; s.upper = upper; }
inline void shape(LayerSettings& s, float a, float d, float su, float r, float key = 0) { s.attack = a; s.decay = d; s.sustain = su; s.release = r; s.keyFollow = key; }
inline LayerSettings& use(Patch& p, int i, int route, float level) { auto& s = p.layer[i]; s.on = true; s.route = route; s.level = level; return s; }
inline void sawBars(LayerSettings& s, float tilt = 1) { for (int h = 1; h <= 16; ++h) s.bar[h - 1] = std::sqrt(std::pow(1.f / h, tilt)); s.upper = 1; }

inline const std::vector<Patch>& presets() {
    static const std::vector<Patch> list = [] {
        std::vector<Patch> v; auto add = [&](const char* n, std::function<void(Patch&)> f) { Patch p; p.name = n; f(p); v.push_back(p); };
        enum { L, R, LR, F, W, RF, LW, WF };
        add("Ensemble Strings", [](Patch& p) {
            auto& a = use(p, 0, W, .8f); sawBars(a, .95f); shape(a, .28f, 1, 1, .5f); a.vibrato = 5; a.vibDelay = .5f;
            auto& b = use(p, 1, W, .7f); sawBars(b, 1.1f); shape(b, .4f, 1, 1, .6f); b.detune = 7; p.ensemble.mode = 3; });
        add("Glass Tines", [](Patch& p) {
            auto& a = use(p, 0, LW, .85f); bars(a, { 1, .32f, .12f, .1f, 0, .05f }); shape(a, 0, 5, 0, .25f, .6f);
            auto& b = use(p, 1, W, .55f); bars(b, { 0, 0, 0, 0, 0, 0, .5f, 0, 0, 0, 0, 0, 0, .7f, .3f }); shape(b, 0, .7f, 0, .15f, .4f); b.touch = 4;
            auto& c = use(p, 2, R, .5f); bars(c, { 1, .5f, .2f }); shape(c, 0, 3.5f, 0, .25f, .6f); c.detune = 4; p.ensemble.mode = 4; p.ensemble.flat = true; });
        add("Rotor Organ", [](Patch& p) {
            auto& a = use(p, 0, W, .9f); bars(a, { .95f, 1, .9f, .75f, 0, .55f, 0, .6f }); shape(a, 0, 1, 1, .02f); a.touch = 2; a.transpose = -12;
            auto& b = use(p, 1, W, .4f); bars(b, { 0, 0, 1 }); shape(b, 0, .35f, 0, .05f); b.touch = 2; p.ensemble.mode = 0; });
        add("Rotor Organ Fast", [](Patch& p) {
            auto& a = use(p, 0, W, .9f); bars(a, { .9f, .95f, .85f, .9f, 0, .75f, 0, .8f, 0, .5f, 0, .5f }); shape(a, 0, 1, 1, .02f); a.touch = 2; a.transpose = -12; p.ensemble.mode = 1; });
        add("Choir Aah", [](Patch& p) {
            auto& a = use(p, 0, W, .95f); a.wave = 1; bars(a, { .55f, .9f, .75f, .25f, .15f, .45f, .4f, .15f }); shape(a, .22f, 1, 1, .4f); a.vibrato = 14; a.vibRate = 5.2f;
            auto& b = use(p, 1, W, .95f); b.wave = 1; bars(b, { .6f, .8f, .8f, .2f, .1f, .35f, .45f }); shape(b, .35f, 1, 1, .5f); b.detune = -8; b.vibrato = 10; b.vibRate = 4.7f; p.ensemble.mode = 4; });
        add("Vowel Ooh", [](Patch& p) {
            auto& a = use(p, 0, W, 1); a.wave = 1; a.bright = false; bars(a, { 1, .8f, .1f, 0, 0, .12f }); shape(a, .2f, 1, 1, .45f); a.vibrato = 12;
            auto& b = use(p, 1, W, .8f); b.wave = 1; bars(b, { .9f, .55f, 0, 0, .1f }); shape(b, .3f, 1, 1, .5f); b.detune = 9; p.ensemble.mode = 3; });
        add("Brass Swell", [](Patch& p) {
            auto& a = use(p, 0, F, .85f); sawBars(a, .9f); shape(a, .03f, 1.2f, .8f, .2f); a.scoop = .35f;
            auto& b = use(p, 1, F, .75f); sawBars(b, 1); shape(b, .05f, 1, .85f, .2f); b.detune = 9;
            auto& f = p.filter; f.cutoff = 20; f.q = 40; f.type = 1; f.t1 = 50; f.from1 = 20; f.depth1 = 72; f.t2 = 190; f.from2 = 92; f.depth2 = -24; f.velocity = 1; f.tracking = true; f.ensemble = true; f.left = f.right = true; p.ensemble.mode = 4; });
        add("Analog Bass", [](Patch& p) {
            auto& a = use(p, 0, F, 1); sawBars(a, .8f); shape(a, 0, 1.6f, .55f, .08f); a.transpose = 0;
            auto& b = use(p, 1, F, .7f); bars(b, { 1, 0, .6f, 0, .45f, 0, .35f, 0, .3f, 0, .28f, 0, .25f, 0, .22f }); shape(b, 0, 1.2f, .5f, .08f); b.detune = 5;
            auto& f = p.filter; f.cutoff = -30; f.q = 120; f.type = 0; f.t1 = 170; f.from1 = 96; f.depth1 = -74; f.velocity = 2; f.tracking = true; p.ensemble.mode = 4; });
        add("Resonant Sweep", [](Patch& p) {
            auto& a = use(p, 0, F, .8f); sawBars(a, .85f); shape(a, .05f, 1, 1, .9f); auto& b = use(p, 1, F, .8f); sawBars(b, .85f); shape(b, .1f, 1, 1, .9f); b.detune = -11;
            auto& f = p.filter; f.cutoff = 0; f.q = 138; f.type = 1; f.t1 = 235; f.from1 = 8; f.depth1 = 104; f.t2 = 250; f.from2 = 112; f.depth2 = -70; f.ensemble = true; f.left = f.right = false; p.ensemble.mode = 3; });
        add("Clav Bite", [](Patch& p) {
            auto& a = use(p, 0, F, .95f); bars(a, { .8f, .95f, .9f, .3f, .75f, .8f, .6f, .1f, .6f, .6f, .4f, .1f, .4f, .4f, .3f, .1f }, .5f); shape(a, 0, 1.6f, 0, .05f, .7f);
            auto& f = p.filter; f.cutoff = 30; f.q = 90; f.type = 0; f.t1 = 120; f.from1 = 100; f.depth1 = -50; f.velocity = 2; f.tracking = true; f.fourPole = false; });
        add("Bell Garden", [](Patch& p) {
            auto& a = use(p, 0, LW, .8f); bars(a, { .7f, 0, 0, .6f, 0, 0, 0, 0, 0, .55f, 0, 0, 0, 0, .3f }); shape(a, 0, 6, 0, 1.6f, .5f);
            auto& b = use(p, 1, R, .7f); bars(b, { .5f, 0, .3f, 0, 0, 0, .55f, 0, 0, 0, .4f }); shape(b, 0, 4.5f, 0, 1.4f, .5f); b.detune = 12; b.transpose = 12; p.ensemble.mode = 2; });
        add("Digital Piano", [](Patch& p) {
            auto& a = use(p, 0, LR, .95f); bars(a, { 1, .75f, .55f, .5f, .42f, .4f, .2f, .25f, .22f, .18f, .15f, .12f, .1f, .08f }, .3f); shape(a, 0, 5.5f, 0, .18f, .8f);
            auto& b = use(p, 1, W, .5f); bars(b, { .9f, .6f, .6f, .3f, .3f, .2f, .3f, .15f }); shape(b, 0, 4, 0, .18f, .8f); b.detune = 4;
            auto& c = use(p, 2, LR, .75f); bars(c, { 0, 0, .3f, .3f, .4f, .4f, .5f, .5f, .5f, .5f, .5f, .5f, .45f, .4f, .4f, .4f }, .8f); shape(c, 0, .9f, 0, .1f, .6f); c.touch = 4; p.ensemble.mode = 4; });
        add("Flute Breath", [](Patch& p) {
            auto& a = use(p, 0, RF, .9f); a.bright = false; bars(a, { 1, .35f, .22f, .08f }); shape(a, .06f, .4f, .85f, .14f); a.vibrato = 16; a.vibDelay = .35f; a.tremolo = .15f; a.scoop = -.3f;
            auto& f = p.filter; f.noise = true; f.noiseType = 2; f.fullQ = true; f.q = 90; f.cutoff = 90; f.from1 = 40; f.depth1 = 0; f.tracking = true; f.right = false; f.left = true; f.fourPole = true; });
        add("Pan Pipes", [](Patch& p) {
            auto& a = use(p, 0, WF, .8f); a.bright = false; bars(a, { 1, .1f, .35f, .05f, .12f }); shape(a, .03f, .5f, .75f, .2f); a.scoop = -.6f; a.vibrato = 9;
            auto& f = p.filter; f.noise = true; f.noiseType = 1; f.fullQ = true; f.q = 130; f.cutoff = 60; f.from1 = 60; f.depth1 = -10; f.t1 = 150; f.tracking = true; f.ensemble = true; p.ensemble.mode = 4; });
        add("Flanged Pad", [](Patch& p) {
            auto& a = use(p, 0, W, .8f); sawBars(a, .8f); shape(a, .7f, 1, 1, 1.2f); auto& b = use(p, 1, W, .7f); bars(b, { 1, 0, .6f, 0, .45f, 0, .38f, 0, .33f, 0, .3f, 0, .28f, 0, .26f }, .4f); shape(b, .9f, 1, 1, 1.3f); b.transpose = 12; b.detune = 6;
            p.ensemble.mode = 2; p.ensemble.deep = true; p.ensemble.flat = true; });
        add("Fuzz Lead", [](Patch& p) {
            auto& a = use(p, 0, F, .9f); bars(a, { 1, .7f, .55f, .45f, .4f, .3f, .3f, .2f }); shape(a, 0, 4, .7f, .15f); a.vibrato = 18; a.vibDelay = .45f; a.scoop = -.5f;
            auto& f = p.filter; f.distortion = true; f.cutoff = 60; f.q = 100; f.type = 0; f.from1 = 100; f.depth1 = -40; f.t1 = 180; f.ensemble = true; f.left = f.right = true; f.tracking = true; p.ensemble.mode = 4; });
        add("Accordion Street", [](Patch& p) {
            auto& a = use(p, 0, LR, .75f); bars(a, { .8f, .9f, .75f, .7f, .65f, .5f, .5f, .4f, .38f, .3f, .3f, .25f, .2f, .2f, .15f, .15f }, .4f); shape(a, .04f, 1, 1, .06f); a.touch = 1;
            auto& b = use(p, 1, LR, .7f); b = a; b.level = .7f; b.detune = 16; });
        add("Marimba Wood", [](Patch& p) {
            auto& a = use(p, 0, LR, 1); a.bright = false; bars(a, { 1, 0, 0, .55f, 0, 0, 0, 0, 0, .3f }); shape(a, 0, .9f, 0, .2f, .8f);
            auto& b = use(p, 1, R, .5f); bars(b, { 0, 0, 0, .4f, 0, 0, 0, 0, 0, .7f, 0, 0, .3f }); shape(b, 0, .12f, 0, .05f); b.touch = 4; });
        add("Harp Strings", [](Patch& p) {
            auto& a = use(p, 0, LR, .95f); bars(a, { 1, .8f, .5f, .35f, .3f, .15f, .15f, .1f, .08f }); shape(a, 0, 3.2f, 0, .7f, .9f); auto& b = use(p, 1, W, .45f); sawBars(b, 1.4f); shape(b, 0, 1.8f, 0, .5f, .8f); b.detune = 4; });
        add("Soft Reed, Hard Brass", [](Patch& p) {
            auto& a = use(p, 0, LW, 1); bars(a, { 1, .15f, .7f, .1f, .45f, .08f, .25f }); shape(a, .04f, 1, 1, .15f); a.touch = 3; a.vibrato = 8;
            auto& b = use(p, 1, F, .9f); sawBars(b, .75f); shape(b, .01f, .8f, .75f, .15f); b.touch = 4; b.scoop = .4f; auto& c = use(p, 2, F, .8f); sawBars(c, .8f); shape(c, .015f, .8f, .75f, .15f); c.touch = 4; c.detune = 10;
            auto& f = p.filter; f.cutoff = 60; f.q = 50; f.type = 1; f.t1 = 80; f.from1 = 40; f.depth1 = 80; f.t2 = 170; f.from2 = 120; f.depth2 = -30; f.tracking = true; p.ensemble.mode = 4; });
        add("Self Oscillation", [](Patch& p) {
            auto& a = use(p, 0, F, .4f); bars(a, { 1, .4f }); shape(a, 0, 1, 1, .5f);
            auto& f = p.filter; f.q = 185; f.cutoff = 40; f.type = 3; f.t1 = 200; f.t2 = 225; f.from1 = 50; f.depth1 = 40; f.from2 = 90; f.depth2 = -40; f.tracking = true; f.ensemble = true; p.ensemble.mode = 2; });
        add("Init Sine", [](Patch& p) { auto& a = use(p, 0, LR, .9f); bars(a, { 1 }); shape(a, .005f, 1, 1, .1f); });
        static const float loud[] = { 1.36f, 0.9f, 0.7f, 0.82f, 1.35f, 1.37f, 1.15f, 2.43f, 1.41f, 4, 1.35f, 1.05f, 0.89f, 1.15f, 0.87f, 1.12f, 3.01f, 1.3f, 1.38f, 2.7f, 0.43f, 1.17f }; // measured, so that all sound about equally loud
        for (size_t i = 0; i < v.size(); ++i) v[i].volume = loud[i];
        return v;
    }();
    return list;
}
}
