#!/bin/sh
# SPDX-FileCopyrightText: 2026 Jeff Marder
# SPDX-License-Identifier: GPL-2.0-or-later
# Install Origami for the current user and turn it on: the script, the chooser and the
# window switcher layout. Nothing needs root. Run it again to update.
#
#   ./install.sh            install or update, and turn on
#   ./install.sh --remove   turn off and remove
set -e
cd "$(dirname "$0")"

reconfigure() {
    # Fails when KWin is not running, which is fine: it reads the settings when it starts.
    qdbus6 org.kde.KWin /KWin reconfigure >/dev/null 2>&1 || true
}

if [ "${1:-}" = "--remove" ]; then
    kwriteconfig6 --file kwinrc --group Plugins --key origamiEnabled false
    kwriteconfig6 --file kwinrc --group Plugins --key origamichooserEnabled false
    if [ "$(kreadconfig6 --file kwinrc --group TabBox --key LayoutName)" = origami ]; then
        kwriteconfig6 --file kwinrc --group TabBox --key LayoutName --delete
    fi
    reconfigure
    kpackagetool6 --type=KWin/Script -r origami >/dev/null 2>&1 || true
    kpackagetool6 --type=KWin/Effect -r origamichooser >/dev/null 2>&1 || true
    kpackagetool6 --type=KWin/WindowSwitcher -r origami >/dev/null 2>&1 || true
    echo "Origami is removed. Its shortcuts and settings in kwinrc are left as they are."
    exit 0
fi

put() { # type, folder
    kpackagetool6 --type="$1" -i "$2" >/dev/null 2>&1 || kpackagetool6 --type="$1" -u "$2" >/dev/null
}
put KWin/Script package
put KWin/Effect chooser
put KWin/WindowSwitcher switcher

kwriteconfig6 --file kwinrc --group Plugins --key origamiEnabled true
kwriteconfig6 --file kwinrc --group Plugins --key origamichooserEnabled true
before=$(kreadconfig6 --file kwinrc --group TabBox --key LayoutName)
kwriteconfig6 --file kwinrc --group TabBox --key LayoutName origami
reconfigure

echo "Origami is installed and turned on."
if [ -n "$before" ] && [ "$before" != origami ]; then
    echo "The Alt+Tab layout was '$before' and is now 'origami'."
fi
echo "If nothing happens within 20 seconds, log out and in again, or run this once more."
