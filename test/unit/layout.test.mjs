// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolvePair, ratioFromMember, sameRect } from "../../package/contents/code/layout.mjs";

const area = { x: 0, y: 0, width: 1920, height: 1080 };
const offset = { x: 100, y: 40, width: 1000, height: 600 }; // a work area beside panels

test("a horizontal pair splits the width and fills the height", () => {
    const r = resolvePair(area, "horizontal", 0.5);
    assert.deepEqual(r.a, { x: 0, y: 0, width: 960, height: 1080 });
    assert.deepEqual(r.b, { x: 960, y: 0, width: 960, height: 1080 });
    assert.equal(r.ratio, 0.5);
});

test("a vertical pair splits the height and fills the width", () => {
    const r = resolvePair(area, "vertical", 0.25);
    assert.deepEqual(r.a, { x: 0, y: 0, width: 1920, height: 270 });
    assert.deepEqual(r.b, { x: 0, y: 270, width: 1920, height: 810 });
});

test("the pair stays inside a work area that does not start at the origin", () => {
    const r = resolvePair(offset, "horizontal", 0.65);
    assert.deepEqual(r.a, { x: 100, y: 40, width: 650, height: 600 });
    assert.deepEqual(r.b, { x: 750, y: 40, width: 350, height: 600 });
});

test("the two members always tile the area exactly, whatever the rounding", () => {
    for (const ratio of [0.1, 0.333, 0.5, 0.618, 0.9]) {
        const r = resolvePair({ x: 3, y: 0, width: 1001, height: 500 }, "horizontal", ratio);
        assert.equal(r.a.x, 3);
        assert.equal(r.a.x + r.a.width, r.b.x);
        assert.equal(r.b.x + r.b.width, 1004);
    }
});

test("a minimum size pushes the split and the used ratio is reported", () => {
    const r = resolvePair(area, "horizontal", 0.5, { width: 0, height: 0 }, { width: 1200, height: 300 });
    assert.equal(r.a.width, 720);
    assert.equal(r.b.x, 720);
    assert.equal(r.b.width, 1200);
    assert.equal(r.ratio, 720 / 1920);
    const s = resolvePair(area, "horizontal", 0.2, { width: 800, height: 0 }, { width: 0, height: 0 });
    assert.equal(s.a.width, 800);
});

test("members that cannot both fit are refused", () => {
    assert.equal(resolvePair(area, "horizontal", 0.5, { width: 1000, height: 0 }, { width: 1000, height: 0 }), null);
    assert.equal(resolvePair(area, "horizontal", 0.5, { width: 0, height: 1200 }, { width: 0, height: 0 }), null);
    assert.equal(resolvePair(area, "vertical", 0.5, { width: 0, height: 600 }, { width: 0, height: 600 }), null);
});

test("extreme ratios are clamped so neither member disappears", () => {
    assert.equal(resolvePair(area, "horizontal", 0).a.width, 192);
    assert.equal(resolvePair(area, "horizontal", 1).b.width, 192);
});

test("the ratio is read from the inner edge of whichever member was resized", () => {
    assert.equal(ratioFromMember(area, "horizontal", "a", { x: 0, y: 0, width: 1200, height: 1080 }), 0.625);
    assert.equal(ratioFromMember(area, "horizontal", "b", { x: 480, y: 0, width: 1440, height: 1080 }), 0.25);
    assert.equal(ratioFromMember(offset, "horizontal", "a", { x: 100, y: 40, width: 400, height: 600 }), 0.4);
    assert.equal(ratioFromMember(area, "vertical", "b", { x: 0, y: 810, width: 1920, height: 270 }), 0.75);
});

test("resolving with a ratio read back from a member reproduces that member", () => {
    const first = resolvePair(offset, "horizontal", 0.37);
    const again = resolvePair(offset, "horizontal", ratioFromMember(offset, "horizontal", "b", first.b));
    assert.ok(sameRect(first.a, again.a));
    assert.ok(sameRect(first.b, again.b));
});
