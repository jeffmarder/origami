// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import QtQuick
import org.kde.kwin
import "../code/shared.mjs" as Shared
Item {
    Timer { interval: 2500; running: true; onTriggered: {
        const ws = Workspace.stackingOrder.filter(w => w.normalWindow && w.pid !== -1);
        const a = ws.find(w => w.caption === "A"), b = ws.find(w => w.caption === "B");
        Shared.registry.note = "set by the script";
        Shared.registry.partners[String(a.internalId)] = b;
        b.skipSwitcher = true;
        console.log("probe script: registered A->B, B.skipSwitcher =", b.skipSwitcher);
    } }
}
