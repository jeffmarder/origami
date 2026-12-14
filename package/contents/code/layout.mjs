// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Layout resolver: turns a pair's orientation and ratio into two rectangles inside a
// work area. Plain numbers in, plain numbers out.
//
// "horizontal" puts the members side by side, "vertical" one above the other.

import { clampRatio } from "./model.mjs";

const NO_MIN = { width: 0, height: 0 };

function axes(orientation) {
    return orientation === "horizontal"
        ? { pos: "x", size: "width", crossPos: "y", crossSize: "height" }
        : { pos: "y", size: "height", crossPos: "x", crossSize: "width" };
}

// Returns { a, b, ratio } with the ratio actually used, or null when the two minimum
// sizes do not fit in the area.
export function resolvePair(area, orientation, ratio, minA = NO_MIN, minB = NO_MIN) {
    const ax = axes(orientation);
    const extent = area[ax.size];
    const cross = area[ax.crossSize];
    if (minA[ax.size] + minB[ax.size] > extent) {
        return null;
    }
    if (minA[ax.crossSize] > cross || minB[ax.crossSize] > cross) {
        return null;
    }
    let split = Math.round(extent * clampRatio(ratio));
    split = Math.max(split, minA[ax.size]);
    split = Math.min(split, extent - minB[ax.size]);
    // Object.assign, not object spread: the QML JavaScript engine does not parse spread
    // in object literals.
    const a = Object.assign(rect(area), { [ax.size]: split });
    const b = Object.assign(rect(area), { [ax.pos]: area[ax.pos] + split, [ax.size]: extent - split });
    return { a, b, ratio: split / extent };
}

// The ratio implied by where one member's inner edge is now, after the user resized it.
// `member` is "a" or "b".
export function ratioFromMember(area, orientation, member, geometry) {
    const ax = axes(orientation);
    const edge = member === "a" ? geometry[ax.pos] + geometry[ax.size] : geometry[ax.pos];
    return clampRatio((edge - area[ax.pos]) / area[ax.size]);
}

export function rect(r) {
    return { x: r.x, y: r.y, width: r.width, height: r.height };
}

export function sameRect(p, q) {
    return p.x === q.x && p.y === q.y && p.width === q.width && p.height === q.height;
}
