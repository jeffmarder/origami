// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// What does a script see when the work area changes because a panel appears or goes?
// Expects windows A (left half) and M (maximized); a panel is started and stopped by the
// shell side while this runs.
const find = t => workspace.windowList().find(w => w.caption === t);
const a = find("A"), m = find("M");
const g = w => [w.x, w.y, w.width, w.height].join(",");
const area = () => { const r = workspace.clientArea(KWin.MaximizeArea, a); return [r.x, r.y, r.width, r.height].join(","); };
a.frameGeometry = { x: 0, y: 0, width: 960, height: 1080 };
m.setMaximize(true, true);
print("start area", area());
for (const w of [a, m]) w.frameGeometryChanged.connect(() => print("  signal frameGeometryChanged", w.caption, g(w), "| area now", area()));
workspace.windowAdded.connect(w => {
    print("  signal windowAdded", w.caption, "dock=" + w.dock, "normal=" + w.normalWindow, "special=" + w.specialWindow, "layer=" + w.layer, g(w), "| area now", area());
    w.frameGeometryChanged.connect(() => print("  signal dock frameGeometryChanged", g(w), "| area now", area()));
});
workspace.windowRemoved.connect(w => print("  signal windowRemoved", w.caption, "dock=" + w.dock, "| area now", area()));
for (const s of ["virtualScreenGeometryChanged", "virtualScreenSizeChanged", "screensChanged", "screenOrderChanged"])
    workspace[s].connect(() => print("  signal workspace." + s, "| screens", workspace.screens.map(o => o.name + " " + o.geometry.width + "x" + o.geometry.height).join(", ")));
for (const w of [a, m]) w.outputChanged.connect(() => print("  signal outputChanged", w.caption, w.output.name, g(w)));
const t = new QTimer(); t.interval = 500;
t.timeout.connect(() => print("tick: area", area(), "A", g(a), "M", g(m), "on", a.output.name));
t.start();
