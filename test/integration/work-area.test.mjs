// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// A pair when the space around it changes, in a real KWin: a panel appearing and going
// (tools/testpanel.qml reserves screen space the way a desktop panel does), and the
// output the pair is on being switched off.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import * as kwin from "./kwin.mjs";

const LEFT = [0, 0, 960, 1080];
const RIGHT = [960, 0, 960, 1080];
const panel = fileURLToPath(new URL("../../tools/testpanel.qml", import.meta.url));

after(async () => {
    kwin.closeAll();
    await kwin.unloadOrigami();
});

test("a pair and its surroundings", async t => {
    await kwin.configure({ focus: false });
    await kwin.loadOrigami();
    await kwin.open("A");
    await kwin.open("B");
    await kwin.onWindow("A", "w.frameGeometry = { x: 50, y: 60, width: 640, height: 508 };");
    await kwin.onWindow("B", "w.frameGeometry = { x: 900, y: 80, width: 640, height: 508 };");
    await kwin.activate("A");
    await kwin.activate("B");
    await kwin.shortcut("OrigamiPair");
    let s = await kwin.state();
    assert.deepEqual([s.A.geo, s.B.geo], [LEFT, RIGHT]);

    await t.test("a panel at the bottom: the pair shrinks to the space left", async () => {
        await kwin.start("panel", "qml6", panel, "--", "bottom", 44);
        s = await kwin.state();
        assert.deepEqual(s.A.geo, [0, 0, 960, 1036]);
        assert.deepEqual(s.B.geo, [960, 0, 960, 1036]);
    });

    await t.test("the panel goes: the pair takes the space back", async () => {
        await kwin.close("panel");
        await kwin.settle();
        s = await kwin.state();
        assert.deepEqual([s.A.geo, s.B.geo], [LEFT, RIGHT]);
    });

    await t.test("a panel on the left: the pair moves over and splits what is left", async () => {
        await kwin.start("panel", "qml6", panel, "--", "left", 60);
        s = await kwin.state();
        assert.deepEqual(s.A.geo, [60, 0, 930, 1080]);
        assert.deepEqual(s.B.geo, [990, 0, 930, 1080]);
    });

    await t.test("pairing while a panel is there uses the space beside it", async () => {
        await kwin.activate("B"); // the panel took the focus when it appeared
        await kwin.shortcut("OrigamiUnpair");
        s = await kwin.state();
        assert.deepEqual(s.A.geo.slice(2), [640, 508], "separated first");
        await kwin.activate("A");
        await kwin.activate("B");
        await kwin.shortcut("OrigamiPair");
        s = await kwin.state();
        assert.deepEqual(s.A.geo, [60, 0, 930, 1080]);
        assert.deepEqual(s.B.geo, [990, 0, 930, 1080]);
        await kwin.close("panel");
        await kwin.settle();
        s = await kwin.state();
        assert.deepEqual([s.A.geo, s.B.geo], [LEFT, RIGHT]);
    });

    await t.test("the output a pair is on is switched off: the pair moves to the other", async t => {
        if (s.screens < 2) {
            t.skip("needs tools/sandbox --outputs 2");
            return;
        }
        await kwin.onWindow("B", "workspace.sendClientToScreen(w, workspace.screens[1]);");
        s = await kwin.state();
        assert.deepEqual(s.A.geo, [1920, 0, 960, 1080]);
        assert.deepEqual(s.B.geo, [2880, 0, 960, 1080]);
        kwin.run("kscreen-doctor", `output.${s.B.output}.disable`);
        await kwin.settle();
        await kwin.settle();
        s = await kwin.state();
        assert.equal(s.screens, 1);
        assert.deepEqual([s.A.geo, s.B.geo], [LEFT, RIGHT]);
        assert.equal(s.A.output, s.B.output);
        // Still a pair.
        await kwin.open("C");
        await kwin.activate("A");
        assert.equal((await kwin.state()).order.endsWith("C < B < A"), true);
    });

    const problems = kwin.origamiLog().filter(l => !l.startsWith("qml: origami:"));
    assert.deepEqual(problems, [], "the script logged no errors");
});
