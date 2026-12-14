#!/bin/sh
# SPDX-FileCopyrightText: 2026 Jeff Marder
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs inside tools/sandbox before KWin starts: installs the script and the switcher
# layout and the chooser effect into the sandbox's own data directory and turns them on.
# The chooser setting starts off; chooser.test.mjs turns it on for itself.
set -e
kpackagetool6 --type=KWin/Script -i package >/dev/null
kpackagetool6 --type=KWin/WindowSwitcher -i switcher >/dev/null
kpackagetool6 --type=KWin/Effect -i chooser >/dev/null
kwriteconfig6 --file kwinrc --group Plugins --key origamiEnabled true
kwriteconfig6 --file kwinrc --group Plugins --key origamichooserEnabled true
kwriteconfig6 --file kwinrc --group TabBox --key LayoutName origami
kwriteconfig6 --file kwinrc --group Script-origami --key pairSwitcher true
kwriteconfig6 --file kwinrc --group Script-origami --key focus false
kwriteconfig6 --file kwinrc --group Script-origami --key pairChooser false
