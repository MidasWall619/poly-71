#!/bin/sh
cd "$(dirname "$0")" || exit 1
exec sudo python3 wizard.py
