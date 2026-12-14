// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Which windows exist, and which properties tell ordinary application windows apart?
for (const w of workspace.windowList()) {
    const flags = ["normalWindow", "dialog", "utility", "dock", "desktopWindow", "splash",
        "popupWindow", "specialWindow", "transient", "modal", "managed", "moveable",
        "resizeable", "maximizable", "skipTaskbar", "skipSwitcher"].filter(f => w[f]);
    print(JSON.stringify({
        cls: w.resourceClass, desktopFile: w.desktopFileName, caption: w.caption,
        type: w.windowType, layer: w.layer, id: String(w.internalId), pid: w.pid,
        geo: [w.x, w.y, w.width, w.height],
        min: [w.minSize.width, w.minSize.height], max: [w.maxSize.width, w.maxSize.height],
        transientFor: w.transientFor ? w.transientFor.caption : null,
    }), flags.join(","));
}
const s = workspace.activeScreen, d = workspace.currentDesktop;
print("screens", workspace.screens.map(o => o.name + " " + JSON.stringify(o.geometry)).join("; "));
for (const [n, v] of Object.entries(KWin).filter(([n]) => /Area$/.test(n)))
    print(n, v, JSON.stringify(workspace.clientArea(v, s, d)));
