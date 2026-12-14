// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// What the user does with the pointer, in a real KWin: dragging the divider of a pair and
// dragging a member away. Input is injected with tools/input.
//
// A window is resized by pressing just outside its frame. In a pair that strip lies over
// the partner, so the divider belongs to whichever member is on top.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import * as kwin from "./kwin.mjs";

after(async () => {
    kwin.closeAll();
    await kwin.unloadOrigami();
});

test("pointer interaction with a pair", async t => {
    await kwin.configure({ focus: false }); // these steps place windows by hand
    await kwin.loadOrigami();
    await kwin.open("P");
    await kwin.open("Q");
    await kwin.onWindow("P", "w.frameGeometry = { x: 50, y: 60, width: 640, height: 508 };");
    await kwin.onWindow("Q", "w.frameGeometry = { x: 900, y: 80, width: 640, height: 508 };");
    await kwin.activate("P");
    await kwin.activate("Q");
    await kwin.shortcut("OrigamiPair");
    let s = await kwin.state();
    assert.deepEqual(s.P.geo, [0, 0, 960, 1080]);
    assert.deepEqual(s.Q.geo, [960, 0, 960, 1080]);

    await t.test("dragging the right member's edge moves the divider for both", async () => {
        await kwin.pointer("move", 958, 540, "sleep", 0.2, "down", "glide", 1158, 540, "up");
        s = await kwin.state();
        assert.deepEqual(s.Q.geo, [1160, 0, 760, 1080]);
        assert.deepEqual(s.P.geo, [0, 0, 1160, 1080]);
    });

    await t.test("dragging the left member's edge does the same from the other side", async () => {
        await kwin.activate("P");
        await kwin.pointer("move", 1161, 540, "sleep", 0.2, "down", "glide", 761, 540, "up");
        s = await kwin.state();
        assert.deepEqual(s.P.geo, [0, 0, 760, 1080]);
        assert.deepEqual(s.Q.geo, [760, 0, 1160, 1080]);
    });

    await t.test("the partner follows while the drag is still going on", async () => {
        await kwin.pointer("move", 761, 540, "sleep", 0.2, "down", "glide", 861, 540);
        s = await kwin.state();
        assert.deepEqual(s.Q.geo, [860, 0, 1060, 1080]);
        assert.equal(s.P.geo[2], 860);
        await kwin.pointer("up");
        s = await kwin.state();
        assert.deepEqual(s.P.geo, [0, 0, 860, 1080]);
    });

    await t.test("a corner drag is squared up when it ends", async () => {
        // P's bottom-right corner: narrower and shorter.
        await kwin.pointer("move", 861, 1079, "sleep", 0.2, "down", "glide", 761, 900, "up");
        s = await kwin.state();
        assert.deepEqual(s.P.geo, [0, 0, 760, 1080]);
        assert.deepEqual(s.Q.geo, [760, 0, 1160, 1080]);
    });

    await t.test("the new split survives maximize and restore", async () => {
        await kwin.onWindow("P", "w.setMaximize(true, true);");
        await kwin.onWindow("P", "w.setMaximize(false, false);");
        s = await kwin.state();
        assert.deepEqual(s.P.geo, [0, 0, 760, 1080]);
        assert.deepEqual(s.Q.geo, [760, 0, 1160, 1080]);
    });

    await t.test("dragging a member away by its title bar dissolves the pair", async () => {
        await kwin.activate("Q");
        await kwin.pointer("move", 1300, 12, "sleep", 0.2, "down", "glide", 1100, 212, "up");
        s = await kwin.state();
        // Dropped with its top-left at 560,200 and the pointer at x=1100. It gets its size
        // from before the pair (640x508) and stays under the pointer at the same relative
        // spot: 1100 - (1100 - 560) * 640 / 1160 = 802.
        assert.deepEqual(s.Q.geo, [802, 200, 640, 508], "Q is dropped at its earlier size");
        assert.equal(s.P.max, 3, "P takes the whole area");
        await kwin.onWindow("P", "w.setMaximize(false, false);");
        s = await kwin.state();
        assert.deepEqual(s.P.geo, [50, 60, 640, 508], "and un-maximizes to where it was before the pair");
        // No longer a pair: Q's edge moves alone.
        await kwin.activate("Q");
        const before = (await kwin.state()).P.geo;
        await kwin.pointer("move", 800, 600, "sleep", 0.2, "down", "glide", 900, 600, "up");
        s = await kwin.state();
        assert.equal(s.Q.geo[0], 902);
        assert.deepEqual(s.P.geo, before);
    });

    const problems = kwin.origamiLog().filter(l => !l.startsWith("qml: origami:"));
    assert.deepEqual(problems, [], "the script logged no errors");
});
