// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import { test } from "node:test";
import assert from "node:assert/strict";
import { Model, MIN_RATIO, MAX_RATIO } from "../../package/contents/code/model.mjs";

test("a new pair records its members, orientation and ratio", () => {
    const m = new Model();
    const pair = m.createPair("w1", "w2");
    assert.equal(pair.a, "w1");
    assert.equal(pair.b, "w2");
    assert.equal(pair.orientation, "horizontal");
    assert.equal(pair.ratio, 0.5);
    assert.equal(pair.suspended, false);
    assert.equal(m.pairOf("w1"), pair);
    assert.equal(m.pairOf("w2"), pair);
    assert.equal(m.partnerOf("w1"), "w2");
    assert.equal(m.partnerOf("w2"), "w1");
    assert.deepEqual(m.pairs, [pair]);
});

test("an unpaired window has no pair and no partner", () => {
    const m = new Model();
    assert.equal(m.pairOf("w1"), null);
    assert.equal(m.partnerOf("w1"), null);
});

test("a window cannot be paired with itself or join a second pair", () => {
    const m = new Model();
    assert.throws(() => m.createPair("w1", "w1"));
    m.createPair("w1", "w2");
    assert.equal(m.canPair("w1", "w3"), false);
    assert.equal(m.canPair("w3", "w2"), false);
    assert.throws(() => m.createPair("w3", "w2"));
    assert.equal(m.canPair("w3", "w4"), true);
});

test("independent pairs coexist", () => {
    const m = new Model();
    const p = m.createPair("w1", "w2", { ratio: 0.3 });
    const q = m.createPair("w3", "w4", { orientation: "vertical", ratio: 0.7 });
    assert.notEqual(p.id, q.id);
    assert.equal(m.pairOf("w3"), q);
    assert.equal(p.ratio, 0.3);
    assert.equal(q.ratio, 0.7);
});

test("an unknown orientation is rejected", () => {
    assert.throws(() => new Model().createPair("w1", "w2", { orientation: "diagonal" }));
});

test("ratios are kept inside the allowed range", () => {
    const m = new Model();
    const pair = m.createPair("w1", "w2", { ratio: 5 });
    assert.equal(pair.ratio, MAX_RATIO);
    m.setRatio(pair, -1);
    assert.equal(pair.ratio, MIN_RATIO);
    m.setRatio(pair, 0.42);
    assert.equal(pair.ratio, 0.42);
});

test("dissolving a pair frees both windows", () => {
    const m = new Model();
    const pair = m.createPair("w1", "w2");
    assert.equal(m.dissolve(pair), true);
    assert.equal(m.pairOf("w1"), null);
    assert.equal(m.pairOf("w2"), null);
    assert.deepEqual(m.pairs, []);
    assert.equal(m.dissolve(pair), false);
    assert.equal(m.canPair("w1", "w2"), true);
});

test("removing a member removes the pair and names the survivor", () => {
    const m = new Model();
    const pair = m.createPair("w1", "w2");
    assert.deepEqual(m.removeWindow("w2"), { pair, survivor: "w1" });
    assert.equal(m.pairOf("w1"), null);
    assert.equal(m.removeWindow("w1"), null);
});

test("dissolveAll empties the model and returns what it removed", () => {
    const m = new Model();
    const p = m.createPair("w1", "w2");
    const q = m.createPair("w3", "w4");
    assert.deepEqual(m.dissolveAll(), [p, q]);
    assert.deepEqual(m.pairs, []);
    assert.equal(m.pairOf("w4"), null);
});

// --- Stacks ----------------------------------------------------------------------------

test("stacking makes the joining window the top of the place", () => {
    const m = new Model();
    const s = m.stack("b", "a");
    assert.deepEqual(s.members, ["a", "b"]);
    assert.equal(s.top, "b");
    assert.equal(m.stackOf("a"), s);
    assert.equal(m.topOf("a"), "b");
    assert.equal(m.topOf("x"), "x");
    assert.equal(m.stack("c", "a"), s, "onto any member of an existing stack");
    assert.deepEqual(s.members, ["a", "b", "c"]);
    assert.equal(s.top, "c");
});

test("a stacked or paired window cannot join another place, nor a window its own", () => {
    const m = new Model();
    m.stack("b", "a");
    assert.equal(m.canStack("a", "c"), false);
    assert.equal(m.canStack("a", "a"), false);
    m.createPair("p", "q");
    assert.equal(m.canStack("p", "a"), false);
    assert.equal(m.canStack("c", "p"), true, "an independent window can join a half of a pair");
    assert.throws(() => m.stack("a", "b"));
});

test("stacking onto a half of a pair puts the stack in that half", () => {
    const m = new Model();
    const pair = m.createPair("editor", "browser");
    m.stack("terminal", "browser");
    assert.equal(pair.b, "terminal", "the top stands for the stack in the pair");
    assert.equal(m.pairOf("terminal"), pair);
    assert.equal(m.pairOf("browser"), null);
    assert.equal(m.pairOfPlace("browser"), pair);
    assert.equal(m.partnerOf("editor"), "terminal");
});

test("changing the top moves the pair membership along", () => {
    const m = new Model();
    const pair = m.createPair("editor", "browser");
    const s = m.stack("terminal", "browser");
    assert.equal(m.setTop(s, "browser"), "terminal");
    assert.equal(pair.b, "browser");
    assert.equal(m.pairOf("terminal"), null);
    assert.throws(() => m.setTop(s, "stranger"));
});

test("removing the top promotes another member; a stack of one dissolves", () => {
    const m = new Model();
    const pair = m.createPair("editor", "a");
    m.stack("b", "a");
    m.stack("c", "a");
    let r = m.removeFromStack("c", "a");
    assert.equal(r.top, "a");
    assert.equal(r.dissolved, false);
    assert.equal(pair.b, "a");
    assert.equal(m.stackOf("c"), null);
    r = m.removeFromStack("b");
    assert.equal(r.dissolved, true);
    assert.equal(m.stackOf("a"), null);
    assert.equal(m.stacks.length, 0);
    assert.equal(pair.b, "a", "the window left behind keeps the half of the pair");
    assert.equal(m.removeFromStack("a"), null);
});

test("removing the top without a named successor promotes the member added last", () => {
    const m = new Model();
    m.stack("b", "a");
    m.stack("c", "a");
    assert.equal(m.removeFromStack("c").top, "b");
});

test("only the top of a stack can be paired", () => {
    const m = new Model();
    m.stack("b", "a");
    assert.equal(m.canPair("a", "x"), false);
    assert.equal(m.canPair("b", "x"), true);
    assert.equal(m.canPair("b", "a"), false);
});

test("dissolving all stacks leaves pairs alone", () => {
    const m = new Model();
    const pair = m.createPair("p", "q");
    m.stack("r", "q");
    assert.equal(m.dissolveAllStacks().length, 1);
    assert.equal(m.stackOf("r"), null);
    assert.equal(pair.b, "r", "the top at that moment keeps the half");
    assert.equal(m.pairs.length, 1);
});

test("swapping a pair exchanges the members and keeps each one's share", () => {
    const m = new Model();
    const pair = m.createPair("a", "b", { ratio: 0.3 });
    m.swap(pair);
    assert.deepEqual([pair.a, pair.b], ["b", "a"]);
    assert.ok(Math.abs(pair.ratio - 0.7) < 1e-9);
    assert.equal(m.pairOf("a"), pair);
    assert.equal(m.partnerOf("a"), "b");
});
