// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Relationship model: which windows are paired and which are stacked. Knows nothing
// about KWin or geometry in pixels; windows are opaque string ids.
//
// A stack is several windows sharing one place, one of them on top. A pair holds two
// windows; when one of them is the top of a stack, the whole stack is in that half of
// the pair. So the members of a pair are always tops, and whoever changes the top of a
// stack has the model move the pair membership along (setTop, removeFromStack).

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
        this._stacks = new Map();
        this._stackByWindow = new Map();
    }

    get stacks() {
        return [...this._stacks.values()];
    }

    stackOf(windowId) {
        return this._stackByWindow.get(windowId) ?? null;
    }

    // The window that stands for `windowId` towards the rest: the top of its stack, or
    // the window itself.
    topOf(windowId) {
        const stack = this.stackOf(windowId);
        return stack ? stack.top : windowId;
    }

    // The pair a window's place is in: its own, or the one its stack's top is in.
    pairOfPlace(windowId) {
        return this.pairOf(this.topOf(windowId));
    }

    canStack(joining, onto) {
        return joining !== onto && !this._stackByWindow.has(joining) && !this._byWindow.has(joining)
            && (this.stackOf(onto) === null || this.stackOf(onto) !== this.stackOf(joining));
    }

    // `joining` joins the place of `onto` and becomes its top. `onto` may be in a stack
    // already, at the top or not, and may be in a pair. `joining` must be independent.
    stack(joining, onto) {
        if (!this.canStack(joining, onto)) {
            throw new Error(`cannot stack ${joining} onto ${onto}`);
        }
        let stack = this.stackOf(onto);
        if (!stack) {
            stack = { id: this._nextId++, members: [onto], top: onto };
            this._stacks.set(stack.id, stack);
            this._stackByWindow.set(onto, stack);
        }
        stack.members.push(joining);
        this._stackByWindow.set(joining, stack);
        this.setTop(stack, joining);
        return stack;
    }

    // Make `windowId` the top of its stack. If the old top was in a pair, the new top
    // takes its position there. Returns the old top.
    setTop(stack, windowId) {
        if (!stack.members.includes(windowId)) {
            throw new Error(`${windowId} is not in stack ${stack.id}`);
        }
        const old = stack.top;
        if (old === windowId) {
            return old;
        }
        stack.top = windowId;
        const pair = this._byWindow.get(old);
        if (pair) {
            this._byWindow.delete(old);
            this._byWindow.set(windowId, pair);
            if (pair.a === old) {
                pair.a = windowId;
            } else {
                pair.b = windowId;
            }
        }
        return old;
    }

    // Take a window out of its stack. If it was the top, `next` (or else the member
    // added last) becomes the top. A stack left with one window is dissolved.
    // Returns { stack, top, dissolved } or null if the window was in no stack.
    removeFromStack(windowId, next = null) {
        const stack = this.stackOf(windowId);
        if (!stack) {
            return null;
        }
        const rest = stack.members.filter(m => m !== windowId);
        if (stack.top === windowId) {
            this.setTop(stack, rest.includes(next) ? next : rest[rest.length - 1]);
        }
        stack.members = rest;
        this._stackByWindow.delete(windowId);
        const dissolved = rest.length < 2;
        if (dissolved) {
            this._stackByWindow.delete(rest[0]);
            this._stacks.delete(stack.id);
        }
        return { stack, top: stack.top, dissolved };
    }

    dissolveStack(stack) {
        for (const m of stack.members) {
            this._stackByWindow.delete(m);
        }
        return this._stacks.delete(stack.id);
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
    // Of a stack only the top can be paired, and not with a member of its own stack.
    canPair(a, b) {
        return a !== b && !this._byWindow.has(a) && !this._byWindow.has(b)
            && this.topOf(a) === a && this.topOf(b) === b;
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

    // The two members change places; each keeps the share of the area it had.
    swap(pair) {
        const a = pair.a;
        pair.a = pair.b;
        pair.b = a;
        pair.ratio = clampRatio(1 - pair.ratio);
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

    dissolveAllStacks() {
        const all = this.stacks;
        for (const stack of all) {
            this.dissolveStack(stack);
        }
        return all;
    }
}
