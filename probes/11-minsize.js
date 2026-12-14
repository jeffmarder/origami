// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// What happens when a script asks for less than a window's minimum size?
// Expects a window titled B with minimum size 1200x300.
const b = workspace.windowList().find(w => w.caption === "B");
const r = q => [q.x, q.y, q.width, q.height].join(",");
print("minSize", b.minSize.width, b.minSize.height, "frame", r(b.frameGeometry), "client", r(b.clientGeometry));
b.frameGeometry = { x: 0, y: 0, width: 600, height: 200 };
const t = new QTimer(); t.singleShot = true; t.interval = 600;
t.timeout.connect(() => print("asked for 600x200: frame", r(b.frameGeometry), "client", r(b.clientGeometry), "buffer", r(b.bufferGeometry)));
t.start();
