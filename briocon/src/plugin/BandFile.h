// Reads a piece: a MIDI file with one track a part, a list of parts, and a voice for each.
#pragma once
#include <juce_audio_basics/juce_audio_basics.h>
#include "dsp/Band.h"
inline std::shared_ptr<const ads::Band> readBand(const juce::String& name, juce::InputStream& midi, const juce::String& list, const std::function<juce::String(const juce::String&)>& voice) {
    juce::MidiFile f; if (!f.readFrom(midi) || f.getTimeFormat() <= 0) return nullptr; auto b = std::make_shared<ads::Band>(); b->name = name.toStdString(); f.convertTimestampTicksToSeconds();
    juce::MidiMessageSequence tempo; f.findAllTempoEvents(tempo); for (auto* e : tempo) b->tempo.emplace_back(e->message.getTimeStamp(), 60 / juce::jmax(1e-3, e->message.getTempoSecondsPerQuarterNote()));
    juce::StringArray lines; lines.addLines(list);
    for (int t = 0; t < f.getNumTracks() && (int) b->parts.size() < ads::kBand; ++t) {
        const auto& s = *f.getTrack(t); juce::String title; bool notes = false; for (auto* e : s) { if (e->message.isTrackNameEvent()) title = e->message.getTextFromTextMetaEvent().trim(); notes |= e->message.isNoteOn(); } if (!notes) continue;
        ads::BandPart p; p.name = title.toUpperCase().substring(0, 8).toStdString(); p.slot.on = true; if (!ads::fromText(voice(title).toStdString(), p.slot.sound)) continue;
        for (auto& l : lines) { const auto w = juce::StringArray::fromTokens(l, " \t,", "\""); if (w.size() < 2 || !w[0].unquoted().equalsIgnoreCase(title)) continue; p.slot.volume = juce::jlimit(0.f, 1.f, w[1].getFloatValue()); if (w.size() > 2) p.slot.out = w[2].startsWithIgnoreCase("l") ? 1 : w[2].startsWithIgnoreCase("r") ? 2 : 0; if (w.size() > 3) p.slot.transpose = juce::jlimit(-36, 36, w[3].getIntValue()); }
        const auto n = (juce::uint8) b->parts.size(); b->parts.push_back(std::move(p));
        for (auto* e : s) { const auto& m = e->message; ads::BandEvent v; v.at = m.getTimeStamp(); v.part = n; if (m.isNoteOnOrOff()) { v.what = m.isNoteOn() ? ads::BandEvent::On : ads::BandEvent::Off; v.key = (juce::uint8) m.getNoteNumber(); v.value = m.getFloatVelocity(); } else if (m.isControllerOfType(11)) { v.what = ads::BandEvent::Swell; v.value = (float) m.getControllerValue() / 127.f; } else continue; b->length = juce::jmax(b->length, v.at); b->events.push_back(v); }
    }
    std::stable_sort(b->events.begin(), b->events.end(), [](auto& x, auto& y) { const auto rank = [](auto& v) { return v.what == ads::BandEvent::Off ? 0 : v.what == ads::BandEvent::Swell ? 1 : 2; }; return x.at < y.at || (x.at == y.at && rank(x) < rank(y)); });
    if (b->events.empty()) return nullptr; b->length += .05; return b;
}
