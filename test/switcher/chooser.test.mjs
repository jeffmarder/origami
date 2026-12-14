// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// The chooser in a real KWin: the pair shortcut opens it, keys and the pointer pick a
// window. Script, switcher layout and chooser effect are installed as packages
// (test/switcher/setup.sh). What the chooser draws is not checked here.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import * as kwin from "../integration/kwin.mjs";

const ESCAPE = 1, ENTER = 28, RIGHT = 106;
const key = code => kwin.input("keydown", code, "keyup", code);
const HALF = { left: [0, 0, 960, 1080], right: [960, 0, 960, 1080] };

after(async () => {
    await kwin.shortcut("OrigamiDissolveAll");
    await kwin.configure({ pairChooser: false });
    kwin.closeAll();
});

test("choosing the window to pair with", async t => {
    await kwin.configure({ pairChooser: true });
    await kwin.open("A");
    await kwin.open("B");
    await kwin.open("C");
    await kwin.activate("A");
    const before = await kwin.state();

    await t.test("the pair shortcut pairs nothing by itself", async () => {
        await kwin.shortcut("OrigamiPair");
        const s = await kwin.state();
        assert.deepEqual([s.A.geo, s.B.geo, s.C.geo], [before.A.geo, before.B.geo, before.C.geo]);
    });

    await t.test("Escape closes the chooser and pairs nothing", async () => {
        await key(ESCAPE);
        const s = await kwin.state();
        assert.deepEqual([s.A.geo, s.B.geo, s.C.geo], [before.A.geo, before.B.geo, before.C.geo]);
        assert.equal(s.active, "A");
    });

    await t.test("Right then Enter pairs with the second most recently used window", async () => {
        await kwin.shortcut("OrigamiPair"); // candidates: C, then B
        await key(RIGHT);
        await key(ENTER);
        const s = await kwin.state();
        assert.deepEqual([s.A.geo, s.B.geo].sort(), [HALF.left, HALF.right].sort());
        assert.deepEqual(s.C.geo, before.C.geo);
    });

    await t.test("with nothing to pair with the chooser does not open", async () => {
        await kwin.activate("C");
        await kwin.shortcut("OrigamiPair");
        await key(ENTER); // would pick, if a chooser had opened; goes to C otherwise
        assert.deepEqual((await kwin.state()).C.geo, before.C.geo);
    });

    await t.test("a click on a window picks it", async () => {
        await kwin.open("D");
        await kwin.activate("C");
        await kwin.shortcut("OrigamiPair"); // one candidate, D, in the middle of the screen
        await kwin.input("move", 960, 520, "sleep", 0.2, "down", "up");
        const s = await kwin.state();
        assert.deepEqual([s.C.geo, s.D.geo].sort(), [HALF.left, HALF.right].sort());
    });

    await t.test("the chooser was shown without errors", () => {
        const problems = kwin.origamiLog().filter(l => l.includes("effects/origamichooser") || /Error|undefined/.test(l));
        assert.deepEqual(problems, []);
    });
});
