// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Maximize and fullscreen: what changes, what is signalled, what is restored?
// Expects a window titled A.
const a = workspace.windowList().find(w => w.caption === "A");
const g = w => [w.x, w.y, w.width, w.height].join(",");
const state = () => `geo=${g(a)} maximizeMode=${a.maximizeMode} fullScreen=${a.fullScreen} tile=${a.tile}`;
a.maximizedAboutToChange.connect(m => print("  signal maximizedAboutToChange", m));
a.maximizedChanged.connect(() => print("  signal maximizedChanged", a.maximizeMode));
a.fullScreenChanged.connect(() => print("  signal fullScreenChanged", a.fullScreen));
a.frameGeometryChanged.connect(() => print("  signal frameGeometryChanged", g(a)));
const steps = [];
const later = f => steps.push(f);
const t = new QTimer(); t.interval = 300;
t.timeout.connect(() => { const f = steps.shift(); if (f) f(); else t.stop(); });
const area = workspace.clientArea(KWin.MaximizeArea, a);
print("MaximizeArea", KWin.MaximizeArea, "FullScreenArea", KWin.FullScreenArea, "PlacementArea", KWin.PlacementArea);
later(() => { print("set left half"); a.frameGeometry = { x: 0, y: 0, width: area.width / 2, height: area.height }; });
later(() => { print(state()); print("setMaximize(true, true)"); a.setMaximize(true, true); });
later(() => { print(state()); print("setMaximize(false, false)"); a.setMaximize(false, false); });
later(() => { print(state()); print("fullScreen = true"); a.fullScreen = true; });
later(() => { print(state()); print("fullScreen = false"); a.fullScreen = false; });
later(() => { print(state()); print("slotWindowMaximize on active"); workspace.activeWindow = a; workspace.slotWindowMaximize(); });
later(() => { print(state()); print("slotWindowMaximize again"); workspace.slotWindowMaximize(); });
later(() => { print(state()); print("minimized = true"); a.minimized = true; });
later(() => { print("minimized", a.minimized, "active", workspace.activeWindow && workspace.activeWindow.caption); a.minimized = false; });
later(() => print(state()));
t.start();
