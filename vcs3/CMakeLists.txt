cmake_minimum_required(VERSION 3.22)
project(Deodar VERSION 0.1.0)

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

juce_add_plugin(Deodar
  COMPANY_NAME "PolyEmu"
  BUNDLE_ID com.polyemu.Deodar
  PLUGIN_MANUFACTURER_CODE Plem
  PLUGIN_CODE Deod
  PRODUCT_NAME "Deodar"
  IS_SYNTH TRUE NEEDS_MIDI_INPUT TRUE EDITOR_WANTS_KEYBOARD_FOCUS FALSE
  VST3_CATEGORIES Instrument Synth
  AU_MAIN_TYPE kAudioUnitType_MusicDevice
  COPY_PLUGIN_AFTER_BUILD FALSE
  FORMATS ${FORMATS})
juce_add_binary_data(DeodarFonts SOURCES fonts/Montserrat-SemiBold.ttf)
target_sources(Deodar PRIVATE src/plugin/PluginProcessor.cpp src/plugin/PluginEditor.cpp)
target_include_directories(Deodar PRIVATE src ../common)
if(MSVC)
  add_compile_options(/utf-8)
  target_compile_options(Deodar PRIVATE /utf-8)
endif()
target_compile_definitions(Deodar PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0 JUCE_DISPLAY_SPLASH_SCREEN=0)
target_link_libraries(Deodar
  PRIVATE juce::juce_audio_utils DeodarFonts
  PUBLIC juce::juce_recommended_config_flags $<$<NOT:$<BOOL:${QUICK}>>:juce::juce_recommended_lto_flags> juce::juce_recommended_warning_flags)

# No JUCE needed: circuit measurements and offline renders.
add_executable(checks test/checks.cpp)
target_include_directories(checks PRIVATE src)
add_executable(render test/render.cpp)
target_include_directories(render PRIVATE src)

# The plugin itself, driven by a pretend host: MIDI, saved state, and pictures of the panel.
juce_add_console_app(hosttest)
target_sources(hosttest PRIVATE test/host.cpp)
target_include_directories(hosttest PRIVATE src ../common)
target_link_libraries(hosttest PRIVATE Deodar juce::juce_audio_utils)
if(MSVC)
  target_compile_options(hosttest PRIVATE /utf-8)
endif()

# The four demo recordings (32-bit float, stereo, 48 kHz, no header)
add_executable(demos test/demos.cpp)
target_include_directories(demos PRIVATE src)
find_package(Threads)
if(Threads_FOUND)
  target_link_libraries(demos PRIVATE Threads::Threads)
endif()
