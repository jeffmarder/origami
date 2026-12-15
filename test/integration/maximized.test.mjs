// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Windows that open, and maximized windows in arrangements, in a real KWin (the
// sandbox). The steps build on each other, so they run in order inside one test.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import * as kwin from "./kwin.mjs";

const FULL = [0, 0, 1920, 1080];

after(async () => {
    kwin.closeAll();
    await kwin.unloadOrigami();
});

test("maximized windows", async t => {
    await kwin.configure({});
    await kwin.loadOrigami();

    await t.test("a window that opens is left as it is", async () => {
        await kwin.open("A");
        const s = await kwin.state();
        assert.equal(s.A.max, 0);
        assert.deepEqual(s.A.geo.slice(2), [640, 508]);
    });

    await t.test("two maximized windows can be paired, and go back to maximized", async () => {
        await kwin.open("B");
        await kwin.onWindow("A", "w.setMaximize(true, true);");
        await kwin.onWindow("B", "w.setMaximize(true, true);");
        await kwin.activate("A");
        await kwin.activate("B");
        await kwin.shortcut("OrigamiPair");
        let s = await kwin.state();
        assert.equal(s.A.geo[2] + s.B.geo[2], 1920);
        assert.deepEqual([s.A.max, s.B.max], [0, 0]);
        const pair = [s.A.geo, s.B.geo];
        await kwin.open("C");
        await kwin.onWindow("C", "w.setMaximize(true, true);");
        s = await kwin.state();
        assert.deepEqual(s.C.geo, FULL);
        assert.deepEqual([s.A.geo, s.B.geo], pair, "a maximized window over the pair leaves it alone");
        await kwin.activate("A");
        s = await kwin.state();
        assert.equal(s.order.endsWith("C < B < A"), true, s.order);
        await kwin.shortcut("OrigamiUnpair");
        s = await kwin.state();
        assert.deepEqual([s.A.max, s.B.max], [3, 3]);
    });

    await t.test("a floating window paired with a maximized one goes back to floating", async () => {
        await kwin.open("D");
        const floating = (await kwin.state()).D.geo;
        await kwin.activate("A");
        await kwin.activate("D");
        await kwin.shortcut("OrigamiPair");
        let s = await kwin.state();
        assert.equal(s.A.geo[2] + s.D.geo[2], 1920);
        await kwin.shortcut("OrigamiUnpair");
        s = await kwin.state();
        assert.equal(s.A.max, 3);
        assert.equal(s.D.max, 0);
        assert.deepEqual(s.D.geo, floating);
    });

    await t.test("two floating windows stacked fill the screen under their tabs, and go back", async () => {
        await kwin.open("E");
        const before = await kwin.state();
        await kwin.activate("D");
        await kwin.activate("E");
        await kwin.shortcut("OrigamiStack");
        await kwin.settle();
        let s = await kwin.state();
        assert.deepEqual(s.E.geo, [0, 30, 1920, 1050]);
        assert.deepEqual(s.D.geo, [0, 30, 1920, 1050]);
        assert.deepEqual([s.D.max, s.E.max], [0, 0]);
        assert.deepEqual(await kwin.strips(), [[0, 0, 1920, 30]]);
        await kwin.shortcut("OrigamiUnpair");
        await kwin.settle();
        s = await kwin.state();
        assert.deepEqual(s.E.geo, before.E.geo);
        assert.deepEqual(s.D.geo, before.D.geo);
    });

    const problems = kwin.origamiLog().filter(l => !l.startsWith("qml: origami:"));
    assert.deepEqual(problems, [], "the script logged no errors");
});
