cmake_minimum_required(VERSION 3.22)
project(Goom VERSION 0.1.0)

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
  FetchContent_Declare(JUCE
    GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
    GIT_TAG 8.0.10
    GIT_SHALLOW TRUE)
  FetchContent_MakeAvailable(JUCE)
endif()

option(QUICK "Skip link-time optimisation while developing" OFF)

set(FORMATS VST3 Standalone)
if(APPLE)
  list(APPEND FORMATS AU)
endif()

juce_add_plugin(PolyEmu
  COMPANY_NAME "PolyEmu"
  PLUGIN_MANUFACTURER_CODE Plem
  PLUGIN_CODE Pm71
  PRODUCT_NAME "Goom"
  IS_SYNTH TRUE
  NEEDS_MIDI_INPUT TRUE
  NEEDS_MIDI_OUTPUT FALSE
  IS_MIDI_EFFECT FALSE
  EDITOR_WANTS_KEYBOARD_FOCUS FALSE
  COPY_PLUGIN_AFTER_BUILD FALSE
  VST3_CATEGORIES Instrument Synth
  AU_MAIN_TYPE kAudioUnitType_MusicDevice
  FORMATS ${FORMATS})

target_sources(PolyEmu PRIVATE
  src/plugin/PluginProcessor.cpp
  src/plugin/PluginEditor.cpp)

target_include_directories(PolyEmu PRIVATE src ../common)

target_compile_definitions(PolyEmu PUBLIC
  JUCE_WEB_BROWSER=0
  JUCE_USE_CURL=0
  JUCE_VST3_CAN_REPLACE_VST2=0
  JUCE_DISPLAY_SPLASH_SCREEN=0)

target_link_libraries(PolyEmu
  PRIVATE juce::juce_audio_utils juce::juce_dsp
  PUBLIC juce::juce_recommended_config_flags $<$<NOT:$<BOOL:${QUICK}>>:juce::juce_recommended_lto_flags> juce::juce_recommended_warning_flags)

# Offline DSP render test (no JUCE)
add_executable(render_test test/render.cpp)
target_include_directories(render_test PRIVATE src)

# The plugin itself, driven by a pretend host.
juce_add_console_app(hosttest)
target_sources(hosttest PRIVATE test/host.cpp)
target_include_directories(hosttest PRIVATE src ../common)
target_link_libraries(hosttest PRIVATE PolyEmu juce::juce_audio_utils)
if(MSVC)
  target_compile_options(hosttest PRIVATE /utf-8)
endif()
