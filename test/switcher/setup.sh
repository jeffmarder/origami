#!/bin/sh
# SPDX-FileCopyrightText: 2026 Jeff Marder
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs inside tools/sandbox before KWin starts: installs everything into the sandbox's
# own data directory the way a user would, with install.sh. The chooser is turned off
# because chooser.test.mjs turns it on for itself.
set -e
./install.sh >/dev/null
kwriteconfig6 --file kwinrc --group Script-origami --key pairChooser false
