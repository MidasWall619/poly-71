// Our own sounds, none taken from the machine. Names that could be read in the 1980 catalog or on the screen in Brian Kehew's videos are used for
// sounds of our own that suit them: with the catalog's number where it has one; the videos show the same numbers for other names on other disks.
#pragma once
#include "Sound.h"
namespace ads {
namespace make {
// Straight lines standing in for a curve, as the machine's sixteen points have to.
inline Env& curve(Env& e, float from, float to, float time, int n) { for (int i = 1; i <= n; ++i) { const float a = std::pow(.02f, (float) i / n), b = std::pow((float) i / n, 1.7f), c = std::pow((float) (i - 1) / n, 1.7f); e.to(time * (b - c), i == n ? to : to + (from - to) * a); } return e; }
inline Env hit(float decay, float release = .15f, float attack = .002f, float rest = 0) { Env e; e.to(attack, 1).peak(); curve(e, 1, rest, decay, 6).hold(); return e.to(release * .3f, rest * .35f).to(release * .7f, 0); }
// Struck, but choked when the key comes up at once or not: a long own decay for a tap, "held" for a key that stays down.
inline Env tapHold(float tap, float held, float attack = .002f) { Env e; e.to(attack, 1).peak().to(.18f, .8f); e.to(held * .4f, .3f).to(held * .6f, 0).hold(); return e.to(tap * .2f, .45f).to(tap * .3f, .16f).to(tap * .5f, 0); }
inline Env adsr(float a, float d, float s, float r) { Env e; e.to(a, 1).peak(); curve(e, 1, s, d, 3).hold(); return e.to(r * .3f, s * .35f).to(r * .7f, 0); }
inline Env swell(float a, float r, float dip = .85f) { Env e; e.to(a * .4f, .35f).to(a * .6f, 1).peak().to(.3f, dip).hold(); return e.to(r * .35f, dip * .35f).to(r * .65f, 0); }
inline Env flat() { Env e; e.start = 1; return e.to(.01f, 1).hold(); }
inline Env bend(float from, float t) { Env e; e.start = from; return e.to(t, 1).hold(); }
inline Env chiff(float amount, float t) { Env e; e.start = 1 - amount; return e.to(t * .4f, 1 + amount * .6f).to(t * .3f, 1 - amount * .3f).to(t * .3f, 1).hold(); }
struct O : Osc {
    O(int w, float r, float l, Env a) { wave = w; ratio = r; level = l; amp = a; pitch = flat(); }
    O& into(int k, int h = PM) { to = k; how = h; return *this; } O& cents(float c) { fine = c; return *this; } O& key(float db) { keyScale = db; return *this; } O& move(Env e) { pitch = e; return *this; } O& late(float d) { amp.delay = d; return *this; } O& hz() { fixed = true; return *this; }
};
inline Sound s(const char* name, std::initializer_list<O> o) { Sound x; x.name = name; x.count = 0; for (auto& i : o) x.osc[(size_t) x.count++] = i; x.tidy(); return x; }
}
inline const std::vector<Sound>& sounds() {
    using namespace make; static const std::vector<Sound> all = [] {
        std::vector<Sound> v;
        auto add = [&](const char* n, std::initializer_list<O> o) { v.push_back(s(n, o)); };
        // 00 to 07: strings and pads
        add("ZSTRG", { O(Saw, 1, .2f, swell(.12f, .35f)).cents(-9).key(-3), O(Saw, 1, .2f, swell(.16f, .4f)).cents(-3).key(-3), O(Saw, 1, .2f, swell(.14f, .4f)).cents(4).key(-3), O(Saw, 1, .2f, swell(.18f, .45f)).cents(10).key(-3), O(Saw, 2, .1f, swell(.1f, .3f)).cents(-5).key(-5), O(Saw, 2, .1f, swell(.13f, .3f)).cents(6).key(-5), O(Triangle, 1, .14f, swell(.2f, .5f)), O(Sine, 1, .07f, swell(.4f, .4f)).into(1).cents(3) });
        add("STRING2", { O(Sine, 1, .5f, swell(.25f, .7f)), O(Sine, 1, .5f, swell(.25f, .7f)).cents(7), O(Sine, 1, .17f, swell(.35f, .5f)).into(1).cents(-4).key(-3), O(Sine, 2, .10f, swell(.3f, .5f)).into(2).key(-3), O(Sine, 3, .05f, swell(.5f, .5f)).into(1) });
        add("SLOPAD", { O(Sine, 1, .5f, swell(1.4f, 2.2f)), O(Sine, 1.0f, .4f, swell(2.f, 2.5f)).cents(9), O(Sine, .5f, .16f, swell(2.6f, 2.f)).into(1), O(Sine, 3, .12f, swell(3.5f, 2.f)).into(2), O(Sine, 2, .15f, swell(3, 3)).cents(-6) });
        add("CHOIR1", { O(Sine, 1, .45f, swell(.18f, .4f)).move(chiff(.006f, .2f)), O(Sine, 2, .22f, swell(.22f, .4f)).cents(4), O(Sine, 3, .09f, swell(.3f, .35f)).cents(-5), O(Sine, 1, .08f, swell(.4f, .4f)).into(1).cents(6), O(Noise, 6, .018f, swell(.1f, .3f)).hz() });
        add("GLASPAD", { O(Sine, 1, .4f, swell(.8f, 1.5f)), O(Sine, 4, .14f, swell(1.2f, 1.8f)).cents(5), O(Sine, 6, .07f, swell(1.8f, 1.8f)).cents(-7), O(Sine, 1, .4f, swell(.9f, 1.5f)).cents(-6), O(Sine, 7, .05f, swell(1.5f, 1)).into(1) });
        add("WARMTH", { O(Triangle, 1, .4f, swell(.3f, .6f)), O(Triangle, 1, .35f, swell(.35f, .7f)).cents(8), O(Sine, .5f, .3f, swell(.4f, .6f)), O(Sine, 1, .09f, swell(.6f, .6f)).into(2) });
        add("VIOLIN", { O(Saw, 1, .4f, adsr(.07f, .3f, .85f, .16f)).key(-2).move(chiff(.012f, .12f)), O(Sine, 1, .12f, adsr(.1f, .3f, .7f, .15f)).into(1), O(Triangle, 3, .08f, adsr(.09f, .2f, .7f, .1f)), O(Noise, 16, .02f, hit(.12f)).hz() });
        add("CELLO", { O(Saw, 1, .42f, adsr(.09f, .5f, .8f, .2f)).key(-4).move(chiff(.01f, .16f)), O(Sine, 1, .2f, adsr(.14f, .5f, .55f, .2f)).into(1).key(-3), O(Sine, 2, .2f, adsr(.1f, .3f, .8f, .2f)) });
        // 08 to 15: keys
        add("ELPNO1", { O(Sine, 1, .75f, hit(4.5f, .18f)), O(Sine, 1, .16f, hit(2.2f, .15f)).into(1).key(-3), O(Sine, 14, .07f, hit(.35f, .1f)).into(1).key(-6), O(Sine, 1, .3f, hit(5, .2f)).cents(4) });
        add("ELPNO2", { O(Sine, 1, .6f, hit(3.6f, .2f)), O(Sine, 3, .11f, hit(.9f, .1f)).into(1).key(-5), O(Sine, 1, .4f, hit(4, .2f)).cents(-6), O(Sine, 7, .08f, hit(.22f)).into(3).key(-8) });
        add("CLAV", { O(Square, 1, .42f, hit(1.4f, .05f)).key(-2), O(Sine, 3, .2f, hit(.5f, .05f)).into(1).key(-6), O(Pulse, 1, .22f, hit(.9f, .05f)).cents(3).key(-3) });
        add("HARPSI", { O(Pulse, 1, .3f, hit(2.4f, .08f)).key(-3), O(Saw, 2, .22f, hit(1.8f, .08f)).key(-5), O(Pulse, 4, .1f, hit(1.1f, .06f)).key(-8), O(Noise, 24, .05f, hit(.03f)).hz() });
        add("PIANO", { O(Sine, 1, .75f, hit(5, .16f)), O(Triangle, 1, .21f, hit(1.6f, .12f)).into(1).key(-5), O(Sine, 2, .28f, hit(2.6f, .14f)).cents(2).key(-4) });
        add("TOYPNO", { O(Sine, 1, .6f, hit(1.3f, .3f)), O(Sine, 5.4f, .15f, hit(.4f, .2f)), O(Sine, 3.5f, .18f, hit(.3f, .1f)).into(1).key(-5) });
        add("AFMRBA", { O(Sine, 1, .85f, hit(.9f, .25f)), O(Sine, 3.93f, .28f, hit(.14f, .1f)), O(Sine, 9.6f, .12f, hit(.04f)) });
        add("LUTE", { O(Triangle, 1, .55f, hit(1.7f, .12f)), O(Sine, 2, .2f, hit(.35f, .1f)).into(1).key(-4), O(Saw, 1, .16f, hit(.5f, .1f)).cents(3).key(-4) });
        // 16 to 23
        add("CHUB1", { O(Sine, 1, .85f, hit(1.1f, .1f)).move(bend(1.04f, .05f)), O(Sine, .5f, .24f, hit(.45f, .08f)).into(1) });
        add("COBORC", { O(Saw, 1, .36f, swell(.09f, .35f)).cents(-6).key(-3), O(Pulse, 1, .2f, swell(.14f, .35f)).cents(5).key(-3), O(Triangle, 2, .2f, swell(.07f, .25f)).cents(-3), O(Sine, .5f, .3f, swell(.16f, .4f)) });
        add("BASS2", { O(Saw, 1, .5f, hit(1.4f, .06f, .002f, .3f)).key(-4), O(Sine, .5f, .5f, adsr(.004f, .4f, .8f, .08f)), O(Sine, 1, .22f, hit(.4f, .05f)).into(1) });
        add("PEDAL", { O(Sine, .5f, .7f, adsr(.02f, .3f, .9f, .1f)), O(Sine, 1, .3f, adsr(.015f, .3f, .8f, .1f)), O(Triangle, 2, .1f, adsr(.01f, .2f, .6f, .06f)) });
        add("RUBBER", { O(Sine, 1, .8f, adsr(.005f, .7f, .5f, .1f)), O(Sine, 1, .4f, [] { Env e; e.to(.002f, .1f).to(.12f, 1).peak().to(.25f, .15f).hold(); return e.to(.1f, 0); }()).into(1).key(-3) });
        add("GROWL", { O(Sine, 1, .7f, adsr(.008f, .5f, .8f, .1f)), O(Saw, 1, .22f, adsr(.05f, .6f, .6f, .1f)).into(1).key(-4), O(Sine, .5f, .2f, adsr(.1f, .5f, .8f, .1f)).into(2) });
        add("SUBOSC", { O(Sine, .5f, .9f, adsr(.004f, .3f, .9f, .12f)), O(Square, .5f, .07f, adsr(.004f, .3f, .7f, .1f)).key(-6) });
        add("BASS1", { O(Sine, 1, .8f, hit(1.8f, .07f, .002f, .25f)), O(Sine, 1, .3f, hit(.5f, .06f, .002f, .1f)).into(1).key(-3), O(Sine, 3, .1f, hit(.12f)).into(1).key(-4) });
        // 24 to 31: bells and mallets
        add("VIBE1", { O(Sine, 1, .7f, hit(4, .5f)), O(Sine, 4, .2f, hit(1.1f, .4f)), O(Sine, 10, .06f, hit(.12f)) });
        add("BELL1", { O(Sine, 1, .6f, tapHold(5, .7f)), O(Sine, 3.5f, .30f, tapHold(4, 1.2f)).into(1), O(Sine, 2.756f, .24f, tapHold(3, .5f)), O(Sine, 5.404f, .12f, tapHold(1.6f, .3f)), [] { O o(Sine, 1.414f, .55f, Env()); o.amp.to(.12f, 0).to(.2f, .7f).peak().to(.5f, .5f).hold().to(.02f, 0); return o.into(1); }() });
        add("BELL2", { O(Sine, 1, .5f, hit(6, 2.5f)), O(Sine, 1.4f, .22f, hit(3.5f, 1.5f)).into(1), O(Sine, 2.74f, .3f, hit(4, 2)), O(Sine, .5f, .24f, hit(7, 3)), O(Sine, 5.43f, .16f, hit(1.4f, .8f)), O(Sine, 8.2f, .08f, hit(.5f)) });
        add("TPBAK", { O(Sine, 1, .42f, swell(.12f, 1.3f, .9f)), O(Sine, 2.2f, .3f, swell(.10f, 1.2f, .85f)), O(Sine, 4.38f, .28f, swell(.07f, 1.f, .8f)).key(-3), O(Sine, 7.4f, .10f, swell(.05f, .8f, .7f)).key(-6) });       // four oscillators in the ratios of a rubbed glass, as in the "Wine Glasses" video
        add("CELESTA", { O(Sine, 1, .55f, hit(2, .5f)), O(Sine, 4, .25f, hit(.8f, .4f)), O(Sine, 2, .1f, hit(1.4f, .4f)).into(1), O(Sine, 9.2f, .08f, hit(.08f)) });
        add("GAMELAN", { O(Sine, 1, .55f, hit(4, 1.8f)), O(Sine, 1, .5f, hit(4, 1.8f)).cents(22), O(Sine, 2.71f, .25f, hit(1.8f, 1)).into(1), O(Sine, 5.15f, .14f, hit(.9f, .5f)).into(2) });
        add("CHIMES", { O(Sine, 2, .35f, hit(5, 3)), O(Sine, 3.01f, .3f, hit(4.5f, 3)), O(Sine, 4.17f, .28f, hit(4, 3)), O(Sine, 5.43f, .2f, hit(3, 2)), O(Sine, 6.79f, .14f, hit(2, 1.5f)), O(Sine, 8.21f, .1f, hit(1.4f, 1)) });
        add("KALIMBA", { O(Sine, 1, .8f, hit(1.4f, .6f)), O(Sine, 6.3f, .2f, hit(.12f)), O(Sine, 1, .1f, hit(.3f)).into(1), O(Noise, 20, .05f, hit(.02f)).hz() });
        // 32 to 39: effects
        add("DAOW1", { O(Sine, 1, .8f, adsr(.01f, 1.6f, .35f, .4f)).move([] { Env e; e.start = 2; return e.to(.5f, 1).to(.5f, .94f).to(.6f, 1).hold(); }()), O(Sine, 1, .6f, adsr(.3f, 1.4f, .12f, .4f)).into(1), O(Sine, .5f, .3f, adsr(.6f, 1.2f, .2f, .4f)).into(2) });
        add("WARPSPD", { O(Saw, .5f, .3f, swell(1.6f, 1.2f)).move([] { Env e; e.start = .125f; return e.to(2.2f, 4).to(.3f, .5f).hold().to(1, .1f); }()), O(Sine, .503f, .5f, swell(1.6f, 1.2f)).move([] { Env e; e.start = .125f; return e.to(2.4f, 4).to(.3f, .5f).hold().to(1.2f, .1f); }()), O(Sine, .25f, .4f, swell(2, 1)).into(2) });
        add("TRANSPT", { O(Sine, 4, .25f, swell(.6f, 1.5f)).move(bend(.5f, 2.5f)), O(Sine, 5.01f, .22f, swell(.9f, 1.7f)).move(bend(.45f, 2.9f)), O(Sine, 6.03f, .2f, swell(1.2f, 1.9f)).move(bend(.4f, 3.3f)), O(Noise, 3, .3f, swell(1, 1)).into(1), O(Noise, 5, .3f, swell(1.2f, 1)).into(2) });
        add("PHASER", { O(Square, 4, .4f, hit(.55f, .2f)).move([] { Env e; e.start = 4; return e.to(.12f, 1).to(.3f, .25f).hold(); }()), O(Sine, .3f, .5f, hit(.6f, .2f)).into(1) });
        add("REDALRT", { O(Square, 1, .3f, [] { Env e; e.to(.02f, 1).peak().hold(); return e.to(.1f, 0); }()).move([] { Env e; e.start = 1; return e.to(.38f, 1.8f).to(.02f, 1).to(.38f, 1.8f).to(.02f, 1).to(.38f, 1.8f).to(.02f, 1).to(.38f, 1.8f).to(.02f, 1).to(.38f, 1.8f).to(.02f, 1).to(.38f, 1.8f).to(.02f, 1).hold(); }()), O(Sine, 1, .15f, flat()).into(1) });
        add("ENGINE", { O(Sine, .25f, .6f, swell(.8f, 1.2f)), O(Noise, .5f, .4f, swell(1, 1)).into(1), O(Saw, .252f, .2f, swell(1, 1)), O(Triangle, .06f, .35f, swell(1, 1)).into(3) });
        add("ERCHO", { O(Sine, 4, .6f, hit(3.5f, 2.5f)), O(Sine, 4.02f, .3f, hit(3, 2.5f)).late(.35f), O(Sine, 4.04f, .15f, hit(3, 2.5f)).late(.7f), O(Sine, 1, .05f, hit(.4f)).into(1) });
        add("WIND", { O(Noise, 1, .4f, swell(1.4f, 1.6f, .6f)).move([] { Env e; e.start = .5f; return e.to(1.5f, 1.6f).to(1.2f, .8f).to(1.8f, 1.3f).to(1.5f, 1).hold(); }()), O(Noise, 2.1f, .2f, swell(2, 2, .5f)) });
        // 40 to 47: leads and pitched curiosities
        add("LEAD1", { O(Square, 1, .35f, adsr(.006f, .2f, .85f, .08f)).key(-2), O(Saw, 1, .3f, adsr(.006f, .2f, .85f, .08f)).cents(8).key(-2) });
        add("LEAD2", { O(Sine, 1, .75f, adsr(.01f, .3f, .85f, .12f)), O(Sine, 2, .24f, adsr(.05f, .6f, .6f, .1f)).into(1).key(-3), O(Sine, 3, .14f, adsr(.2f, .6f, .7f, .1f)).into(2).key(-3) });
        add("SYNCISH", { O(Saw, 1, .5f, adsr(.005f, .3f, .85f, .1f)).key(-3), O(Saw, 1, .5f, [] { Env e; e.to(.02f, 1).to(1.2f, .1f).hold(); return e.to(.1f, 0); }()).into(1).key(-3) });
        add("WHISTLE", { O(Sine, 2, .7f, adsr(.05f, .2f, .9f, .1f)).move(bend(.96f, .07f)), O(Noise, 2, .05f, adsr(.03f, .3f, .4f, .08f)) });
        add("NESTFM", { O(Sine, 1, .75f, adsr(.01f, 1, .7f, .3f)), O(Sine, 2, .2f, adsr(.4f, 1, .6f, .3f)).into(1, FM).key(-3), O(Sine, 1, .2f, adsr(.8f, 1.5f, .5f, .3f)).into(2, FM).key(-3), O(Sine, 3, .1f, adsr(1.4f, 1.5f, .5f, .3f)).into(3, FM) });
        add("ACCORD", { O(Pulse, 1, .28f, adsr(.05f, .2f, .9f, .09f)).key(-3), O(Pulse, 2, .16f, adsr(.05f, .2f, .9f, .09f)).cents(6).key(-4), O(Square, 1, .14f, adsr(.05f, .2f, .9f, .09f)).cents(-7).key(-3) });
        add("FEEDBK", { O(Sine, 1, .6f, adsr(.01f, .5f, .85f, .15f)), O(Sine, 1, .16f, adsr(.2f, .7f, .8f, .15f)).into(1).key(-3), O(Sine, 2, .15f, adsr(.5f, 1, .7f, .15f)).into(2).key(-3) });
        add("OCTAVES", { O(Sine, .5f, .4f, adsr(.004f, .5f, .7f, .2f)), O(Sine, 1, .4f, adsr(.004f, .4f, .7f, .2f)), O(Sine, 2, .3f, adsr(.004f, .3f, .6f, .2f)), O(Sine, 4, .16f, adsr(.004f, .25f, .4f, .2f)) });
        // 48 to 63: the page of the 1980 catalog that shows sixteen names
        add("QED2FM", { O(Sine, 1, .7f, adsr(.004f, .8f, .5f, .25f)), O(Sine, 2, .3f, adsr(.004f, .5f, .25f, .2f)).into(1, FM).key(-4), O(Sine, 1, .4f, adsr(.004f, .9f, .5f, .25f)).cents(-7), O(Sine, 3, .2f, adsr(.004f, .35f, .2f, .2f)).into(3, FM).key(-4) });
        add("SAXYFM", { O(Sine, 1, .75f, [] { Env e; e.to(.02f, .6f).to(.03f, .35f).to(.08f, 1).peak().to(.2f, .85f).hold(); return e.to(.03f, .15f).to(.03f, .25f).to(.05f, 0); }()).move(chiff(.03f, .09f)), O(Sine, 1, .26f, [] { Env e; e.to(.012f, 1).peak().to(.05f, .5f).to(.12f, .9f).hold(); return e.to(.08f, 1).to(.05f, 0); }()).into(1, FM).key(-3), O(Sine, 2, .09f, adsr(.06f, .3f, .8f, .06f)).into(1, FM).key(-3), O(Noise, 5, .05f, hit(.07f, .03f)) });
        add("SOLBOW", { O(Saw, 1, .4f, adsr(.11f, .4f, .85f, .2f)).key(-3).move(chiff(.015f, .15f)), O(Sine, 1, .22f, adsr(.2f, .4f, .7f, .15f)).into(1).key(-3), O(Triangle, 2, .12f, adsr(.12f, .3f, .8f, .15f)) });
        add("PIPE1", { O(Sine, 1, .45f, adsr(.05f, .1f, .95f, .12f)).move(chiff(.004f, .08f)), O(Sine, 2, .3f, adsr(.035f, .1f, .95f, .1f)), O(Sine, 3, .1f, adsr(.03f, .1f, .9f, .09f)), O(Sine, 4, .15f, adsr(.025f, .1f, .9f, .08f)), O(Sine, 5.98f, .10f, hit(.09f, .04f)) });
        add("PIPE2", { O(Sine, .5f, .4f, adsr(.09f, .1f, 1, .2f)), O(Triangle, 1, .34f, adsr(.05f, .1f, 1, .16f)), O(Triangle, 2, .2f, adsr(.03f, .1f, 1, .12f)).cents(2), O(Sine, 8, .07f, adsr(.02f, .1f, .8f, .08f)).key(-4) });
        add("ELSTG", { O(Saw, 1, .32f, swell(.06f, .3f)).cents(-9).key(-3), O(Saw, 1, .32f, swell(.07f, .3f)).cents(9).key(-3), O(Saw, 2, .16f, swell(.08f, .3f)).cents(4).key(-5) });
        add("2SAXFM", { O(Sine, 1, .5f, adsr(.05f, .3f, .85f, .08f)).move(chiff(.03f, .1f)), O(Sine, 1, .24f, adsr(.03f, .3f, .8f, .07f)).into(1, FM).key(-3), O(Sine, 1, .5f, adsr(.07f, .3f, .85f, .09f)).cents(13).move(chiff(.025f, .14f)), O(Sine, 1, .24f, adsr(.05f, .3f, .8f, .07f)).into(3, FM).cents(13).key(-3) });
        add("BRASS1", { O(Sine, 1, .75f, adsr(.05f, .3f, .85f, .12f)).move(bend(.985f, .06f)), O(Sine, 1, .36f, [] { Env e; e.to(.03f, .3f).to(.05f, 1).peak().to(.15f, .7f).hold(); return e.to(.08f, .1f).to(.05f, 0); }()).into(1, FM).key(-3), O(Saw, 1, .2f, adsr(.07f, .3f, .7f, .1f)).cents(5).key(-3) });
        add("SUPIT", { O(Sine, 1, .55f, hit(1, .15f)), O(Sine, 1, .4f, hit(.7f, .15f)).into(1).key(-4).move(bend(3, .12f)), O(Square, 2, .15f, hit(.4f, .1f)).key(-4) });
        add("DRUNK", { O(Triangle, 1, .55f, adsr(.02f, .4f, .8f, .4f)).move([] { Env e; e.start = 1; return e.to(.3f, 1.05f).to(.45f, .94f).to(.4f, 1.06f).to(.6f, .96f).to(.5f, 1.04f).to(.4f, .95f).to(.7f, 1.05f).to(.5f, .97f).to(.6f, 1.03f).to(.5f, 1).hold().to(.5f, .8f); }()), O(Sine, 1, .2f, adsr(.1f, .5f, .7f, .3f)).into(1).move([] { Env e; e.start = 1; return e.to(.5f, .96f).to(.7f, 1.05f).to(.6f, .95f).to(.8f, 1.04f).to(.7f, 1).hold(); }()) });
        add("TREMX2", { [] { O o(Sine, 1, .75f, Env()); for (int i = 0; i < 6; ++i) o.amp.to(i ? .07f : .01f, 1).to(.07f, .35f); o.amp.d = 0; o.amp.to(.07f, .8f).hold().to(.2f, 0); return o; }(), O(Sine, 2, .25f, adsr(.01f, .6f, .5f, .2f)), O(Sine, 1, .15f, adsr(.01f, .6f, .6f, .2f)).into(1) });
        add("BLRBHN", { O(Sine, .5f, .7f, adsr(.05f, .5f, .8f, .2f)), O(Sine, .5f, .34f, adsr(.09f, .5f, .6f, .2f)).into(1).key(-3), O(Sine, .5f, .35f, adsr(.06f, .5f, .8f, .2f)).cents(9), O(Noise, .5f, .05f, adsr(.05f, .3f, .4f, .1f)).into(1) });
        add("LESWAR", { O(Pulse, 2, .32f, hit(.5f, .12f)).move([] { Env e; e.start = 3; return e.to(.05f, 1.5f).to(.4f, .4f).hold(); }()), O(Noise, 8, .25f, hit(.3f, .1f)), O(Sine, .7f, .5f, hit(.5f, .1f)).into(1) });
        add("ANWKST", { O(Sine, 1, .5f, swell(.15f, .9f)), O(Sine, 1.5f, .25f, swell(.3f, 1)).cents(-3), O(Sine, 1, .2f, swell(1, .8f)).into(1).cents(5), O(Sine, 4, .10f, hit(1.2f, .8f)) });
        add("ELECBS", { O(Sine, 1, .85f, hit(2.6f, .07f, .002f, .15f)), O(Sine, 1, .22f, hit(.7f, .06f, .002f, .06f)).into(1).key(-3), O(Sine, 6, .07f, hit(.05f)).into(1) });
        add("DSELPN", { O(Sine, 1, .55f, hit(4, .2f)), O(Sine, 1, .13f, hit(1.8f, .15f)).into(1).key(-3), O(Sine, 1.0f, .5f, hit(4.4f, .2f)).cents(11), O(Sine, 11, .05f, hit(.25f)).into(3).key(-7) });
        return v;
    }();
    return all;
}
inline int soundNumber(const char* n) { for (size_t i = 0; i < sounds().size(); ++i) if (sounds()[i].name == n) return (int) i; return 0; }
struct EnsembleSpec { const char* name; const char* lower[2]; const char* upper[2]; int split; };
inline Ensemble single(int i) { Ensemble e; e.name = sounds()[(size_t) i].name; for (auto& c : e.sec) { c.slot[0].on = true; c.slot[0].sound = sounds()[(size_t) i]; } return e; }
inline const std::vector<Ensemble>& ensembles() {
    static const std::vector<Ensemble> all = [] {
        std::vector<Ensemble> v; struct T { const char* s; int out; float vol; int tr; }; using L = std::initializer_list<T>;
        auto add = [&](const char* n, L ll, L lr, L ul, L ur) { Ensemble e; e.name = n; const L* q[4] = { &ll, &lr, &ul, &ur }; for (int c = 0; c < 4; ++c) { int k = 0; for (auto& t : *q[c]) { auto& s = e.sec[(size_t) c].slot[(size_t) k++]; s.on = true; s.sound = sounds()[(size_t) soundNumber(t.s)]; s.out = t.out; s.volume = t.vol; s.transpose = t.tr; } } v.push_back(e); };
        const auto both = [&](const char* n, L l) { add(n, l, l, l, l); };
        both("GRANDSTR", { { "ZSTRG", 1, .8f, 0 }, { "STRING2", 2, .8f, 0 }, { "STRING2", 0, .4f, 12 } });
        both("CATHEDRL", { { "PIPE1", 1, .7f, 0 }, { "PIPE2", 2, .7f, 0 }, { "CHOIR1", 0, .4f, 0 } });
        both("BELLPAD", { { "ELPNO1", 0, .7f, 0 }, { "GLASPAD", 1, .6f, 0 }, { "SLOPAD", 2, .6f, 0 } });
        both("BIGBRASS", { { "BRASS1", 1, .7f, 0 }, { "BRASS1", 2, .7f, -12 }, { "QED2FM", 0, .4f, 0 } });
        add("BASSKEYS", { { "ELECBS", 0, .9f, 0 } }, { { "DSELPN", 0, .7f, 0 } }, { { "LEAD2", 0, .6f, 0 } }, { { "LEAD2", 0, .6f, 0 } });
        add("DUET", { { "CELLO", 1, .8f, 0 } }, { { "VIOLIN", 2, .8f, 0 } }, { { "SAXYFM", 1, .8f, 0 } }, { { "WHISTLE", 2, .7f, 0 } });
        both("ROLLING", { { "VIBE1", 1, .8f, 0 }, { "AFMRBA", 2, .8f, 0 }, { "BELL2", 1, .6f, 0 }, { "KALIMBA", 2, .8f, 0 } });
        both("STARSHIP", { { "ENGINE", 0, .6f, 0 }, { "SLOPAD", 1, .6f, 0 }, { "TRANSPT", 2, .5f, 0 } });
        both("ICEFIELD", { { "TPBAK", 1, .7f, 0 }, { "CHIMES", 2, .6f, 0 }, { "ANWKST", 0, .6f, 0 } });
        both("WIDE LD", { { "LEAD1", 1, .7f, 0 }, { "SYNCISH", 2, .6f, 0 } });
        both("CLOCKS", { { "HARPSI", 1, .7f, 0 }, { "CELESTA", 2, .7f, 12 } });
        both("ORCHESTR", { { "ELSTG", 1, .6f, 0 }, { "BRASS1", 2, .5f, 0 }, { "BLRBHN", 0, .4f, 0 }, { "CHIMES", 0, .25f, 12 } });
        return v;
    }();
    return all;
}
}
