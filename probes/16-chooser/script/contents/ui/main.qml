// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import QtQuick
import org.kde.kwin
import "../code/shared.mjs" as Shared
Item {
    Timer { interval: 3500; running: true; onTriggered: {
        const ws = Workspace.stackingOrder.filter(w => w.normalWindow && w.pid !== -1);
        console.log("chooser probe script: chooser registered:", Shared.registry.chooser !== null);
        if (Shared.registry.chooser) {
            Shared.registry.chooser.show({ candidates: ws, pick: w => console.log("chooser probe script: picked", w.caption) });
        }
    } }
}
