// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeConfig } from "../../package/contents/code/settings.mjs";

test("settings arrive as text or as values and come out normalised", () => {
    assert.deepEqual(makeConfig(), { pairSwitcher: true, pairHighlight: true, pairChooser: true, dragDrop: true });
    assert.deepEqual(makeConfig({ pairSwitcher: "false", pairHighlight: "false", pairChooser: false, dragDrop: "false" }),
        { pairSwitcher: false, pairHighlight: false, pairChooser: false, dragDrop: false });
});

test("settings of earlier versions are ignored", () => {
    assert.deepEqual(makeConfig({ focus: "true", floatClasses: "dolphin" }), makeConfig());
});
