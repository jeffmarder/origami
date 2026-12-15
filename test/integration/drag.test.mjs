// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Dragging a window onto another in a real KWin (the sandbox). The steps build on each
// other, so they run in order inside one test.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import * as kwin from "./kwin.mjs";

const LEFT = [0, 0, 960, 1080];
const RIGHT = [960, 0, 960, 1080];
const A = [100, 100, 900, 600];

after(async () => {
    kwin.closeAll();
    await kwin.unloadOrigami();
});

// The place the script offers, [x, y, width, height], or null.
async function offered() {
    const [line] = await kwin.evalInKWin(`
        const w = workspace.windowList().find(w => w.pid === -1 && w.caption === "origami-drop");
        print(JSON.stringify(w ? [w.x, w.y, w.width, w.height] : null));`);
    return JSON.parse(line);
}

// Take the window whose title bar is at (x, y) to (tx, ty); rest there if asked; drop.
const drag = (x, y, tx, ty, rest) => kwin.input("move", x, y, "down", "glide", tx, ty, ...(rest ? ["sleep", 0.9] : []), "up");

test("dragging a window onto another in the sandbox compositor", async t => {
    await kwin.configure({ focus: false });
    await kwin.loadOrigami();
    await kwin.open("A");
    await kwin.open("B");
    await kwin.onWindow("A", `w.frameGeometry = { x: ${A[0]}, y: ${A[1]}, width: ${A[2]}, height: ${A[3]} };`);
    await kwin.onWindow("B", "w.frameGeometry = { x: 1200, y: 600, width: 500, height: 400 };");
    await kwin.activate("B");

    await t.test("a drag across another window that does not rest only moves the window", async () => {
        await drag(1450, 612, 1450, 760, false);
        await drag(1450, 760, 300, 300, false);
        const s = await kwin.state();
        assert.deepEqual(s.A.geo, A);
        assert.deepEqual([s.B.geo[2], s.B.geo[3]], [500, 400]);
        assert.equal(await offered(), null);
        await kwin.onWindow("B", "w.frameGeometry = { x: 1200, y: 600, width: 500, height: 400 };");
    });

    await t.test("resting on the left third shows the left half", async () => {
        await kwin.input("move", 1450, 612, "down", "glide", 250, 400, "sleep", 0.9,
            "run", process.env.DRAG_SHOT ? `timeout 10 tools/screenshot ${process.env.DRAG_SHOT}` : "true", "up");
        // the place was shown while the button was held; it is gone after the drop
        assert.equal(await offered(), null);
        const s = await kwin.state();
        assert.deepEqual(s.B.geo, LEFT);
        assert.deepEqual(s.A.geo, RIGHT);
    });

    await t.test("dragging a member onto the far third of its partner swaps the sides", async () => {
        await drag(480, 12, 1800, 500, true);
        const s = await kwin.state();
        assert.deepEqual(s.B.geo, RIGHT);
        assert.deepEqual(s.A.geo, LEFT);
    });

    await t.test("a third window rested on the middle of a member is stacked into that half", async () => {
        await kwin.open("C");
        await kwin.onWindow("C", "w.frameGeometry = { x: 700, y: 500, width: 400, height: 300 };");
        await drag(900, 512, 1440, 500, true);
        const s = await kwin.state();
        assert.deepEqual(s.C.geo, [960, 30, 960, 1050]);
        assert.deepEqual(s.B.geo, [960, 30, 960, 1050]);
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(await kwin.strips(), [[960, 0, 960, 30]]);
    });

    await t.test("nothing was logged as an error or warning by the script", () => {
        const bad = kwin.origamiLog().filter(l => /rror|warn|undefined/i.test(l));
        assert.deepEqual(bad, []);
    });
});
