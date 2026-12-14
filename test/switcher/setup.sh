#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs inside tools/sandbox before KWin starts: installs the script and the switcher
# layout into the sandbox's own data directory and turns both on.
set -e
kpackagetool6 --type=KWin/Script -i package >/dev/null
kpackagetool6 --type=KWin/WindowSwitcher -i switcher >/dev/null
kwriteconfig6 --file kwinrc --group Plugins --key origamiEnabled true
kwriteconfig6 --file kwinrc --group TabBox --key LayoutName origami
kwriteconfig6 --file kwinrc --group Script-origami --key pairSwitcher true
kwriteconfig6 --file kwinrc --group Script-origami --key focus false
