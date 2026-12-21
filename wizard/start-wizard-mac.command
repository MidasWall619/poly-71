#!/bin/sh
# Double-click to start. It asks for your Mac password, which writing a drive needs.
cd "$(dirname "$0")" || exit 1
echo "Your Mac password is needed to write a drive. Nothing is typed on screen while you type it."
exec sudo /usr/bin/python3 wizard.py
