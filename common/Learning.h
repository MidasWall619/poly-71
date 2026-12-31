// How our plugins use MidiLearn.h, the part shared with Kagami.
//
//   learn::Map     in the processor. Every parameter can be linked without further work; action() adds what is not a parameter.
//   learn::Links   in the panel: which component is which control, the right-click menu, and the marks on the panel.
//   learn::Quiet   a base for sliders, buttons and lists, so that a right-click opens the menu and does nothing else.
//
// Controls have text ids. A parameter keeps its own. "id=2" is one position of a list, for a pad that picks it. "@next" and
// the like are the plugin's own actions. "!mods" and the like press a button of the open window, and rest while it is closed.
#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include <deque>
#include <map>
#include "MidiLearn.h"

namespace learn {
enum Kind { Turn, Switch, Press, Hold };       // follows a knob; on and off; does something at each push; on while held down

class Map {
public:
    struct Target { juce::String id, name; Kind kind = Turn; juce::RangedAudioParameter* param = nullptr; int option = -1; bool direct = true; std::function<void(float)> run; std::function<bool()> state; };

    explicit Map(juce::AudioProcessorValueTreeState& s) {
        for (auto* p : s.processor.getParameters()) if (auto* r = dynamic_cast<juce::RangedAudioParameter*>(p)) {
            const auto name = r->getName(64); const auto* c = dynamic_cast<juce::AudioParameterChoice*>(r); const bool two = dynamic_cast<juce::AudioParameterBool*>(r) != nullptr || r->getNumSteps() == 2;
            Target t; t.id = r->paramID; t.name = name; t.kind = two ? Switch : Turn; t.param = r; add(t);
            if (c && c->choices.size() > 2) for (int i = 0; i < c->choices.size(); ++i) { Target o; o.id = r->paramID + "=" + juce::String(i); o.name = name + ": " + c->choices[i]; o.kind = Press; o.param = r; o.option = i; add(o); }
        }
        engine.isSwitch = [this](int t) { return at(t).kind != Turn; }; engine.isHeld = [this](int t) { return at(t).kind == Hold; };
        engine.idOf = [this](int t) { return at(t).id; }; engine.nameOf = [this](int t) { return at(t).name; }; engine.targetOf = [this](const juce::String& id) { return find(id); };
        engine.now = [this](int t, int v, bool pad) { return now(at(t), v, pad); };
        engine.later = [this](int t, int v, int presses) { later(at(t), v, presses); };
    }

    // For the processor's constructor. Something that is not a parameter: f gets 0 to 1. Direct ones run in the audio thread, the others on the message
    // thread. A switch needs "state", which tells whether it is on, so that a pad can flip it.
    void action(const juce::String& id, const juce::String& name, Kind k, std::function<void(float)> f, bool direct = false, std::function<bool()> state = {}) { Target t; t.id = id; t.name = name; t.kind = k; t.direct = direct; t.run = std::move(f); t.state = std::move(state); add(t); }
    void kind(const juce::String& id, Kind k) { targets[(size_t) find(id)].kind = k; }
    void rename(const juce::String& id, const juce::String& n) { targets[(size_t) find(id)].name = n; }
    // Previous, next and the list of sounds, as every plugin has them.
    void sounds(const juce::String& word, std::function<int()> count, std::function<int()> now_, std::function<void(int)> choose) {
        action("@back", "Previous " + word, Press, [=](float) { const int n = count(); choose((now_() + n - 1) % n); }); action("@next", "Next " + word, Press, [=](float) { choose((now_() + 1) % count()); });
        action("@sound", "Choose " + word, Turn, [=](float x) { const int to = juce::jlimit(0, count() - 1, juce::roundToInt(x * (float) (count() - 1))); if (to != now_()) choose(to); });
    }
    // The player's standing links, which every new instance starts with. The last thing the constructor does.
    void standing(const juce::String& plugin) { engine.useFile(folder().getChildFile(plugin).getChildFile("MIDI links.txt")); }
    static juce::File folder() {
        auto f = juce::File::getSpecialLocation(juce::File::userApplicationDataDirectory);
       #if JUCE_MAC
        f = f.getChildFile("Application Support");
       #endif
        return f.getChildFile("PolyEmu");
    }

    // Audio thread, before the controls are read. Linked messages are used up here; the rest stays in the buffer.
    void process(juce::MidiBuffer& in) {
        if (in.isEmpty()) return; bool used = false; kept.clear();
        for (const auto e : in) if (engine.take(e.getMessage())) used = true; else kept.addEvent(e.data, e.numBytes, e.samplePosition);
        if (used) in.swapWith(kept);
    }
    void prepare() { kept.ensureSize(8192); }

    // Saved with the song. A song from before MIDI learn has no such property and keeps the standing links.
    void save(juce::ValueTree& state) const { state.setProperty("midi_links", engine.toString(), nullptr); }
    void load(const juce::ValueTree& state) { if (state.hasProperty("midi_links")) engine.fromString(state.getProperty("midi_links").toString()); }

    int find(const juce::String& id) const { const auto i = index.find(id); return i == index.end() ? -1 : i->second; }
    const Target& at(int i) const { return targets[(size_t) i]; }
    int size() const { return (int) targets.size(); }
    MidiLearn engine;
    std::function<void(const juce::String&)> press;            // set by an open window: presses the button with this id
private:
    void add(const Target& t) { jassert(find(t.id) < 0); index[t.id] = (int) targets.size(); targets.push_back(t); byPad.emplace_back(false); }
    bool now(const Target& t, int v, bool pad) {
        if (!t.param) { if (t.kind == Press) { if (!t.direct || !pad) return false; t.run(1); return true; } if (!t.direct) { byPad[(size_t) (&t - targets.data())] = pad; return false; } t.run(t.kind == Turn ? (float) v / 127.f : v >= 64 ? 1.f : 0.f); return true; }
        auto& p = *t.param; float x = p.getValue();
        if (t.kind == Press) { if (v >= 64) x = p.convertTo0to1((float) t.option); } else if (t.kind == Switch && pad) x = x < .5f ? 1.f : 0.f; else if (t.kind != Turn) x = v >= 64 ? 1.f : 0.f; else x = place(p, v);
        x = p.convertTo0to1(p.convertFrom0to1(x)); if (std::abs(x - p.getValue()) > 1e-6f) p.setValueNotifyingHost(x); return true;
    }
    static float place(const juce::RangedAudioParameter& p, int v) {      // the middle of a two-sided range sits exactly at 64
        const auto& r = p.getNormalisableRange(); if (!(r.start < 0 && r.end > 0)) return (float) v / 127.f; return p.convertTo0to1(v <= 64 ? r.start * (float) (64 - v) / 64.f : r.end * (float) (v - 64) / 63.f);
    }
    void later(const Target& t, int v, int presses) {
        if (t.kind == Press) { for (int i = 0; i < juce::jmin(presses, 8); ++i) if (t.run) t.run(1); else if (press) press(t.id); return; }
        if (t.kind == Switch) { const bool pad = byPad[(size_t) (&t - targets.data())], on = t.state(), to = pad ? on != (presses % 2 == 1) : v >= 64; if (v >= 0 && to != on) t.run(to ? 1.f : 0.f); return; }
        if (v >= 0) t.run((float) v / 127.f);
    }
    std::vector<Target> targets; std::map<juce::String, int> index; std::deque<std::atomic<bool>> byPad; juce::MidiBuffer kept;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(Map)
};

// A control: where it is inside its component, and what it can be linked as (the first id is the main one).
struct Spot { juce::Rectangle<int> area; juce::StringArray ids; };

class Links : public juce::Component, private juce::Timer {
public:
    Links(juce::Component& h, Map& m) : host(h), map(m) {
        setInterceptsMouseClicks(false, false); setAlwaysOnTop(true); host.addAndMakeVisible(this); host.addMouseListener(this, true); setBounds(host.getLocalBounds());
        map.press = [this](const juce::String& id) { for (auto& e : entries) if (auto* b = dynamic_cast<juce::Button*>(e.component)) for (auto& s : e.spots()) if (s.ids.contains(id)) { b->triggerClick(); return; } };
        startTimerHz(20);
    }
    ~Links() override { stopTimer(); map.press = {}; map.engine.cancel(); host.removeMouseListener(this); }

    void add(juce::Component& c, juce::StringArray ids) { add(c, [&c, ids] { return std::vector<Spot> { { c.getLocalBounds(), ids } }; }); }
    // For components that hold several controls, or whose control changes. With "ownMenu" the component opens the menu itself, through show().
    void add(juce::Component& c, std::function<std::vector<Spot>()> spots, bool ownMenu = false) { entries.push_back({ &c, std::move(spots), ownMenu }); }
    std::function<std::function<void()>(const juce::String& id)> resetFor;      // how to get back to the start value, where that is not simply the parameter's own

    // The menu for these ids. "extra" holds the component's own items, numbered from 1; they come back through chosen.
    void show(juce::Rectangle<int> screenArea, const juce::StringArray& ids, juce::PopupMenu extra = {}, std::function<void(int)> chosen = {}) {
        std::vector<int> t; for (auto& id : ids) if (const int i = map.find(id); i >= 0) t.push_back(i); else jassertfalse;
        const auto main = ids[0]; if (!chosen && !t.empty()) {
            std::function<void()> back; if (resetFor) back = resetFor(main); if (!back && map.at(t[0]).param && map.at(t[0]).kind != Hold) back = [p = map.at(t[0]).param] { p->beginChangeGesture(); p->setValueNotifyingHost(p->getDefaultValue()); p->endChangeGesture(); };
            if (back) { extra.addItem(1, "Back to the start value"); chosen = [back](int) { back(); }; }
        }
        map.engine.menuFor(host, screenArea, t, std::move(extra), std::move(chosen));
    }
    void mouseDown(const juce::MouseEvent& e) override {
        if (!e.mods.isPopupMenu()) { if (map.engine.waiting()) map.engine.cancel(); return; }
        if (const auto* s = under(e.eventComponent, e.getPosition())) if (!s->own && !s->ids.isEmpty()) show(juce::Rectangle<int>(1, 1).withPosition(e.getScreenPosition()), s->ids);
    }
    struct Found { bool own; juce::StringArray ids; };
    const Found* under(juce::Component* c, juce::Point<int> p) {
        for (; c != nullptr && c != &host; p = c->getParentComponent()->getLocalPoint(c, p), c = c->getParentComponent())
            for (auto& e : entries) if (e.component == c) { found = { e.ownMenu, {} }; for (auto& s : e.spots()) if (s.area.contains(p)) found.ids = s.ids; return &found; }
        return nullptr;
    }
    void paint(juce::Graphics& g) override {
        const juce::Colour pink(0xffff2d95); juce::Rectangle<float> at; bool here = false;
        if (map.engine.waiting() || map.engine.count() > 0) for (auto& e : entries) if (visible(e.component)) for (auto& s : e.spots()) {
            bool linked = false, waiting = false; for (auto& id : s.ids) { const int i = map.find(id); linked |= i >= 0 && map.engine.linked(i); waiting |= map.engine.waiting(i); } if (!linked && !waiting) continue;
            const auto r = getLocalArea(e.component, s.area).toFloat();
            if (linked) { const auto d = juce::Rectangle<float>(7, 7).withCentre({ r.getRight() - 4, r.getY() + 4 }); g.setColour(juce::Colours::black.withAlpha(.7f)); g.fillEllipse(d.expanded(1.5f)); g.setColour(pink); g.fillEllipse(d); }
            if (waiting && !here) { here = true; at = r; g.setColour(juce::Colours::black.withAlpha(.6f)); g.drawRoundedRectangle(r.expanded(2), 5, 4.5f); g.setColour(pink.withAlpha(beat % 10 < 6 ? 1.f : .25f)); g.drawRoundedRectangle(r.expanded(2), 5, 2.5f); where = r; }
        }
        if (hold > 0 && note.isNotEmpty()) {
            const juce::Font f(juce::FontOptions(15.f)); juce::GlyphArrangement a; a.addLineOfText(f, note, 0, 0); auto b = juce::Rectangle<float>(a.getBoundingBox(0, -1, true).getWidth() + 30, 30).withCentre({ where.getCentreX(), where.getY() - 24 });
            if (b.getY() < 2) b.setY(where.getBottom() + 8); b = b.constrainedWithin(getLocalBounds().toFloat().reduced(2)); g.setColour(juce::Colours::black.withAlpha(.92f)); g.fillRoundedRectangle(b, 6); g.setColour(pink); g.drawRoundedRectangle(b, 6, 1.5f); g.setColour(juce::Colours::white); g.setFont(f); g.drawText(note, b, juce::Justification::centred, false);
        }
    }
    void tick() { timerCallback(); }                           // for tests, like the next two
    std::vector<juce::Component*> components() const { std::vector<juce::Component*> v; for (auto& e : entries) v.push_back(e.component); return v; }
    juce::StringArray ids() const { juce::StringArray a; for (auto& e : entries) for (auto& s : e.spots()) a.addArray(s.ids); return a; }
private:
    struct Entry { juce::Component* component; std::function<std::vector<Spot>()> spots; bool ownMenu; };
    bool visible(juce::Component* c) const { for (; c != nullptr && c != &host; c = c->getParentComponent()) if (!c->isVisible()) return false; return true; }
    void timerCallback() override {
        ++beat; if (getBounds() != host.getLocalBounds()) setBounds(host.getLocalBounds()); const bool waiting = map.engine.waiting(); bool draw = map.engine.version() != seen || waiting || was;
        if (map.engine.news(note)) { hold = 70; draw = true; } else if (waiting) hold = juce::jmax(hold, 2); else if (hold > 0 && --hold == 0) draw = true; seen = map.engine.version(); was = waiting; if (draw) repaint();
    }
    juce::Component& host; Map& map; std::vector<Entry> entries; Found found {}; juce::Rectangle<float> where; juce::String note; int beat = 0, seen = 0, hold = 0; bool was = false;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(Links)
};

// A two-sided action: -1 to 1 with the middle exactly at 64.
inline float centred(float x) { const float v = x * 127.f; return v <= 64 ? (v - 64) / 64.f : (v - 64) / 63.f; }

template <class Base> struct Quiet : Base {
    using Base::Base;
    void mouseDown(const juce::MouseEvent& e) override { if (!e.mods.isPopupMenu()) Base::mouseDown(e); }
    void mouseDrag(const juce::MouseEvent& e) override { if (!e.mods.isPopupMenu()) Base::mouseDrag(e); }
    void mouseUp(const juce::MouseEvent& e) override { if (!e.mods.isPopupMenu()) Base::mouseUp(e); }
    void mouseDoubleClick(const juce::MouseEvent& e) override { if (!e.mods.isPopupMenu()) Base::mouseDoubleClick(e); }
};
using Slider = Quiet<juce::Slider>; using TextButton = Quiet<juce::TextButton>; using ComboBox = Quiet<juce::ComboBox>;
struct Button : Quiet<juce::Button> { Button() : Quiet<juce::Button>(juce::String()) {} };
}
