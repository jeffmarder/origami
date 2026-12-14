// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Can a script choose the geometry a window returns to when it is un-maximized?
// Expects windows titled A and B.
const find = t => workspace.windowList().find(w => w.caption === t);
const a = find("A"), b = find("B");
const g = w => [w.x, w.y, w.width, w.height].join(",");
const steps = [];
const later = f => steps.push(f);
const timer = new QTimer(); timer.interval = 300;
timer.timeout.connect(() => { const f = steps.shift(); if (f) { try { f(); } catch (e) { print("ERROR", e); } } else timer.stop(); });
later(() => { a.frameGeometry = { x: 0, y: 0, width: 960, height: 1080 }; b.frameGeometry = { x: 960, y: 0, width: 960, height: 1080 }; });
later(() => { print("A: set 100,100,500,400 and maximize in the same turn");
    a.frameGeometry = { x: 100, y: 100, width: 500, height: 400 }; a.setMaximize(true, true); print("  at once:", g(a)); });
later(() => { print("  A maximized:", g(a), a.maximizeMode); a.setMaximize(false, false); });
later(() => { print("  A restored to:", g(a)); });
later(() => { print("B: maximize, then un-maximize and read geometry in the same turn");
    b.setMaximize(true, true); });
later(() => { b.setMaximize(false, false); print("  at once:", g(b), b.maximizeMode); });
later(() => { print("  later:", g(b)); });
timer.start();
