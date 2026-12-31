cmake_minimum_required(VERSION 3.22)
project(QuadPhase VERSION 0.1.0)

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

juce_add_plugin(QuadPhase
  COMPANY_NAME "PolyEmu"
  BUNDLE_ID com.polyemu.QuadPhase
  PLUGIN_MANUFACTURER_CODE Plem
  PLUGIN_CODE Qdph
  PRODUCT_NAME "Quad-Phase"
  IS_SYNTH FALSE NEEDS_MIDI_INPUT TRUE
  VST3_CATEGORIES Fx Modulation
  AU_MAIN_TYPE kAudioUnitType_Effect
  MICROPHONE_PERMISSION_ENABLED TRUE
  MICROPHONE_PERMISSION_TEXT "Quad-Phase processes the sound coming into your computer."
  COPY_PLUGIN_AFTER_BUILD FALSE
  FORMATS ${FORMATS})
juce_add_binary_data(QuadPhaseFonts SOURCES fonts/Montserrat-SemiBold.ttf)
target_sources(QuadPhase PRIVATE src/plugin/PluginProcessor.cpp src/plugin/PluginEditor.cpp)
target_include_directories(QuadPhase PRIVATE src ../common)
if(MSVC)
  add_compile_options(/utf-8)
  target_compile_options(QuadPhase PRIVATE /utf-8)
endif()
target_compile_definitions(QuadPhase PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0 JUCE_DISPLAY_SPLASH_SCREEN=0)
target_link_libraries(QuadPhase
  PRIVATE juce::juce_audio_utils QuadPhaseFonts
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
target_link_libraries(hosttest PRIVATE QuadPhase juce::juce_audio_utils)
if(MSVC)
  target_compile_options(hosttest PRIVATE /utf-8)
endif()
