// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// The script running in a real KWin (the sandbox), driven through its shortcuts.
// The steps build on each other, so they run in order inside one test.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import * as kwin from "./kwin.mjs";

const LEFT = [0, 0, 960, 1080];
const RIGHT = [960, 0, 960, 1080];
const FULL = [0, 0, 1920, 1080];

after(() => kwin.closeAll());

test("pair lifecycle in the sandbox compositor", async t => {
    await kwin.configure({ focus: false }); // these steps place windows by hand
    await kwin.loadOrigami();
    await kwin.open("A");
    await kwin.open("B");
    await kwin.open("C");
    const start = await kwin.state();
    let unpairedW2;
    // Move A to the left of B so the expected sides are known.
    await kwin.onWindow("A", "w.frameGeometry = { x: 50, y: 60, width: 640, height: 508 };");
    await kwin.onWindow("B", "w.frameGeometry = { x: 900, y: 80, width: 640, height: 508 };");

    await t.test("the shortcut pairs the active window with the one before it", async () => {
        await kwin.activate("A");
        await kwin.activate("B");
        await kwin.shortcut("OrigamiPair");
        const s = await kwin.state();
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(s.B.geo, RIGHT);
        assert.deepEqual(s.C.geo, start.C.geo);
    });

    await t.test("the swap shortcut exchanges the sides, and again puts them back", async () => {
        await kwin.shortcut("OrigamiSwapPair");
        let s = await kwin.state();
        assert.deepEqual(s.B.geo, LEFT);
        assert.deepEqual(s.A.geo, RIGHT);
        assert.equal(s.active, "B");
        await kwin.shortcut("OrigamiSwapPair");
        s = await kwin.state();
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(s.B.geo, RIGHT);
    });

    await t.test("an unrelated window on top leaves the pair alone", async () => {
        await kwin.activate("C");
        await kwin.onWindow("C", "w.setMaximize(true, true);");
        const s = await kwin.state();
        assert.equal(s.order, "A < B < C");
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(s.B.geo, RIGHT);
        assert.deepEqual(s.C.geo, FULL);
    });

    await t.test("activating one member brings both back to the top", async () => {
        await kwin.activate("A");
        assert.equal((await kwin.state()).order, "C < B < A");
        await kwin.activate("C");
        await kwin.activate("B");
        const s = await kwin.state();
        assert.equal(s.order, "C < A < B");
        assert.equal(s.active, "B");
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(s.B.geo, RIGHT);
    });

    await t.test("maximizing a member suspends the pair, restoring resumes it", async () => {
        await kwin.onWindow("A", "w.setMaximize(true, true);");
        let s = await kwin.state();
        assert.deepEqual(s.A.geo, FULL);
        assert.deepEqual(s.B.geo, RIGHT);
        await kwin.onWindow("A", "w.setMaximize(false, false);");
        s = await kwin.state();
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(s.B.geo, RIGHT);
    });

    await t.test("the same through KWin's own maximize action", async () => {
        await kwin.activate("B");
        await kwin.evalInKWin("workspace.slotWindowMaximize();");
        await kwin.settle();
        assert.deepEqual((await kwin.state()).B.geo, FULL);
        await kwin.evalInKWin("workspace.slotWindowMaximize();");
        await kwin.settle();
        const s = await kwin.state();
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(s.B.geo, RIGHT);
    });

    await t.test("separating puts both windows back where they were", async () => {
        await kwin.shortcut("OrigamiUnpair");
        const s = await kwin.state();
        assert.deepEqual(s.A.geo, [50, 60, 640, 508]);
        assert.deepEqual(s.B.geo, [900, 80, 640, 508]);
    });

    await t.test("a window that was maximized can be paired", async () => {
        await kwin.activate("C"); // still maximized
        await kwin.activate("A");
        await kwin.shortcut("OrigamiPair");
        const s = await kwin.state();
        assert.equal(s.C.max, 0);
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(s.C.geo, RIGHT);
    });

    await t.test("two pairs coexist and raise independently", async () => {
        await kwin.open("D");
        await kwin.onWindow("D", "w.frameGeometry = { x: 1000, y: 300, width: 640, height: 508 };");
        await kwin.activate("B");
        await kwin.activate("D");
        await kwin.shortcut("OrigamiPair");
        let s = await kwin.state();
        assert.deepEqual(s.B.geo, LEFT);
        assert.deepEqual(s.D.geo, RIGHT);
        assert.deepEqual(s.A.geo, LEFT);
        assert.deepEqual(s.C.geo, RIGHT);
        await kwin.activate("C");
        s = await kwin.state();
        assert.equal(s.order, "B < D < A < C");
    });

    await t.test("native quick tiling of a member releases its pair", async () => {
        await kwin.activate("D");
        await kwin.evalInKWin("workspace.slotWindowQuickTileTopRight();");
        await kwin.settle();
        let s = await kwin.state();
        assert.equal(s.D.tiled, true);
        assert.deepEqual(s.B.geo, LEFT, "the partner is left alone");
        // B is free again: activating it no longer raises D.
        await kwin.activate("A");
        await kwin.activate("B");
        s = await kwin.state();
        assert.equal(s.order, "D < C < A < B");
        await kwin.onWindow("D", "w.tile.unmanage(w);");
    });

    await t.test("closing a member expands the other", async () => {
        await kwin.close("C");
        const s = await kwin.state();
        assert.equal(s.C, undefined);
        assert.equal(s.A.max, 3);
        assert.deepEqual(s.A.geo, FULL);
    });

    await t.test("the expanded survivor un-maximizes to where it was before the pair", async () => {
        await kwin.onWindow("A", "w.setMaximize(false, false);");
        assert.deepEqual((await kwin.state()).A.geo, [50, 60, 640, 508]);
        await kwin.onWindow("A", "w.setMaximize(true, true);");
    });

    await t.test("members whose minimum sizes do not fit are not paired", async () => {
        await kwin.open("W1", 1100, 300);
        await kwin.open("W2", 1100, 300);
        const before = await kwin.state();
        unpairedW2 = before.W2.geo;
        await kwin.shortcut("OrigamiPair");
        const s = await kwin.state();
        assert.deepEqual(s.W1.geo, before.W1.geo);
        assert.deepEqual(s.W2.geo, before.W2.geo);
        await kwin.close("W1");
    });

    await t.test("a minimum size shifts the split instead of being violated", async () => {
        await kwin.onWindow("B", "w.frameGeometry = { x: 0, y: 100, width: 640, height: 508 };");
        await kwin.activate("B");
        await kwin.activate("W2");
        await kwin.shortcut("OrigamiPair");
        const s = await kwin.state();
        assert.deepEqual(s.B.geo, [0, 0, 820, 1080]);
        assert.deepEqual(s.W2.geo, [820, 0, 1100, 1080]);
    });

    await t.test("a member sent to another desktop takes its partner along", async () => {
        await kwin.evalInKWin('workspace.createDesktop(1, "second");');
        await kwin.onWindow("B", "w.desktops = [workspace.desktops[1]];");
        let s = await kwin.state();
        assert.equal(s.B.desks, "second");
        assert.equal(s.W2.desks, "second");
        assert.equal(s.A.desks, "Desktop 1");
        // On that desktop they still work as a pair.
        await kwin.evalInKWin("workspace.currentDesktop = workspace.desktops[1];");
        await kwin.settle();
        await kwin.activate("W2");
        await kwin.activate("B");
        s = await kwin.state();
        assert.equal(s.order.endsWith("W2 < B"), true, s.order);
        assert.deepEqual(s.B.geo, [0, 0, 820, 1080]);
        assert.deepEqual(s.W2.geo, [820, 0, 1100, 1080]);
        // And back, led by the other member.
        await kwin.onWindow("W2", "w.desktops = [workspace.desktops[0]];");
        s = await kwin.state();
        assert.equal(s.B.desks, "Desktop 1");
        await kwin.evalInKWin("workspace.currentDesktop = workspace.desktops[0]; workspace.removeDesktop(workspace.desktops[1]);");
        await kwin.settle();
    });

    await t.test("a member sent to another output takes the pair there", async t => {
        if ((await kwin.state()).screens < 2) {
            t.skip("needs tools/sandbox --outputs 2");
            return;
        }
        await kwin.onWindow("B", "workspace.sendClientToScreen(w, workspace.screens[1]);");
        let s = await kwin.state();
        assert.deepEqual(s.B.geo, [1920, 0, 820, 1080]);
        assert.deepEqual(s.W2.geo, [2740, 0, 1100, 1080]);
        assert.equal(s.W2.output, s.B.output);
        assert.notEqual(s.A.output, s.B.output);
        await kwin.onWindow("W2", "workspace.sendClientToScreen(w, workspace.screens[0]);");
        s = await kwin.state();
        assert.deepEqual(s.B.geo, [0, 0, 820, 1080]);
        assert.deepEqual(s.W2.geo, [820, 0, 1100, 1080]);
    });

    await t.test("dissolve all separates every pair and closes nothing", async () => {
        await kwin.activate("A");
        // A was expanded when C closed. Un-maximizing it gives KWin's restore geometry,
        // which is the half it had in that pair; move it so "before" is recognisable.
        await kwin.onWindow("A", "w.setMaximize(false, false);");
        await kwin.onWindow("A", "w.frameGeometry = { x: 30, y: 40, width: 700, height: 500 };");
        await kwin.activate("D");
        const before = await kwin.state();
        await kwin.shortcut("OrigamiPair");
        const paired = await kwin.state();
        assert.deepEqual(paired.A.geo, LEFT);
        assert.deepEqual(paired.D.geo, RIGHT);
        await kwin.shortcut("OrigamiDissolveAll");
        const s = await kwin.state();
        assert.deepEqual(s.B.geo, [0, 100, 640, 508]);
        assert.deepEqual(s.A.geo, [30, 40, 700, 500]);
        assert.deepEqual(s.D.geo, before.D.geo);
        // W2 was B's partner: it returns to where it was before that pair.
        assert.deepEqual(s.W2.geo, unpairedW2);
        assert.deepEqual(Object.keys(s).filter(k => k.length <= 2).sort(), ["A", "B", "D", "W2"]);
    });

    await t.test("unloading leaves every window in place, on screen and unmanaged", async () => {
        await kwin.activate("A");
        await kwin.activate("B");
        await kwin.shortcut("OrigamiPair");
        const before = await kwin.state();
        await kwin.unloadOrigami();
        let s = await kwin.state();
        for (const name of ["A", "B", "D", "W2"]) {
            assert.deepEqual(s[name].geo, before[name].geo);
            const [x, y, w, h] = s[name].geo;
            assert.ok(x >= 0 && y >= 0 && x + w <= 1920 && y + h <= 1080, `${name} is on screen`);
            assert.equal(s[name].min, false);
        }
        // Raise-together is gone: activating A no longer raises B.
        await kwin.activate("D");
        await kwin.activate("W2");
        await kwin.activate("A");
        s = await kwin.state();
        assert.equal(s.order.endsWith("D < W2 < A"), true, s.order);
    });

    const problems = kwin.origamiLog().filter(l => !l.startsWith("qml: origami:"));
    assert.deepEqual(problems, [], "the script logged no errors");
});
