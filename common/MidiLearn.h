// MIDI learn, made to be shared between plugins: right-click a control, move a knob on the controller, and the two are linked.
// It knows nothing about the plugin. Every control is a number of the plugin's choice (a "target"), and the plugin fills in the hooks.
//
//   processor:  MidiLearn learn;                     set the hooks in the constructor, then learn.useFile(...) for the player's standing links
//               if (learn.take(message)) continue;   for every MIDI message, before the plugin looks at it (audio thread)
//               learn.toString() / fromString()      in the saved state
//   editor:     learn.menu(...)                      on a right-click
//               learn.waiting(target), learn.linked(target), learn.news(text)      to draw it, from a timer
//
// A linked controller does its new job only. One controller may drive several controls; a control listens to one controller.
#pragma once
#include <juce_gui_basics/juce_gui_basics.h>
#include <juce_audio_basics/juce_audio_basics.h>

class MidiLearn : private juce::AsyncUpdater {
public:
    // ---- hooks ----
    std::function<bool(int target)> isSwitch = [](int) { return false; };                      // on/off controls and buttons can be linked to pads and keys as well
    std::function<bool(int target)> isHeld = [](int) { return false; };                        // buttons that act while they are held down: a pad's release arrives too, as value 0
    std::function<juce::String(int target)> idOf, nameOf;                                      // idOf: lasting, for saving. nameOf: for people
    std::function<int(const juce::String& id)> targetOf;                                       // the way back from idOf, or -1
    std::function<bool(int target, int value, bool pad)> now = [](int, int, bool) { return false; };   // audio thread: set the control if that is safe there, or return false
    std::function<void(int target, int value, int presses)> later;                             // message thread, for the rest. presses: how often it was pushed since the last call

    ~MidiLearn() override { cancelPendingUpdate(); }

    // ---- audio thread ----
    bool take(const juce::MidiMessage& m) {
        const bool cc = m.isController(), key = m.isNoteOnOrOff(); if (!cc && !key) return false;
        if (cc && m.getControllerNumber() >= 120) return false;                                 // all notes off and its like
        const int source = (m.getChannel() - 1) * 256 + (key ? 128 + m.getNoteNumber() : m.getControllerNumber()), value = cc ? m.getControllerValue() : m.isNoteOn() ? 127 : 0;
        bool used = false; const juce::SpinLock::ScopedLockType l(lock);
        if (const int t = target.load(); t >= 0 && (cc || (m.isNoteOn() && isSwitch(t)))) { if (put(source, t)) { fresh = t; target = -1; triggerAsyncUpdate(); if (isSwitch(t)) { for (auto& k : links) if (k.target == t) k.last = value; return true; } } }   // linking a button does not press it
        for (auto& k : links) if (k.source == source && k.target >= 0) {
            used = true; const bool push = key ? m.isNoteOn() : value >= 64 && k.last < 64; k.last = value; if (key && !m.isNoteOn() && !isHeld(k.target)) continue;
            if (now(k.target, value, key)) continue; k.value = value; if (push) ++k.presses; triggerAsyncUpdate();
        }
        return used;
    }

    // ---- message thread ----
    void start(int t) { target = t; ++changes; } void cancel() { target = -1; ++changes; } bool waiting(int t) const { return t >= 0 && target.load() == t; } bool waiting() const { return target.load() >= 0; }
    bool linked(int t) const { const juce::SpinLock::ScopedLockType l(lock); for (auto& k : links) if (k.source >= 0 && k.target == t) return true; return false; }
    juce::String sourceName(int t) const { const juce::SpinLock::ScopedLockType l(lock); for (auto& k : links) if (k.source >= 0 && k.target == t) return nameSource(k.source); return {}; }
    int count() const { return (int) all().size(); } std::vector<int> targets() const { std::vector<int> r; for (auto& k : all()) r.push_back(k.second); std::sort(r.begin(), r.end()); return r; }   // sorted
    void remove(int t) { { const juce::SpinLock::ScopedLockType l(lock); for (auto& k : links) if (k.target == t) k.clear(); } changed(); }
    void clear() { wipe(); changed(); }
    void flush() { handleUpdateNowIfNeeded(); }                                                 // for tests
    bool news(juce::String& text) { if (said.isEmpty()) return false; text = said; said.clear(); return true; }
    int version() const { return changes.load(); }                                              // grows with every change, for redrawing

    juce::String toString() const { juce::String s; for (auto& k : all()) s << k.first << "=" << idOf(k.second) << "\n"; return s; }
    void fromString(const juce::String& s) {
        std::vector<std::pair<int, int>> in; for (auto& line : juce::StringArray::fromLines(s)) { const int t = targetOf(line.fromFirstOccurrenceOf("=", false, false)), from = line.getIntValue(); if (line.containsChar('=') && t >= 0 && from >= 0 && from < 4096) in.push_back({ from, t }); }
        wipe(); { const juce::SpinLock::ScopedLockType l(lock); for (auto& k : in) put(k.first, k.second); } ++changes;
    }
    // The player's standing links: read now, and written whenever they change by hand. A song's own links win when it is opened.
    void useFile(const juce::File& f) { file = f; if (f.existsAsFile()) fromString(f.loadFileAsString()); }

    // The menu for a control. extra: the plugin's own items, with ids from 1 to 99999; they come back through chosen.
    void menu(juce::Component& on, juce::Rectangle<int> screenArea, int t, juce::PopupMenu extra = {}, std::function<void(int)> chosen = {}) {
        menuFor(on, screenArea, std::vector<int> { t }, std::move(extra), std::move(chosen));
    }
    void menuFor(juce::Component& on, juce::Rectangle<int> screenArea, std::vector<int> ts, juce::PopupMenu extra = {}, std::function<void(int)> chosen = {}) {
        juce::PopupMenu m; for (size_t i = 0; i < ts.size(); ++i) { const int t = ts[i], at = kFirst + (int) i * 10; const auto from = sourceName(t); m.addSectionHeader(nameOf(t)); if (waiting(t)) m.addItem(at + 1, "Stop waiting for a MIDI control"); else m.addItem(at, from.isEmpty() ? juce::String("Link to a MIDI control") : "Linked to " + from + ". Choose another"); if (from.isNotEmpty()) m.addItem(at + 2, "Remove this link"); }
        if (extra.getNumItems()) { m.addSeparator(); for (juce::PopupMenu::MenuItemIterator i(extra); i.next();) m.addItem(i.getItem()); }
        const auto list = all(); if (!list.empty()) { juce::PopupMenu q; int n = 0; for (auto& k : list) { if (n && n % 32 == 0) q.addColumnBreak(); q.addItem(kList + n++, nameSource(k.first) + "   " + nameOf(k.second)); } q.addSeparator(); q.addItem(kList - 1, "Remove all links"); m.addSeparator(); m.addSubMenu("All MIDI links (click one to remove it)", q); }
        m.showMenuAsync(juce::PopupMenu::Options().withTargetComponent(on).withTargetScreenArea(screenArea), [safe = juce::Component::SafePointer<juce::Component>(&on), this, ts, list, chosen](int r) {
            if (safe == nullptr || r == 0) return; if (r < kFirst) { if (chosen) chosen(r); return; } if (r == kList - 1) { clear(); said = "All MIDI links removed"; return; }
            if (r >= kList) { if (r - kList < (int) list.size()) remove(list[(size_t) (r - kList)].second); return; }
            const int t = ts[(size_t) ((r - kFirst) / 10)]; switch ((r - kFirst) % 10) { case 0: start(t); said = juce::String(isSwitch(t) ? "Press a pad or move a control" : "Move a knob or fader now"); break; case 1: cancel(); break; default: remove(t); said = nameOf(t) + " is free again"; }
        });
    }
    // Maps 0..127 onto a range. The middle of a two-sided range sits exactly at 64.
    static int scaled(int v, int low, int high) { if (low < 0 && high > 0) return v <= 64 ? juce::roundToInt((float) low * (float) (64 - v) / 64) : juce::roundToInt((float) high * (float) (v - 64) / 63); return low + juce::roundToInt((float) (high - low) * (float) v / 127); }

private:
    enum { kFirst = 100000, kList = 200000, kMost = 512 };
    struct Link { int source = -1, target = -1, last = 0; std::atomic<int> value { -1 }, presses { 0 }; void clear() { source = target = -1; last = 0; value = -1; presses = 0; } };
    std::array<Link, kMost> links; mutable juce::SpinLock lock; std::atomic<int> target { -1 }, fresh { -1 }, changes { 0 }; juce::String said; juce::File file;
    bool put(int source, int t) { Link* spot = nullptr; for (auto& k : links) if (k.target == t) { spot = &k; break; } if (!spot) for (auto& k : links) if (k.source < 0) { spot = &k; break; } if (!spot) return false; spot->clear(); spot->source = source; spot->target = t; return true; }   // with the lock held
    void wipe() { const juce::SpinLock::ScopedLockType l(lock); for (auto& k : links) k.clear(); }
    std::vector<std::pair<int, int>> all() const { std::vector<std::pair<int, int>> r; r.reserve(kMost); { const juce::SpinLock::ScopedLockType l(lock); for (auto& k : links) if (k.source >= 0) r.push_back({ k.source, k.target }); } std::sort(r.begin(), r.end()); return r; }
    static juce::String nameSource(int s) { const int n = s % 256; return (n < 128 ? "CC " + juce::String(n) : "note " + juce::MidiMessage::getMidiNoteName(n - 128, true, true, 3)) + (s >= 256 ? ", channel " + juce::String(s / 256 + 1) : juce::String()); }
    void changed() { ++changes; if (file != juce::File()) { file.getParentDirectory().createDirectory(); file.replaceWithText(toString()); } }
    void handleAsyncUpdate() override {
        if (const int t = fresh.exchange(-1); t >= 0) { changed(); said = nameOf(t) + " is linked to " + sourceName(t); }
        for (auto& k : links) { const int v = k.value.exchange(-1), n = k.presses.exchange(0), t = k.target; if ((v >= 0 || n) && t >= 0 && later) later(t, v, n); }
    }
};
