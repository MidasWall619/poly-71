// The plugin in a pretend host: MIDI learn on every control of the panel. Give a folder to get a picture.
#include "plugin/PluginProcessor.h"
#include "plugin/PluginEditor.h"
#include "LearnChecks.h"

int main(int argc, char** argv) {
    juce::ScopedJuceInitialiser_GUI gui;
    const int bad = learnChecks<VocProcessor>(VOC_RACK ? "Chorale 350" : "Chorale 330", argc > 1 ? juce::File(juce::String(argv[1])) : juce::File());
    std::printf(bad ? "%d FAILED\n" : "all checks passed\n", bad); return bad;
}
