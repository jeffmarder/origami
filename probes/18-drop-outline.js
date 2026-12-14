// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Probe 18: can a script show where a dragged window would land?
//
// While window A is dragged, the half of window B under the pointer is outlined with
// workspace.showOutline(), the outline KWin itself uses for quick tiling. Printed: what
// the script sees at each step, and whether the window under the pointer can be found
// from the stacking order.
//
// Seen in the sandbox on KWin 6.7.6, dragging A (floating) over B (maximized):
// - a step signal about every 5 pixels of pointer travel, 205 for the whole drag;
//   workspace.cursorPos is current at each one, and at the end of the drag;
// - the window under the pointer is found from the stacking order;
// - no outline in a screenshot taken mid-drag. Not found out why: it may not be drawn
//   in the sandbox, or not be part of a screenshot. A drop target is therefore better
//   drawn as a window of the script's own, which is known to show (probes/17).
const a = workspace.windowList().find(w => w.caption === "A");
function under(pos) {
    const order = workspace.stackingOrder;
    for (let i = order.length - 1; i >= 0; i--) {
        const w = order[i];
        if (w === a || !w.normalWindow || w.pid === -1 || w.minimized) continue;
        const g = w.frameGeometry;
        if (pos.x >= g.x && pos.x < g.x + g.width && pos.y >= g.y && pos.y < g.y + g.height) return w;
    }
    return null;
}
let steps = 0;
a.interactiveMoveResizeStepped.connect(() => {
    const pos = workspace.cursorPos;
    const target = under(pos);
    steps++;
    if (!target) { workspace.hideOutline(); return; }
    const g = target.frameGeometry;
    const left = pos.x < g.x + g.width / 2;
    workspace.showOutline(left ? g.x : g.x + g.width / 2, g.y, g.width / 2, g.height);
    if (steps % 10 === 0) print("step", steps, "cursor", pos.x, pos.y, "over", target.caption, left ? "left" : "right", "move", a.move);
});
a.interactiveMoveResizeFinished.connect(() => { workspace.hideOutline(); print("finished after", steps, "steps; cursor", workspace.cursorPos.x, workspace.cursorPos.y); });
print("ready");
