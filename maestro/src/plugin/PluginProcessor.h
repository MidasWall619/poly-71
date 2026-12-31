#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "dsp/Maestro.h"
#include "Learning.h"

struct Name { const char* ru; const char* en; };
// Rows as on the panel; columns 32' 16' 8' 4' 2'.
inline constexpr Name kTimbres[4][5] = {
    {{"КЛАВИНЕТ", "CLAVINET"}, {"ПИАНО 2", "PIANO 2"}, {"ПИАНО 1", "PIANO 1"}, {"ХАРПСИ 2", "HARPSI 2"}, {"ХАРПСИ 1", "HARPSI 1"}},
    {{"С. БАС", "STR. BASS"}, {"ВИОЛОНЧ.", "CELLO"}, {"АЛЬТ", "VIOLA"}, {"СКРИПКА 2", "VIOLIN 2"}, {"СКРИПКА 1", "VIOLIN 1"}},
    {{"ФАГОТ", "BASSOON"}, {"КЛАРНЕТ", "CLARINET"}, {"ГОБОЙ", "OBOE"}, {"ФЛЕЙТА", "FLUTE"}, {"ПИККОЛО", "PICCOLO"}},
    {{"ТУБА", "TUBA"}, {"ТРОМБОН", "TROMBONE"}, {"ТРУБА 3", "TRUMPET 3"}, {"ТРУБА 2", "TRUMPET 2"}, {"ТРУБА 1", "TRUMPET 1"}}};
inline constexpr double kBendRanges[5] = {3.3, 2, 5, 7, 12};
constexpr int kLowKey = 41, kKeys = 36;                    // F2 to E5, sounding as written at 16'

struct ModInfo { const char *id, *name, *knobName; float def; };
extern const ModInfo kModInfo[ms::kMods];                  // parameters "<id>_on" and "<id>_a", in the order of ms::Mod

class MaestroProcessor : public juce::AudioProcessor {
public:
    MaestroProcessor();
    void prepareToPlay(double, int) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout& l) const override { const auto o = l.getMainOutputChannelSet(); return o == juce::AudioChannelSet::mono() || o == juce::AudioChannelSet::stereo(); }
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "Dirizhor"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 5; }
    int getNumPrograms() override { return 20; }
    int getCurrentProgram() override { return (int)get("group") * 5 + (int)get("reg"); }
    void setCurrentProgram(int) override;
    const juce::String getProgramName(int i) override { return juce::isPositiveAndBelow(i, 20) ? juce::String::fromUTF8(kTimbres[i / 5][i % 5].en) : juce::String(); }
    void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override;
    void setStateInformation(const void*, int) override;

    float get(const char* id) const { return apvts.getRawParameterValue(id)->load(); }
    void setParam(const juce::String& id, float value);      // in the parameter's own units
    juce::AudioProcessorValueTreeState apvts;
    learn::Map learned{apvts};
    juce::MidiKeyboardState keys;                            // the on-screen keyboard, lit by incoming MIDI too
    std::atomic<float> uiBend{0}, uiStick{0};                // joystick on the panel
    std::atomic<float> shownBend{0}, shownStick{0};          // joystick including the wheels
    std::atomic<bool> english{false}, modsOpen{false};
    bool anyMod() const { for (auto* p : modOn) if (p->load() > .5f) return true; return false; }
    std::atomic<float> editorScale{1.f};
    std::array<std::atomic<float>*, ms::kMods> modOn{}, modAmount{};
private:
    void readControls();
    void midi(const juce::MidiMessage&);
    ms::Engine engine; double wheel = 0, mod = 0; bool pedal = false; std::array<bool, 128> sustained{};
    enum P { Tune, ChorusK, VibRate, VibDepth, Cutoff, Resonance, Decay, Volume, Speed, Start, KeyMode, Trem, Back, Dbl, GroupP, Reg, BendRange, kParams };
    std::array<std::atomic<float>*, kParams> raw{};
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(MaestroProcessor)
};
