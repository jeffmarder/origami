// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Stacks in a real KWin (the sandbox): several windows in one half of a pair, with a
// strip of tabs. The steps build on each other, so they run in order inside one test.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import * as kwin from "./kwin.mjs";

const LEFT = [0, 0, 960, 1080];
const RIGHT = [960, 0, 960, 1080];
const BODY = [960, 30, 960, 1050]; // the right half under the strip of tabs
const STRIP = [960, 0, 960, 30];

after(async () => {
    kwin.closeAll();
    await kwin.unloadOrigami();
});

test("stack lifecycle in the sandbox compositor", async t => {
    await kwin.configure({ focus: false });
    await kwin.loadOrigami();
    await kwin.open("A");
    await kwin.open("B");
    await kwin.onWindow("A", "w.frameGeometry = { x: 50, y: 60, width: 640, height: 508 };");
    await kwin.onWindow("B", "w.frameGeometry = { x: 900, y: 80, width: 640, height: 508 };");
    await kwin.activate("A");
    await kwin.activate("B");
    await kwin.shortcut("OrigamiPair");
    await kwin.open("C");
    await kwin.onWindow("C", "w.frameGeometry = { x: 300, y: 200, width: 500, height: 400 };");
    const free = (await kwin.state()).C.geo;

    await t.test("stacking a window onto a half of a pair gives it that half, under a strip of tabs", async () => {
        await kwin.activate("B");
        await kwin.activate("C");
        await kwin.shortcut("OrigamiStack");
        const s = await kwin.state();
        assert.deepEqual(s.C.geo, BODY);
        assert.deepEqual(s.B.geo, BODY);
        assert.deepEqual(s.A.geo, LEFT);
        assert.equal(s.active, "C");
        assert.deepEqual(await kwin.strips(), [STRIP]);
    });

    await t.test("the strip does not take the focus and is not an ordinary window", async () => {
        const [line] = await kwin.evalInKWin(`
            const w = workspace.windowList().find(w => w.caption === "origami-tabs-0");
            print(JSON.stringify([w.skipTaskbar, w.skipSwitcher, w.noBorder || !w.decoration]));`);
        assert.deepEqual(JSON.parse(line).slice(0, 2), [true, true]);
    });

    await t.test("clicking a tab shows that window", async () => {
        await kwin.input("move", 1000, 15, "down", "up");
        await kwin.settle();
        const s = await kwin.state();
        assert.equal(s.active, "B");
        assert.equal(s.order, "C < A < B");
        assert.deepEqual(s.B.geo, BODY);
    });

    await t.test("next and previous go through the stack", async () => {
        await kwin.shortcut("OrigamiStackNext");
        assert.equal((await kwin.state()).active, "C");
        await kwin.shortcut("OrigamiStackPrevious");
        assert.equal((await kwin.state()).active, "B");
    });

    await t.test("a window over the strip takes the strip away; the pair in front brings it back", async () => {
        await kwin.open("D");
        await kwin.onWindow("D", "w.frameGeometry = { x: 1000, y: 0, width: 400, height: 300 };");
        assert.deepEqual(await kwin.strips(), []);
        await kwin.onWindow("D", "w.frameGeometry = { x: 1000, y: 300, width: 400, height: 300 };");
        assert.deepEqual(await kwin.strips(), [STRIP]);
        await kwin.onWindow("D", "w.frameGeometry = { x: 1000, y: 0, width: 400, height: 300 };");
        assert.deepEqual(await kwin.strips(), []);
        await kwin.activate("A");
        assert.deepEqual(await kwin.strips(), [STRIP]);
        await kwin.close("D");
    });

    await t.test("dragging the split resizes every window of the stack and the strip", async () => {
        await kwin.input("move", 960, 540, "down", "move", 800, 540, "up");
        await kwin.settle();
        const s = await kwin.state();
        assert.deepEqual(s.A.geo, [0, 0, 800, 1080]);
        assert.deepEqual(s.B.geo, [800, 30, 1120, 1050]);
        assert.deepEqual(s.C.geo, [800, 30, 1120, 1050]);
        assert.deepEqual(await kwin.strips(), [[800, 0, 1120, 30]]);
        await kwin.input("move", 800, 540, "down", "move", 960, 540, "up");
        await kwin.settle();
    });

    await t.test("taking a window out of the stack puts it back; the pair stays whole", async () => {
        await kwin.activate("C");
        await kwin.shortcut("OrigamiUnpair");
        const s = await kwin.state();
        assert.deepEqual(s.C.geo, free);
        assert.deepEqual(s.B.geo, RIGHT);
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(await kwin.strips(), []);
    });

    await t.test("closing the window that shows brings up the next and keeps the pair", async () => {
        await kwin.activate("B");
        await kwin.activate("C");
        await kwin.shortcut("OrigamiStack");
        assert.deepEqual((await kwin.state()).C.geo, BODY);
        await kwin.close("C");
        const s = await kwin.state();
        assert.equal(s.active, "B");
        assert.deepEqual(s.B.geo, RIGHT);
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(await kwin.strips(), []);
    });

    await t.test("stacking maximized windows fills the screen under a strip of tabs", async () => {
        await kwin.shortcut("OrigamiDissolveAll");
        await kwin.open("M");
        await kwin.open("N");
        await kwin.onWindow("M", "w.setMaximize(true, true);");
        await kwin.onWindow("N", "w.setMaximize(true, true);");
        await kwin.activate("M");
        await kwin.activate("N");
        await kwin.shortcut("OrigamiStack");
        await kwin.settle();
        const s = await kwin.state();
        assert.deepEqual([s.M.max, s.N.max], [0, 0]);
        assert.deepEqual(s.N.geo, [0, 30, 1920, 1050]);
        assert.deepEqual(s.M.geo, [0, 30, 1920, 1050]);
        assert.deepEqual(await kwin.strips(), [[0, 0, 1920, 30]]);
        await kwin.input("move", 60, 15, "down", "up");
        await kwin.settle();
        assert.equal((await kwin.state()).active, "M");
    });

    await t.test("taken out of it, both are maximized again", async () => {
        await kwin.shortcut("OrigamiUnpair");
        await kwin.settle();
        const s = await kwin.state();
        assert.deepEqual([s.M.max, s.N.max], [3, 3]);
        assert.deepEqual(await kwin.strips(), []);
        await kwin.close("M");
        await kwin.close("N");
    });

    await t.test("unloading the script takes the strips away", async () => {
        await kwin.open("E");
        await kwin.activate("B");
        await kwin.activate("E");
        await kwin.shortcut("OrigamiStack");
        // B floats by now, so the strip is above it rather than in a half of a pair.
        assert.equal((await kwin.strips()).length, 1);
        await kwin.unloadOrigami();
        assert.deepEqual(await kwin.strips(), []);
        await kwin.loadOrigami();
    });

    await t.test("nothing was logged as an error or warning by the script", () => {
        const bad = kwin.origamiLog().filter(l => /rror|warn|undefined/i.test(l));
        assert.deepEqual(bad, []);
    });
});
