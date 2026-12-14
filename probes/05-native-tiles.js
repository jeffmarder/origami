// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Native custom tiles: can a script build a pair from them, and can two pairs with
// different ratios live on one desktop? Expects windows titled A, B, C, D.
const find = t => workspace.windowList().find(w => w.caption === t);
const [a, b, c, d] = ["A", "B", "C", "D"].map(find);
const g = w => [w.x, w.y, w.width, w.height].join(",");
const out = workspace.activeScreen, desk = workspace.currentDesktop;
const root = workspace.rootTile(out, desk);
const rel = t => { const r = t.relativeGeometry; return [r.x, r.y, r.width, r.height].map(v => v.toFixed(2)).join(","); };
const tree = (t, depth = 0) => {
    print("  ".repeat(depth + 1) + `tile ${rel(t)} layout=${t.isLayout} dir=${t.layoutDirection} windows=[${t.windows.map(w => w.caption)}]`);
    for (const k of t.tiles) tree(k, depth + 1);
};
const steps = [];
const later = f => steps.push(f);
const timer = new QTimer(); timer.interval = 300;
timer.timeout.connect(() => { const f = steps.shift(); if (f) { try { f(); } catch (e) { print("ERROR", e); } } else timer.stop(); });

print("default tree for this output and desktop:"); tree(root);
print("same root object as tilingForScreen().rootTile:", root === workspace.tilingForScreen(out).rootTile);
let left, right;
later(() => {
    // Remove the default layout and split the root in two.
    while (root.tiles.length) root.tiles[0].remove();
    const made = root.split(1);
    print("split(1) returned", made, "root now:"); tree(root);
    [left, right] = root.tiles;
    print("manage A left:", left.manage(a), "manage B right:", right.manage(b));
});
later(() => { print("A", g(a), "tile", a.tile === left, "| B", g(b), "tile", b.tile === right); });
later(() => { print("resizeByPixels(200, Qt.RightEdge = 4) on left tile"); left.resizeByPixels(200, 4); });
later(() => { print("A", g(a), "| B", g(b)); tree(root); });
later(() => { print("manage C and D into the same two tiles"); print(left.manage(c), right.manage(d)); });
later(() => { print("A", g(a), "B", g(b), "C", g(c), "D", g(d)); tree(root); });
later(() => { print("resize again by -400: do A/B and C/D move together?"); left.resizeByPixels(-400, 4); });
later(() => { print("A", g(a), "B", g(b), "C", g(c), "D", g(d)); });
later(() => { print("maximize A"); a.setMaximize(true, true); });
later(() => { print("A", g(a), "tile", a.tile, "left.windows", left.windows.map(w => w.caption)); a.setMaximize(false, false); });
later(() => { print("restored A", g(a), "tile is left:", a.tile === left); });
later(() => { print("script sets A.frameGeometry while tiled"); a.frameGeometry = { x: 100, y: 100, width: 500, height: 400 }; });
later(() => { print("A", g(a), "tile", a.tile, "left.windows", left.windows.map(w => w.caption)); });
later(() => { print("unmanage all"); for (const w of [a, b, c, d]) if (w.tile) w.tile.unmanage(w); });
later(() => { print("A", g(a), "B", g(b), "C", g(c), "D", g(d)); });
timer.start();
