cmake_minimum_required(VERSION 3.22)
project(Nibelung VERSION 0.3.0)   # the plugin is called Burgundjans; Nibelung was its first name, and lives on in this folder, the targets and the code

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(APPLE)
  set(CMAKE_OSX_DEPLOYMENT_TARGET "10.13" CACHE STRING "" FORCE)
endif()

# JUCE: use a local checkout if given (-DJUCE_DIR=...), otherwise fetch it.
if(DEFINED JUCE_DIR)
  add_subdirectory(${JUCE_DIR} JUCE)
else()
  include(FetchContent)
  FetchContent_Declare(JUCE GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 8.0.10 GIT_SHALLOW TRUE)
  FetchContent_MakeAvailable(JUCE)
endif()

# JUCE takes the plugin's name for plain ASCII in two places; ours is in runes. Read it as the UTF-8 it is.
if(NOT DEFINED JUCE_DIR)
  set(JUCE_DIR ${juce_SOURCE_DIR})
endif()
function(mend file from to)
  file(READ "${file}" text)
  string(FIND "${text}" "nib_utf8" done)
  if(done EQUAL -1)
    string(FIND "${text}" "${from}" found)
    if(found EQUAL -1)
      message(FATAL_ERROR "${file} is not the JUCE this was written for")
    endif()
    string(REPLACE "${from}" "${to}" text "${text}")
    file(WRITE "${file}" "${text}")
  endif()
endfunction()
mend("${JUCE_DIR}/modules/juce_audio_plugin_client/VST3/juce_VST3ModuleInfo.h" "infoW.fromAscii (info2);" [[infoW.fromAscii (info2);
            auto nib_utf8 = [] (const char* in, Steinberg::char16* out, int room)
            {
                int n = 0;
                for (auto* s = reinterpret_cast<const unsigned char*> (in); *s != 0 && n < room - 1;)
                {
                    unsigned c = *s++;
                    if (c >= 0xe0) { c = (c & 15u) << 12 | (s[0] & 63u) << 6 | (s[1] & 63u); s += 2; }
                    else if (c >= 0xc0) { c = (c & 31u) << 6 | (s[0] & 63u); s += 1; }
                    out[n++] = (Steinberg::char16) c;
                }
                out[n] = 0;
            };
            nib_utf8 (info2.name, infoW.name, Steinberg::PClassInfo::kNameSize);]])
mend("${JUCE_DIR}/modules/juce_gui_basics/detail/juce_AccessibilityHelpers.h" "return JucePlugin_Name;" "return String::fromUTF8 (JucePlugin_Name); // nib_utf8")

# The name in runes, for the plugin list and the title bar. File names keep plain letters. Visual Studio gets it as byte codes, because it may garble anything else on its command line.
if(MSVC)
  set(RUNES "\\341\\233\\222\\341\\232\\242\\341\\232\\261\\341\\232\\267\\341\\232\\242\\341\\232\\276\\341\\233\\236\\341\\233\\203\\341\\232\\250\\341\\232\\276\\341\\233\\212")
else()
  set(RUNES "ᛒᚢᚱᚷᚢᚾᛞᛃᚨᚾᛊ")
endif()

option(QUICK "Skip link-time optimisation while developing" OFF)

set(FORMATS VST3 Standalone)
if(APPLE)
  list(APPEND FORMATS AU)
endif()

juce_add_plugin(Nibelung
  COMPANY_NAME "PolyEmu"
  BUNDLE_ID com.polyemu.Burgundjans
  PLUGIN_MANUFACTURER_CODE Plem
  PLUGIN_CODE Nibl          # never change: songs find the plugin by this, also those saved when it was called Nibelung
  PRODUCT_NAME "Burgundjans"
  PLUGIN_NAME "${RUNES}"
  IS_SYNTH FALSE NEEDS_MIDI_INPUT TRUE
  VST3_CATEGORIES Fx Modulation
  AU_MAIN_TYPE kAudioUnitType_Effect
  MICROPHONE_PERMISSION_ENABLED TRUE
  MICROPHONE_PERMISSION_TEXT "Burgundjans processes the sound coming into your computer."
  COPY_PLUGIN_AFTER_BUILD FALSE
  FORMATS ${FORMATS})
juce_add_binary_data(NibelungFonts SOURCES fonts/Montserrat-SemiBold.ttf)
target_sources(Nibelung PRIVATE src/plugin/PluginProcessor.cpp src/plugin/PluginEditor.cpp)
target_include_directories(Nibelung PRIVATE src ../common)
if(MSVC)
  add_compile_options(/utf-8)
  target_compile_options(Nibelung PRIVATE /utf-8)
endif()
target_compile_definitions(Nibelung PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0 JUCE_DISPLAY_SPLASH_SCREEN=0)
target_link_libraries(Nibelung
  PRIVATE juce::juce_audio_utils NibelungFonts
  PUBLIC juce::juce_recommended_config_flags $<$<NOT:$<BOOL:${QUICK}>>:juce::juce_recommended_lto_flags> juce::juce_recommended_warning_flags)

# No JUCE needed: circuit measurements and offline renders.
add_executable(checks test/checks.cpp)
target_include_directories(checks PRIVATE src)
add_executable(render test/render.cpp)
target_include_directories(render PRIVATE src)

# The plugin itself, driven by a pretend host: saved state, and pictures of the panel.
juce_add_console_app(hosttest)
target_sources(hosttest PRIVATE test/host.cpp)
target_include_directories(hosttest PRIVATE src ../common)
target_link_libraries(hosttest PRIVATE Nibelung juce::juce_audio_utils)
if(MSVC)
  target_compile_options(hosttest PRIVATE /utf-8)
endif()
