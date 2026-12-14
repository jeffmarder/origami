// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Interactive move and resize: which signals fire, and can a script tell its own
// geometry changes from the user's? Expects a window titled A.
// Without input injection only the start and the cancel can be exercised here.
const a = workspace.windowList().find(w => w.caption === "A");
const g = w => [w.x, w.y, w.width, w.height].join(",");
const steps = [];
const later = f => steps.push(f);
const timer = new QTimer(); timer.interval = 300;
timer.timeout.connect(() => { const f = steps.shift(); if (f) { try { f(); } catch (e) { print("ERROR", e); } } else timer.stop(); });
for (const s of ["interactiveMoveResizeStarted", "interactiveMoveResizeStepped", "interactiveMoveResizeFinished", "moveResizedChanged"])
    a[s].connect((...args) => print("  signal", s, JSON.stringify(args), "move=" + a.move, "resize=" + a.resize));
a.frameGeometryChanged.connect(() => print("  signal frameGeometryChanged", g(a), "move=" + a.move, "resize=" + a.resize));
later(() => { print("script sets geometry"); a.frameGeometry = { x: 10, y: 10, width: 700, height: 500 }; });
later(() => { print("slotWindowMove (keyboard move mode)"); workspace.activeWindow = a; workspace.slotWindowMove(); });
later(() => { print("in move mode: move=" + a.move, "resize=" + a.resize); print("script sets geometry during move"); a.frameGeometry = { x: 50, y: 50, width: 700, height: 500 }; });
later(() => { print("geo", g(a), "move=" + a.move); print("slotWindowMove again"); workspace.slotWindowMove(); });
later(() => { print("move=" + a.move); print("slotWindowResize"); workspace.slotWindowResize(); });
later(() => { print("resize=" + a.resize); });
timer.start();
