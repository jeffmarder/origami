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
