// What the buttons do, as numbered actions, so that MIDI controllers can press them too; and how MIDI learn finds every control.
#include "PluginProcessor.h"
using namespace kg;

static constexpr std::array<std::pair<const char*, const char*>, ActGrowA> kPlain { { { "voice_back", "Previous voice" }, { "voice_next", "Next voice" }, { "patch_back", "Previous patch" }, { "patch_next", "Next patch" }, { "record", "Record move" }, { "centre", "Stick to the centre" }, { "grow_four", "Grow four" }, { "melt", "Melt to one" }, { "grow", "Grow a voice" }, { "grow_two", "Grow two elements" }, { "again", "Another one" }, { "keep_sound", "Keep sound" }, { "keep_blend", "Keep whole blend" }, { "swap", "Swap pictures A and B" } } };
static juce::String actId(int a) { const auto n = [a](const char* s, int from) { return "act_" + juce::String(s) + juce::String(a - from); }; return a < ActGrowA ? "act_" + juce::String(kPlain[(size_t) a].first) : a < ActShowA ? n("grow_", ActGrowA) : a < ActRoom ? n("show_", ActShowA) : a < ActElement ? n("room_", ActRoom) : a < ActFilter ? n("element_", ActElement) : n("filter_", ActFilter); }
static juce::String actName(int a) {
    static const char* const rooms[] = { "Voice", "Operators", "Elements", "Filters", "Samples", "Effects", "Drum Set", "Image Room", "Blend Room" }; const auto letter = [a](int from) { return juce::String::charToString("ABCD"[a - from]); };
    return a < ActGrowA ? juce::String(kPlain[(size_t) a].second) : a < ActShowA ? "Grow sound " + letter(ActGrowA) : a < ActRoom ? "Sound " + letter(ActShowA) + " on the faders" : a < ActElement ? "Open " + juce::String(rooms[a - ActRoom]) : a < ActFilter ? "Show element " + juce::String(a - ActElement + 1) : "Picture: " + juce::String(kFilterNames[a - ActFilter]);
}
void KagamiProcessor::act(int a) {
    const auto patch = [&](int step) { const auto& all = shelf(); if (all.empty()) return; const int n = (int) all.size(); patchAt = patchAt < 0 ? (step > 0 ? 0 : n - 1) : (patchAt + step + n) % n; recall(all[(size_t) patchAt].file); };
    const int side = paintSide; if (a >= ActFilter) { if (const auto q = pics[side]) { const auto o = pics[1 - side]; setPicture(side, filtered(*q, a - ActFilter, paintGrid, o.get())); } return; }
    if (a >= ActElement) { element = a - ActElement; return; } if (a >= ActRoom) { room = a - ActRoom; return; } if (a >= ActShowA) { if (there(a - ActShowA)) chooseCorner(a - ActShowA); return; } if (a >= ActGrowA) { growCorner(a - ActGrowA); startBlend(true); return; }
    switch (a) {
        case ActVoiceBack: choose((chosen() + total() - 1) % total()); break; case ActVoiceNext: choose((chosen() + 1) % total()); break; case ActPatchBack: patch(-1); break; case ActPatchNext: patch(1); break;
        case ActRecord: record(!recording()); break; case ActCentre: moveStick(0, 0); break; case ActGrowFour: growFour(side); break; case ActMelt: meltDown(); break;
        case ActGrow: grown = 0; growVoice(side, 0, false); break; case ActGrowTwo: grown = 0; growVoice(side, 0, true); break; case ActAgain: growVoice(side, ++grown, modeInfo(get(Mode)).elements > 1); break;
        case ActKeepSound: keep(voiceName(), false); break; case ActKeepBlend: keep("Blend", true); break; case ActSwap: { const auto x = pics[0], y = pics[1]; setPicture(0, y); setPicture(1, x); break; } default: break;
    }
}
int KagamiProcessor::patchTarget(const juce::File& f) { const auto n = f.getFileName(); int i = linkedPatches.indexOf(n); if (i < 0) { linkedPatches.add(n); i = linkedPatches.size() - 1; } return kPatchAt + i; }

void KagamiProcessor::prepareLearning() {
    learn.isSwitch = [](int t) { return t >= kActAt || (t < kFaders && def(t).high - def(t).low == 1); };
    learn.idOf = [this](int t) { return t >= kPatchAt ? "patch:" + linkedPatches[t - kPatchAt] : t >= kActAt ? actId(t - kActAt) : t >= kDrumAt ? "drum_" + juce::String((t - kDrumAt) / kDrum) + "_" + juce::String((t - kDrumAt) % kDrum) : juce::String(def(t).id); };
    learn.nameOf = [this](int t) { return t >= kPatchAt ? "Patch " + linkedPatches[t - kPatchAt].upToLastOccurrenceOf(".", false, false) : t >= kActAt ? actName(t - kActAt) : fullName(t); };
    learn.targetOf = [this](const juce::String& s) {
        static const std::map<juce::String, int> known = [] { std::map<juce::String, int> m; for (int i = 0; i < kFaders; ++i) m[def(i).id] = i; for (int a = 0; a < kActs; ++a) m[actId(a)] = kActAt + a; for (int i = 0; i < kDrumKeys * kDrum; ++i) m["drum_" + juce::String(i / kDrum) + "_" + juce::String(i % kDrum)] = kDrumAt + i; return m; }();
        if (s.startsWith("patch:")) return patchTarget(shelfFolder().getChildFile(juce::File::createLegalFileName(s.substring(6)))); const auto i = known.find(s); return i == known.end() ? -1 : i->second;
    };
    // Straight from the audio thread, so that a rendered song has every move in its place. What builds waves or presses buttons goes through later.
    learn.now = [this](int t, int v, bool pad) {
        if (t == StickX || t == StickY) { (t == StickX ? liveX : liveY) = (float) MidiLearn::scaled(v, -kStick, kStick) / kStick; stick.x = liveX; stick.y = liveY; stickCame = true; triggerAsyncUpdate(); return true; }
        if (t >= kFaders || t == Fx1Type || t == Fx2Type) return false; if (t >= kCommon && t < kTotal) { const int f = (t - kCommon) % kElement; if (f == WaveNo || f == WaveBank) return false; }
        const Def& d = def(t); const bool two = d.high - d.low == 1; const int to = two ? (pad ? d.low + d.high - get(t) : v >= 64 ? d.high : d.low) : MidiLearn::scaled(v, d.low, d.high);
        if (to != get(t)) { auto* p = params[(size_t) t]; p->setValueNotifyingHost(p->convertTo0to1((float) to)); readControls(); } return true;
    };
    learn.later = [this](int t, int v, int presses) {
        if (t >= kPatchAt) { if (presses) recall(shelfFolder().getChildFile(linkedPatches[t - kPatchAt])); return; } if (t >= kActAt) { for (int i = 0; i < juce::jmin(presses, 8); ++i) act(t - kActAt); return; } if (v < 0) return;
        const Def& d = def(t); const int to = MidiLearn::scaled(v, d.low, d.high); if (to == get(t)) return; if (t == Fx1Type || t == Fx2Type) { pickFx(t, to); return; } set(t, to);
        if (t >= kCommon && t < kTotal) { const int e = (t - kCommon) / kElement; if (get(elementAt(e) + WaveBank) == 0) Library::get()->ensure(get(elementAt(e) + WaveNo)); }
    };
    learn.useFile(shelfFolder().getChildFile("MIDI links.txt"));
}
