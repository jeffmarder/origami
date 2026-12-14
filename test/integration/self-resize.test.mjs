// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// A member of a pair whose application changes the window's size by itself, as an
// application does when it restores a remembered size after starting.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import * as kwin from "./kwin.mjs";

const resizer = fileURLToPath(new URL("../../tools/testresizer.qml", import.meta.url));

after(async () => {
    kwin.closeAll();
    await kwin.unloadOrigami();
});

test("a member that resizes itself", async t => {
    await kwin.configure({ focus: false });
    await kwin.loadOrigami();
    await kwin.open("A");
    // R makes itself 1900x1000 four seconds after it starts.
    await kwin.openApp("R", "qml6", resizer, "--", "R", 4, 1900, 1000);
    await kwin.shortcut("OrigamiPair");
    const paired = await kwin.state();
    assert.deepEqual(paired.R.geo, [960, 0, 960, 1080]);

    await t.test("is put back in its half", async () => {
        await sleep(4500);
        const s = await kwin.state();
        assert.ok(kwin.origamiLog().some(l => l.includes("changed its own size")), "the resize happened and was seen");
        assert.deepEqual(s.R.geo, [960, 0, 960, 1080]);
        assert.deepEqual(s.A.geo, [0, 0, 960, 1080]);
    });
});
