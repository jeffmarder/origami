// SPDX-License-Identifier: GPL-2.0-or-later
// Relationship model: which windows are paired. Knows nothing about KWin or geometry
// in pixels; windows are opaque string ids.

export const MIN_RATIO = 0.1;
export const MAX_RATIO = 0.9;

export function clampRatio(ratio) {
    return Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));
}

// Written without class fields or private names: the QML JavaScript engine that runs
// this file inside KWin (Qt 6.11) does not parse them.
export class Model {
    constructor() {
        this._nextId = 1;
        this._pairs = new Map();
        this._byWindow = new Map();
    }

    get pairs() {
        return [...this._pairs.values()];
    }

    pairOf(windowId) {
        return this._byWindow.get(windowId) ?? null;
    }

    partnerOf(windowId) {
        const pair = this.pairOf(windowId);
        if (!pair) {
            return null;
        }
        return pair.a === windowId ? pair.b : pair.a;
    }

    // A window belongs to at most one pair, and a pair holds two windows, never a pair.
    canPair(a, b) {
        return a !== b && !this._byWindow.has(a) && !this._byWindow.has(b);
    }

    // `a` is the first member (left, or top), `b` the second.
    createPair(a, b, { orientation = "horizontal", ratio = 0.5 } = {}) {
        if (!this.canPair(a, b)) {
            throw new Error(`cannot pair ${a} with ${b}`);
        }
        if (orientation !== "horizontal" && orientation !== "vertical") {
            throw new Error(`unknown orientation ${orientation}`);
        }
        const pair = {
            id: this._nextId++,
            a,
            b,
            orientation,
            ratio: clampRatio(ratio),
            suspended: false,
        };
        this._pairs.set(pair.id, pair);
        this._byWindow.set(a, pair);
        this._byWindow.set(b, pair);
        return pair;
    }

    setRatio(pair, ratio) {
        pair.ratio = clampRatio(ratio);
    }

    dissolve(pair) {
        if (!this._pairs.delete(pair.id)) {
            return false;
        }
        this._byWindow.delete(pair.a);
        this._byWindow.delete(pair.b);
        return true;
    }

    // A window went away. Returns the pair it was in and the member left behind.
    removeWindow(windowId) {
        const pair = this.pairOf(windowId);
        if (!pair) {
            return null;
        }
        const survivor = this.partnerOf(windowId);
        this.dissolve(pair);
        return { pair, survivor };
    }

    dissolveAll() {
        const all = this.pairs;
        for (const pair of all) {
            this.dissolve(pair);
        }
        return all;
    }
}
