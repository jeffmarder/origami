// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// A pair in the window switcher, in a real KWin with the script and the Origami switcher
// layout installed as packages (test/switcher/setup.sh). Alt+Tab is pressed through
// KWin's emulated input. What the layout draws is not checked here, only that it loads
// without errors and that the switcher treats a pair as one entry.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as kwin from "../integration/kwin.mjs";

const reload = fileURLToPath(new URL("../../tools/dev-reload", import.meta.url));
const starts = () => kwin.origamiLog().filter(l => l.includes("origami: started")).length;
const layoutName = () => execFileSync("kreadconfig6", ["--file", "kwinrc", "--group", "TabBox", "--key", "LayoutName"], { encoding: "utf8" }).trim();

const ALT = 56, TAB = 15;
const altTab = (times = 1) => kwin.input("keydown", ALT,
    ...Array.from({ length: times }, () => ["keydown", TAB, "keyup", TAB, "sleep", 0.3]).flat(), "keyup", ALT);

after(() => kwin.closeAll());

test("a pair in the window switcher", async t => {
    await kwin.open("A");
    await kwin.open("B");
    await kwin.open("C");
    await kwin.activate("A");
    await kwin.activate("B");
    await kwin.shortcut("OrigamiPair");

    await t.test("the script was started from its installed package", () => {
        assert.ok(kwin.origamiLog().some(l => l.includes("origami: started")));
    });

    await t.test("pairing hides the member that was not used last", async () => {
        const s = await kwin.state();
        assert.deepEqual([s.A.skip, s.B.skip, s.C.skip], [true, false, false]);
    });

    await t.test("Alt+Tab from another window goes to the pair and raises both", async () => {
        await kwin.activate("C");
        await altTab();
        const s = await kwin.state();
        assert.equal(s.active, "B");
        assert.equal(s.order, "C < A < B");
    });

    await t.test("Alt+Tab from the pair skips the hidden member", async () => {
        await altTab();
        assert.equal((await kwin.state()).active, "C");
    });

    await t.test("with three windows the switcher has two entries", async () => {
        await altTab(2); // C -> pair -> C again
        assert.equal((await kwin.state()).active, "C");
    });

    await t.test("the member used last is the one in the switcher", async () => {
        await kwin.activate("A");
        let s = await kwin.state();
        assert.deepEqual([s.A.skip, s.B.skip], [false, true]);
        await kwin.activate("C");
        await altTab();
        s = await kwin.state();
        assert.equal(s.active, "A");
    });

    await t.test("the switch shortcut reaches the other member", async () => {
        await kwin.shortcut("OrigamiSwitchInPair");
        const s = await kwin.state();
        assert.equal(s.active, "B");
        assert.deepEqual([s.A.skip, s.B.skip], [true, false]);
    });

    await t.test("the layout was shown without errors", () => {
        const problems = kwin.origamiLog().filter(l => l.includes("tabbox/origami") || /Error|undefined/.test(l));
        assert.deepEqual(problems, []);
    });

    await t.test("turning the setting off shows both members again", async () => {
        await kwin.configure({ pairSwitcher: false });
        let s = await kwin.state();
        assert.deepEqual([s.A.skip, s.B.skip], [false, false]);
        await kwin.configure({ pairSwitcher: true });
        s = await kwin.state();
        assert.deepEqual([s.A.skip, s.B.skip], [true, false]);
    });

    await t.test("separating the pair shows both members again", async () => {
        await kwin.shortcut("OrigamiUnpair");
        const s = await kwin.state();
        assert.deepEqual([s.A.skip, s.B.skip], [false, false]);
        await kwin.activate("C");
        await altTab(3); // three entries now: back at C
        assert.equal((await kwin.state()).active, "C");
    });

    // That reloaded code is new code was checked by hand with an edited copy; here the
    // tool is only shown to leave a working script and layout behind.
    await t.test("tools/dev-reload starts the script again and selects a fresh layout", async () => {
        const before = starts();
        execFileSync(reload, [], { stdio: "ignore" });
        await kwin.settle();
        assert.equal(starts(), before + 1);
        assert.match(layoutName(), /^origami-dev-/);
        // The chooser too: the reloaded script opens the reloaded chooser.
        await kwin.configure({ pairChooser: true });
        await kwin.activate("A");
        await kwin.activate("B");
        await kwin.shortcut("OrigamiPair");
        assert.deepEqual((await kwin.state()).B.max, 0);
        await kwin.input("keydown", 28, "keyup", 28); // Enter: the first candidate, A
        await kwin.configure({ pairChooser: false });
        await kwin.activate("C");
        await altTab(2); // two entries: back at C
        const s = await kwin.state();
        assert.equal(s.active, "C");
        assert.deepEqual([s.A.skip, s.B.skip], [true, false]);
        assert.deepEqual(kwin.origamiLog().filter(l => l.includes("tabbox/origami") || /Error|undefined/.test(l)), []);
    });

    await t.test("tools/dev-reload --stop goes back to the installed script and layout", async () => {
        const before = starts();
        execFileSync(reload, ["--stop"], { stdio: "ignore" });
        await kwin.settle();
        assert.equal(starts(), before + 1);
        assert.equal(layoutName(), "origami");
        const s = await kwin.state();
        assert.deepEqual([s.A.skip, s.B.skip], [false, false], "stopping the old script separated the pair");
    });
});
