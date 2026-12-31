#pragma once
#include <juce_audio_formats/juce_audio_formats.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include "dsp/Blend.h"
#include "dsp/Engine.h"
#include "dsp/Formats.h"
#include "MidiLearn.h"

// Every fader has one number: the voice's values first, then the image room's, then the player's own (kept when the voice changes).
enum : int { kImageAt = kg::kTotal, kOwnAt = kImageAt + kg::kImage };
enum Own { Master = kOwnAt, Tune, Polyphony, HoldPicture, FxOn, BlendOn, BlendHow, StickX, StickY, MoveKind, MoveAmount, MoveSpeed, MoveSync, MoveEach, LevelA, LevelB, LevelC, LevelD, BlendHold, kFaders };
enum { kStick = 1000 };                                            // the stick's faders run from -1000 to 1000, for precise moves
constexpr int kDrumAt = 100000;                                    // + key * kg::kDrum + field; the drum map is saved with the song but not automated

constexpr int kActAt = 200000, kPatchAt = 300000;                  // buttons and kept patches, for MIDI learn
enum Act { ActVoiceBack, ActVoiceNext, ActPatchBack, ActPatchNext, ActRecord, ActCentre, ActGrowFour, ActMelt, ActGrow, ActGrowTwo, ActAgain, ActKeepSound, ActKeepBlend, ActSwap, ActGrowA, ActShowA = ActGrowA + 4, ActRoom = ActShowA + 4, ActElement = ActRoom + 9, ActFilter = ActElement + 4, kActs = ActFilter + kg::kFilters };

class KagamiProcessor : public juce::AudioProcessor, private juce::AsyncUpdater {
public:
    void takeWaiting() { handleUpdateNowIfNeeded(); }   // for the tests: do now what is queued for the message thread
    KagamiProcessor(); ~KagamiProcessor() override { cancelPendingUpdate(); }
    void prepareToPlay(double, int) override; void releaseResources() override {}
    bool isBusesLayoutSupported(const BusesLayout& l) const override { return l.getMainOutputChannelSet() == juce::AudioChannelSet::stereo() && (l.outputBuses.size() < 2 || l.outputBuses[1].isDisabled() || l.outputBuses[1] == juce::AudioChannelSet::stereo()); }
    void processBlock(juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    juce::AudioProcessorEditor* createEditor() override; bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "Kagami"; }
    bool acceptsMidi() const override { return true; } bool producesMidi() const override { return false; } double getTailLengthSeconds() const override { return 10; }
    int getNumPrograms() override { return (int) kg::programs().size(); } int getCurrentProgram() override { return program; } void setCurrentProgram(int) override;
    const juce::String getProgramName(int i) override { return juce::isPositiveAndBelow(i, getNumPrograms()) ? juce::String(kg::programs()[(size_t) i].name) : juce::String(); } void changeProgramName(int, const juce::String&) override {}
    void getStateInformation(juce::MemoryBlock&) override; void setStateInformation(const void*, int) override;

    // ---- faders ----
    static const kg::Def& def(int i); int get(int i) const; void set(int i, int v); void drag(int i, int v); void gesture(int i, bool begin); juce::String text(int i, int v) const; juce::String label(int i) const; juce::String fullName(int i) const;
    void pickFx(int typeFader, int type);                          // a new effect type starts from good values
    juce::RangedAudioParameter* param(int i) const { return i < kFaders ? params[(size_t) i] : nullptr; }
    int element = 0;                                               // the element the panel shows

    // ---- voices ----
    int total() const { return getNumProgramsConst() + (int) mine.size(); } int chosen() const { return own >= 0 ? getNumProgramsConst() + own : program; } void choose(int i); const kg::Program& at(int i) const { const int n = getNumProgramsConst(); return i < n ? kg::programs()[(size_t) i] : mine[(size_t) (i - n)]; } int getNumProgramsConst() const { return (int) kg::programs().size(); }
    juce::String voiceName() const { return name; } void rename(const juce::String& n) { name = n.substring(0, 10); } kg::Program current() const; bool saveVoice(const juce::File&) const;
    // ---- files: the message to show, and whether it worked ----
    struct Report { bool ok; juce::String text; }; Report load(const juce::Array<juce::File>&, int pictureSide = 0); Report loadPicture(const juce::File&, int side); Report loadSamples(const juce::Array<juce::File>&); Report loadData(const juce::File&);
    const kg::Bank& waves() const { return *bank; } int nextFree() const; void clearWaves(bool card);

    // ---- pictures ----
    kg::PicturePtr picture(int side) const { return pics[side]; } void setPicture(int side, kg::PicturePtr p); void growVoice(int side, int variation, bool two); const std::vector<kg::PathPoint>& path() const { return drawn; } void setPath(std::vector<kg::PathPoint>); int grown = 0;

    // ---- four sounds around the stick. The faders always belong to one of them, the chosen corner ----
    int corner() const { return sel; } bool there(int k) const { return k == sel || cor[(size_t) k] != nullptr; } kg::SoundPtr sound(int k) const; void chooseCorner(int k); void putSound(int k, const kg::Sound&); void clearCorner(int k); void growCorner(int k); void growFour(int side); void startBlend(bool on); void meltDown(); void adopt(const kg::Sound&); kg::Sound capture() const;
    const std::vector<kg::StickPoint>& move() const { return moves; } void moveStick(float x, float y); bool recording() const { return taking; } void record(bool on); void takeStick(); float moveSeconds = 2; void stickNow(float& x, float& y) const { x = liveX; y = liveY; } void setMove(std::vector<kg::StickPoint>, float seconds);

    // ---- buttons as numbers, and MIDI learn for all controls ----
    void act(int a); int patchTarget(const juce::File&); MidiLearn learn; int paintSide = 0, paintGrid = 16;   // the picture on the easel

    // ---- the patch shelf: files on the computer, so they are there in every song ----
    struct Kept { juce::File file; juce::String name; int sounds = 1; juce::Image thumb; }; static juce::File& shelfFolder(); const std::vector<Kept>& shelf(bool again = false); Report keep(const juce::String& name, bool whole); Report recall(const juce::File&, int intoCorner = -1); void discard(const juce::File&); juce::File lastKept;

    juce::AudioProcessorValueTreeState apvts; juce::MidiKeyboardState keys; std::atomic<float> wheel { 0 }, bendNow { 0 }; std::atomic<bool> wheelMoved { false }, bendMoved { false };
    std::atomic<float> editorScale { 1.f }, meters[6] {}; std::atomic<int> voicesOn { 0 }, room { 0 }; std::array<std::atomic<float>, 2048> scope {}; std::atomic<int> scopeAt { 0 }; std::atomic<int> changes { 0 };
    kg::ImageEngine& image() { return rooms[(size_t) juce::jlimit(0, 3, sounding.load())]->im; } kg::Stick stick;
private:
    void handleAsyncUpdate() override; void readControls(); void midi(const juce::MidiMessage&); void apply(const kg::Program&); void applyScene(int); void hand(); void rebuildBankBlob(); static juce::MemoryBlock squeeze(const juce::MemoryBlock&); static juce::MemoryBlock unsqueeze(const juce::MemoryBlock&);
    struct Room { kg::Engine e; kg::ImageEngine im; }; std::array<std::unique_ptr<Room>, 4> rooms; std::atomic<int> sounding { 0 }; std::array<juce::RangedAudioParameter*, (size_t) kFaders> params {}; std::array<std::atomic<float>*, (size_t) kFaders> raw {};
    int program = 0, own = -1; juce::String name; std::vector<kg::Program> mine; kg::DrumKit drums {}; std::shared_ptr<kg::Bank> bank = std::make_shared<kg::Bank>(); kg::PicturePtr pics[2]; std::vector<kg::PathPoint> drawn; std::array<std::array<float, 128>, 2> tunings {}; juce::MemoryBlock bankBlob; mutable juce::CriticalSection files;
    struct Hand { std::shared_ptr<const kg::Bank> bank; kg::PicturePtr a, b; std::vector<kg::PathPoint> path; kg::DrumKit drums {}; std::array<std::array<float, 128>, 2> tunings {}; std::array<kg::SoundPtr, 4> cor; int sel = 0; bool live = true; std::vector<kg::StickPoint> moves; float seconds = 2; }; Hand now; Hand waiting; bool fresh = false; juce::SpinLock handover; juce::MemoryBlock dump; std::atomic<bool> dumped { false }; std::atomic<int> wanted { -1 };
    void prepareLearning(); juce::StringArray linkedPatches; int patchAt = -1; void take(); int place(); void sound(float* const*, int n, bool two); juce::String pictureText(const kg::PicturePtr&) const; std::unique_ptr<juce::XmlElement> toXml(const kg::Sound&) const; static kg::Sound fromXml(const juce::XmlElement&);
    std::array<kg::SoundPtr, 4> cor; int sel = 0; bool settling = false, wasOn = false, taking = false, waitingForStick = false; double takeStart = 0; std::vector<kg::StickPoint> moves; std::atomic<float> liveX { 0 }, liveY { 0 }; float lastX = 0, lastY = 0; std::atomic<bool> stickCame { false }; int heavy = -1, nextHeavy = -1; float duck = 1; kg::Sound liveSound; juce::AudioBuffer<float> mix; std::vector<Kept> kept; bool looked = false; int seed = 0; mutable std::vector<std::pair<kg::PicturePtr, juce::String>> coded;
    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR(KagamiProcessor)
};
