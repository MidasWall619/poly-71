// MIDI learn, checked the same way in every plugin. Call learnChecks from its test program, with a function that makes the processor.
#pragma once
#include "Learning.h"
#include <cstdio>

template <class Processor> int learnChecks(const char* plugin, const juce::File& pictures = {}, std::function<void(Processor&)> prepare = {}) {
    using S = juce::String; int bad = 0; const auto check = [&](const S& what, bool ok, const S& more = {}) { std::printf("%s  MIDI learn: %s%s\n", ok ? "ok  " : "FAIL", what.toRawUTF8(), more.isEmpty() ? "" : (" (" + more + ")").toRawUTF8()); bad += !ok; };
    const auto file = learn::Map::folder().getChildFile(plugin).getChildFile("MIDI links.txt"); const bool had = file.existsAsFile(); const auto old = file.loadFileAsString(); file.deleteFile();     // a player's own links come back at the end
    const auto make = [] { auto p = std::make_unique<Processor>(); p->setRateAndBufferSizeDetails(48000, 512); p->prepareToPlay(48000, 512); return p; };
    const auto run = [](Processor& p, std::initializer_list<juce::MidiMessage> in) { juce::AudioBuffer<float> b(juce::jmax(2, p.getTotalNumInputChannels(), p.getTotalNumOutputChannels()), 512); b.clear(); juce::MidiBuffer m; int at = 0; for (auto& x : in) m.addEvent(x, at++); p.processBlock(b, m); p.learned.engine.flush(); };
    const auto cc = [](int n, int v) { return juce::MidiMessage::controllerEvent(1, n, v); };
    {
        auto p = make(); if (prepare) prepare(*p); auto& map = p->learned; std::unique_ptr<juce::AudioProcessorEditor> ed(p->createEditor()); learn::Links* links = nullptr;
        const std::function<void(juce::Component&, const std::function<void(juce::Component&)>&)> walk = [&](juce::Component& c, const std::function<void(juce::Component&)>& f) { f(c); for (auto* k : c.getChildren()) walk(*k, f); };
        walk(*ed, [&](juce::Component& c) { if (auto* l = dynamic_cast<learn::Links*>(&c)) links = l; }); check("the panel has it", links != nullptr); if (!links) return 1;

        // every knob, button and list on the panel is known, and everything known exists
        const auto known = links->components(); S missing; walk(*ed, [&](juce::Component& c) {
            const bool control = dynamic_cast<juce::Slider*>(&c) || dynamic_cast<juce::Button*>(&c) || dynamic_cast<juce::ComboBox*>(&c); if (!control || std::find(known.begin(), known.end(), &c) != known.end() || dynamic_cast<juce::MidiKeyboardComponent*>(c.getParentComponent())) return;
            missing << (c.getTitle().isNotEmpty() ? c.getTitle() : c.getName()) << " [" << typeid(c).name() << "] "; });
        check("every control on the panel can be linked", missing.isEmpty(), missing.isEmpty() ? S(known.size()) + " components" : missing);
        S lost; for (auto& id : links->ids()) if (map.find(id) < 0) lost << id << " "; check("every one leads somewhere", lost.isEmpty(), lost);
        S hidden; const auto shown = links->ids(); for (auto* q : p->getParameters()) if (auto* r = dynamic_cast<juce::RangedAudioParameter*>(q)) if (!shown.contains(r->paramID)) hidden << r->paramID << " "; if (hidden.isNotEmpty()) std::printf("      not on the open page: %s\n", hidden.toRawUTF8());

        // a right-click must not move or press anything
        std::vector<float> before; for (auto* q : p->getParameters()) before.push_back(q->getValue()); int pressed = 0;
        for (auto* c : known) if (dynamic_cast<juce::Slider*>(c) || dynamic_cast<juce::Button*>(c)) {
            std::function<void()> keep; auto* b = dynamic_cast<juce::Button*>(c); if (b) { keep = b->onClick; b->onClick = [&] { ++pressed; }; }
            const juce::Point<float> at = c->getLocalBounds().toFloat().getRelativePoint(.4f, .2f); const auto t = juce::Time::getCurrentTime(); const juce::MouseEvent e(juce::Desktop::getInstance().getMainMouseSource(), at, juce::ModifierKeys::rightButtonModifier, 0, 0, 0, 0, 0, c, c, t, at, t, 1, false);
            c->mouseDown(e); c->mouseUp(e); if (b) b->onClick = keep;
        }
        bool still = pressed == 0; int k = 0; for (auto* q : p->getParameters()) still &= std::abs(q->getValue() - before[(size_t) k++]) < 1e-6f; check("a right-click only opens the menu", still);
        ed.reset();

        // every target, linked and moved
        S dead; int moved = 0; for (int i = 0; i < map.size(); ++i) {
            const auto t = map.at(i); if (!t.param) continue; map.engine.clear(); map.engine.start(i); run(*p, { cc(20, 1) });      // the first message links
            if (!map.engine.linked(i) || map.engine.waiting()) { dead << t.id << " "; continue; }
            run(*p, { cc(20, 0) }); const float low = t.param->getValue(); run(*p, { cc(20, 127) }); const float high = t.param->getValue(); const bool ok = t.option >= 0 ? juce::roundToInt(t.param->convertFrom0to1(high)) == t.option : low < .001f && high > .999f; if (!ok) dead << t.id << " "; ++moved;
        }
        check("every parameter follows its knob from end to end", dead.isEmpty(), dead.isEmpty() ? S(moved) : dead); map.engine.clear();
        S wrong; int acts = 0; for (int i = 0; i < map.size(); ++i) { const auto t = map.at(i); if (t.param || t.kind != learn::Switch) continue; map.engine.clear(); map.engine.start(i); run(*p, { cc(21, 1) }); run(*p, { cc(21, 0) }); const bool off = t.state(); run(*p, { cc(21, 127) }); const bool on = t.state(); map.engine.start(i); run(*p, { juce::MidiMessage::noteOn(1, 100, (juce::uint8) 99) }); run(*p, { juce::MidiMessage::noteOff(1, 100) }); const bool a = t.state(); run(*p, { juce::MidiMessage::noteOn(1, 100, (juce::uint8) 99) }); const bool b = t.state(); run(*p, { cc(21, 0) }); if (off || !on || !a || b) wrong << t.id << " "; run(*p, { juce::MidiMessage::noteOff(1, 100) }); if (t.state()) t.run(0); ++acts; }
        if (acts) check("the switches that are not parameters obey knobs and pads", wrong.isEmpty(), wrong.isEmpty() ? S(acts) : wrong); map.engine.clear();
        if (const int i = map.find("@next"); i >= 0) { map.engine.start(i); run(*p, { cc(22, 127) }); const int was = p->getCurrentProgram(); run(*p, { cc(22, 0) }); run(*p, { cc(22, 127) }); check("a pad steps to the next sound", p->getCurrentProgram() == (was + 1) % p->getNumPrograms()); }
        map.engine.clear();
    }
    {   // one knob, several controls; saved with the song; remembered for new instances
        auto p = make(); auto& map = p->learned; int one = -1, two = -1; for (int i = 0; i < map.size(); ++i) if (map.at(i).param && map.at(i).kind == learn::Turn) { if (one < 0) one = i; else if (two < 0) two = i; }
        if (two < 0) two = one; map.engine.start(one); run(*p, { cc(1, 5) }); map.engine.start(two); run(*p, { cc(1, 5) }); run(*p, { cc(1, 127) }); check("one knob can drive two controls", map.at(one).param->getValue() > .999f && map.at(two).param->getValue() > .999f);
        juce::MidiBuffer m; m.addEvent(cc(1, 9), 0); m.addEvent(cc(2, 9), 1); map.process(m); check("a linked controller does its new job only", m.getNumEvents() == 1);
        juce::MemoryBlock s; p->getStateInformation(s); auto fresh = make(); check("a new instance starts with the player's links", fresh->learned.engine.linked(one) && fresh->learned.engine.count() == map.engine.count());
        file.deleteFile(); auto q = make(); check("without them it starts with none", q->learned.engine.count() == 0); q->setStateInformation(s.getData(), (int) s.getSize()); check("a song brings its links back", q->learned.engine.linked(one) && q->learned.engine.linked(two));
        if (pictures != juce::File()) {
            if (prepare) prepare(*q); std::unique_ptr<juce::AudioProcessorEditor> ed(q->createEditor()); auto* l = [&] { learn::Links* r = nullptr; const std::function<void(juce::Component&)> w = [&](juce::Component& c) { if (auto* x = dynamic_cast<learn::Links*>(&c)) r = x; for (auto* k : c.getChildren()) w(*k); }; w(*ed); return r; }();
            int last = -1; const auto shown = l->ids(); for (auto& id : shown) if (const int i = q->learned.find(id); i >= 0 && i != one && i != two && q->learned.at(i).param) { last = i; if (i > two + 6) break; }
            q->learned.engine.start(last); for (int i = 0; i < 3; ++i) l->tick(); const auto img = ed->createComponentSnapshot(ed->getLocalBounds()); auto f = pictures.getChildFile(S(plugin).replaceCharacter(' ', '-') + "-learn.png"); f.deleteFile(); juce::FileOutputStream out(f); juce::PNGImageFormat().writeImageToStream(img, out);
        }
    }
    file.deleteFile(); if (had) file.replaceWithText(old); return bad;
}
