#!/bin/sh
# SPDX-FileCopyrightText: 2026 Jeff Marder
# SPDX-License-Identifier: GPL-2.0-or-later
# Runs inside tools/sandbox before KWin starts: installs everything into the sandbox's
# own data directory the way a user would, with install.sh. Focus is turned off because
# the tests place windows by hand, and the chooser because chooser.test.mjs turns it on
# for itself.
set -e
./install.sh >/dev/null
kwriteconfig6 --file kwinrc --group Script-origami --key focus false
kwriteconfig6 --file kwinrc --group Script-origami --key pairChooser false
