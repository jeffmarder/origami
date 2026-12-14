// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Quick tiles: are left and right halves resized together, and is the split shared by
// every quick-tiled window on the desktop? Expects windows titled A, B, C, D.
const find = t => workspace.windowList().find(w => w.caption === t);
const [a, b, c, d] = ["A", "B", "C", "D"].map(find);
const g = w => [w.x, w.y, w.width, w.height].join(",");
const steps = [];
const later = f => steps.push(f);
const timer = new QTimer(); timer.interval = 300;
timer.timeout.connect(() => { const f = steps.shift(); if (f) { try { f(); } catch (e) { print("ERROR", e); } } else timer.stop(); });
for (const w of [a, b]) w.quickTileModeChanged.connect(() => print("  signal quickTileModeChanged", w.caption));
for (const w of [a, b]) w.tileChanged.connect(() => print("  signal tileChanged", w.caption, w.tile));
const quick = (w, slot) => { workspace.activeWindow = w; workspace[slot](); };
later(() => quick(a, "slotWindowQuickTileLeft"));
later(() => quick(b, "slotWindowQuickTileRight"));
later(() => quick(c, "slotWindowQuickTileLeft"));
later(() => quick(d, "slotWindowQuickTileRight"));
later(() => { print("A", g(a), "B", g(b), "C", g(c), "D", g(d)); print("A.tile === C.tile", a.tile === c.tile, "A.tile === B.tile", a.tile === b.tile); });
later(() => { print("resize A's tile by +200 on the right edge"); a.tile.resizeByPixels(200, 4); });
later(() => { print("A", g(a), "B", g(b), "C", g(c), "D", g(d)); });
later(() => { print("maximize A, then restore"); a.setMaximize(true, true); });
later(() => { print("A", g(a), "tile", a.tile); a.setMaximize(false, false); });
later(() => { print("A", g(a), "tile", a.tile); });
later(() => { print("close-like test: untile B by setting tile null"); b.tile = null; });
later(() => { print("A", g(a), "B", g(b), "B.tile", b.tile); });
timer.start();
