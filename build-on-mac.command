#!/bin/bash
# Double-click to build the Mac installer on your own Mac. Needs Xcode's command line tools and CMake.
set -e
cd "$(dirname "$0")"
xcode-select -p >/dev/null 2>&1 || { xcode-select --install; echo "Install Apple's tools, then run this again."; exit 1; }
command -v cmake >/dev/null || { echo "CMake is missing. Get it from cmake.org or run: brew install cmake"; exit 1; }
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release --target Staircase_VST3 Staircase_AU -j
bash installer/make-mac.sh
open out
