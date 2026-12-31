cmake_minimum_required(VERSION 3.22)
project(Chorale VERSION 0.1.0)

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

function(add_vocoder target name code rack)
  if(rack)
    set(kind IS_SYNTH FALSE NEEDS_MIDI_INPUT TRUE VST3_CATEGORIES Fx AU_MAIN_TYPE kAudioUnitType_Effect)
  else()
    set(kind IS_SYNTH TRUE NEEDS_MIDI_INPUT TRUE VST3_CATEGORIES Instrument Synth AU_MAIN_TYPE kAudioUnitType_MusicDevice)
  endif()
  juce_add_plugin(${target}
    COMPANY_NAME "PolyEmu"
    BUNDLE_ID com.polyemu.${target}
    PLUGIN_MANUFACTURER_CODE Plem
    PLUGIN_CODE ${code}
    PRODUCT_NAME "${name}"
    MICROPHONE_PERMISSION_ENABLED TRUE
    MICROPHONE_PERMISSION_TEXT "The vocoder listens to your voice."
    COPY_PLUGIN_AFTER_BUILD FALSE
    ${kind}
    FORMATS ${FORMATS})
  target_sources(${target} PRIVATE src/plugin/PluginProcessor.cpp src/plugin/PluginEditor.cpp)
  target_include_directories(${target} PRIVATE src ../common)
  target_compile_definitions(${target} PUBLIC VOC_RACK=${rack}
    JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0 JUCE_DISPLAY_SPLASH_SCREEN=0)
  target_link_libraries(${target}
    PRIVATE juce::juce_audio_utils
    PUBLIC juce::juce_recommended_config_flags $<$<NOT:$<BOOL:${QUICK}>>:juce::juce_recommended_lto_flags> juce::juce_recommended_warning_flags)
endfunction()

add_vocoder(Chorale330 "Chorale 330" Ch33 0)
add_vocoder(Chorale350 "Chorale 350" Ch35 1)

# No JUCE needed: circuit measurements against the service notes, and offline renders.
add_executable(checks test/checks.cpp)
target_include_directories(checks PRIVATE src)
add_executable(render test/render.cpp)
target_include_directories(render PRIVATE src)

# The plugin itself, driven by a pretend host.
juce_add_console_app(hosttest330)
target_sources(hosttest330 PRIVATE test/host.cpp)
target_include_directories(hosttest330 PRIVATE src ../common)
target_link_libraries(hosttest330 PRIVATE Chorale330 juce::juce_audio_utils)
if(MSVC)
  target_compile_options(hosttest330 PRIVATE /utf-8)
endif()

juce_add_console_app(hosttest350)
target_sources(hosttest350 PRIVATE test/host.cpp)
target_include_directories(hosttest350 PRIVATE src ../common)
target_link_libraries(hosttest350 PRIVATE Chorale350 juce::juce_audio_utils)
if(MSVC)
  target_compile_options(hosttest350 PRIVATE /utf-8)
endif()
