cmake_minimum_required(VERSION 3.22)
set(CMAKE_OSX_DEPLOYMENT_TARGET "10.13" CACHE STRING "")
if(APPLE AND NOT CMAKE_OSX_ARCHITECTURES)
  set(CMAKE_OSX_ARCHITECTURES "arm64;x86_64" CACHE STRING "")
endif()
project(GLORP VERSION 0.1.0 LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(JUCE_DIR_LOCAL)
  add_subdirectory(${JUCE_DIR_LOCAL} JUCE)
else()
  include(FetchContent)
  FetchContent_Declare(JUCE GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 8.0.15 GIT_SHALLOW ON)
  FetchContent_MakeAvailable(JUCE)
endif()
set(FORMATS VST3)
if(APPLE)
  list(APPEND FORMATS AU)
endif()
# Never change the two codes or the bundle id once songs use the plugin: Live finds it by them.
juce_add_plugin(GLORP PRODUCT_NAME "GLORP" COMPANY_NAME "MidasWall" BUNDLE_ID "com.midaswall.glorp"
  PLUGIN_MANUFACTURER_CODE Mdsw PLUGIN_CODE Glrp FORMATS ${FORMATS}
  IS_SYNTH TRUE NEEDS_MIDI_INPUT TRUE NEEDS_MIDI_OUTPUT FALSE VST3_CATEGORIES Instrument Synth
  AU_MAIN_TYPE kAudioUnitType_MusicDevice COPY_PLUGIN_AFTER_BUILD FALSE VST3_AUTO_MANIFEST FALSE)
juce_add_binary_data(GlorpAssets SOURCES assets/Chango.ttf assets/GlorpText.ttf assets/demo.flac assets/presets.json)
target_sources(GLORP PRIVATE Source/Processor.cpp Source/Editor.cpp)
target_compile_definitions(GLORP PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0 JUCE_USE_MP3AUDIOFORMAT=1)
target_link_libraries(GLORP PRIVATE GlorpAssets juce::juce_audio_utils
  PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_lto_flags)
