// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Put two windows side by side by setting frame geometry, and watch what comes back.
// Expects windows titled A (no minimum size) and B (minimum width 1200).
const find = t => workspace.windowList().find(w => w.caption === t);
const a = find("A"), b = find("B");
const area = workspace.clientArea(KWin.MaximizeArea, a);
const g = w => [w.x, w.y, w.width, w.height].join(",");
for (const w of [a, b]) {
    w.frameGeometryChanged.connect(old => print("changed", w.caption, g(w),
        "move=" + w.move, "resize=" + w.resize));
}
print("area", JSON.stringify(area), "before A", g(a), "B", g(b));
const half = Math.round(area.width / 2);
a.frameGeometry = { x: area.x, y: area.y, width: half, height: area.height };
b.frameGeometry = { x: area.x + half, y: area.y, width: area.width - half, height: area.height };
print("right after set: A", g(a), "B", g(b));
const t = new QTimer(); t.singleShot = true; t.interval = 500;
t.timeout.connect(() => print("after 500ms: A", g(a), "B", g(b)));
t.start();
