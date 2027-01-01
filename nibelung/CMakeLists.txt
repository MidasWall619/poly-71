cmake_minimum_required(VERSION 3.22)
project(Nibelung VERSION 0.3.1)   # the plugin is called Burgundjans; Nibelung was its first name, and lives on in this folder, the targets and the code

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
  PRODUCT_NAME "Burgundjans"          # plain letters: Ableton Live shows a blank for a name in runes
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
