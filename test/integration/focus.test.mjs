// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Focus in a real KWin: which new windows open maximized, with the default settings and
// after the settings change.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import * as kwin from "./kwin.mjs";

const FULL = [0, 0, 1920, 1080];
const dialog = fileURLToPath(new URL("../../tools/testdialog.qml", import.meta.url));

after(async () => {
    kwin.closeAll();
    await kwin.unloadOrigami();
});

test("Focus", async t => {
    await kwin.open("Early");
    const early = (await kwin.state()).Early.geo;
    // Default settings: remove whatever an earlier test file wrote.
    await kwin.configure({ focus: true, floatClasses: "dolphin, kcalc, systemsettings" });
    await kwin.loadOrigami();

    await t.test("a window that was open before the script started is not touched", async () => {
        assert.deepEqual((await kwin.state()).Early.geo, early);
    });

    await t.test("an ordinary new window opens maximized", async () => {
        await kwin.open("A");
        const s = await kwin.state();
        assert.equal(s.A.max, 3);
        assert.deepEqual(s.A.geo, FULL);
    });

    await t.test("it un-maximizes to an ordinary floating size", async () => {
        await kwin.onWindow("A", "w.setMaximize(false, false);");
        const s = await kwin.state();
        assert.equal(s.A.max, 0);
        assert.deepEqual(s.A.geo.slice(2), [640, 508]);
        await kwin.onWindow("A", "w.setMaximize(true, true);");
    });

    await t.test("an application on the float list opens floating", async () => {
        await kwin.openApp("KCalc", "kcalc");
        const s = await kwin.state();
        assert.equal(s.KCalc.cls, "org.kde.kcalc");
        assert.equal(s.KCalc.max, 0);
        assert.notDeepEqual(s.KCalc.geo, FULL);
    });

    await t.test("a window with a dialog: the window is maximized, the dialog is not", async () => {
        await kwin.openApp("Child", "qml6", dialog);
        const s = await kwin.state();
        assert.equal(s.Parent.max, 3);
        assert.equal(s.Child.max, 0);
        assert.deepEqual(s.Child.geo.slice(2), [300, 228]);
    });

    await t.test("two maximized windows can be paired, and a new one opens over the pair", async () => {
        await kwin.open("B");
        await kwin.activate("A");
        await kwin.activate("B");
        await kwin.shortcut("OrigamiPair");
        let s = await kwin.state();
        assert.equal(s.A.geo[2] + s.B.geo[2], 1920);
        assert.deepEqual([s.A.max, s.B.max], [0, 0]);
        const pair = [s.A.geo, s.B.geo];
        await kwin.open("C");
        s = await kwin.state();
        assert.equal(s.C.max, 3);
        assert.deepEqual([s.A.geo, s.B.geo], pair);
        await kwin.activate("A");
        s = await kwin.state();
        assert.equal(s.order.endsWith("C < B < A"), true, s.order);
        await kwin.shortcut("OrigamiUnpair");
        s = await kwin.state();
        assert.deepEqual([s.A.max, s.B.max], [3, 3]);
    });

    await t.test("a changed float list applies to windows opened afterwards", async () => {
        await kwin.configure({ floatClasses: "qml" });
        await kwin.open("D");
        const s = await kwin.state();
        assert.equal(s.D.cls, "org.qt-project.qml");
        assert.equal(s.D.max, 0);
        assert.equal(s.A.max, 3, "windows already open keep their state");
    });

    await t.test("with Focus switched off nothing is maximized", async () => {
        await kwin.configure({ focus: false, floatClasses: "" });
        await kwin.open("E");
        assert.equal((await kwin.state()).E.max, 0);
    });

    const problems = kwin.origamiLog().filter(l => !l.startsWith("qml: origami:"));
    assert.deepEqual(problems, [], "the script logged no errors");
});
