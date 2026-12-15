// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import { test } from "node:test";
import assert from "node:assert/strict";
import { Controller } from "../../package/contents/code/controller.mjs";
import { FakeWorkspace } from "./fakes.mjs";
import { makeConfig } from "../../package/contents/code/focus.mjs";

const LEFT = { x: 0, y: 0, width: 960, height: 1080 };
const RIGHT = { x: 960, y: 0, width: 960, height: 1080 };
const FULL = { x: 0, y: 0, width: 1920, height: 1080 };

function setup() {
    const ws = new FakeWorkspace();
    const logs = [];
    const c = new Controller({ workspace: ws, maximizeArea: 2, log: (...a) => logs.push(a.join(" ")) });
    c.start();
    return { ws, c, logs };
}

// A at x=100 and B at x=600, B active, then paired: A left, B right.
function paired() {
    const s = setup();
    s.a = s.ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    s.b = s.ws.open("B", { x: 600, y: 200, width: 640, height: 480 });
    assert.equal(s.c.pairActive(), true);
    return s;
}

test("pairing puts the active and the previous window side by side", () => {
    const { a, b, c } = paired();
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
    assert.equal(c.model.pairs.length, 1);
});

test("the window further left becomes the left member, whichever is active", () => {
    const { ws, c } = setup();
    const a = ws.open("A", { x: 900, y: 0, width: 640, height: 480 });
    const b = ws.open("B", { x: 0, y: 0, width: 640, height: 480 });
    c.pairActive();
    assert.deepEqual(b.frameGeometry, LEFT);
    assert.deepEqual(a.frameGeometry, RIGHT);
});

test("pairing needs two eligible windows", () => {
    const { ws, c } = setup();
    assert.equal(c.pairActive(), false);
    const a = ws.open("A");
    assert.equal(c.pairActive(), false);
    ws.open("dialog", undefined, { transient: true });
    assert.equal(c.pairActive(), false);
    ws.activate(a);
    assert.equal(c.pairActive(), false);
    assert.equal(c.model.pairs.length, 0);
});

test("windows made by the compositor, minimized or on another desktop are not picked", () => {
    const { ws, c } = setup();
    ws.open("internal", undefined, { pid: -1 });
    ws.open("minimized", undefined, { minimized: true });
    ws.open("elsewhere", undefined, { desktops: [{ name: "Desktop 2" }] });
    ws.open("A");
    assert.equal(c.pairActive(), false);
});

test("a paired window is not paired again; the next free window is used", () => {
    const { ws, c, a, b } = paired();
    assert.equal(c.pairActive(), false);
    const d = ws.open("D", { x: 50, y: 0, width: 300, height: 300 });
    const e = ws.open("E", { x: 500, y: 0, width: 300, height: 300 });
    assert.equal(c.pairActive(), true);
    assert.equal(c.model.pairs.length, 2);
    assert.equal(c.model.partnerOf(String(e.internalId)), String(d.internalId));
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
});

test("windows that were maximized are paired and maximized again when separated", () => {
    const { ws, c } = setup();
    const a = ws.open("A");
    a.setMaximize(true, true);
    const b = ws.open("B", { x: 700, y: 100, width: 640, height: 480 });
    c.pairActive();
    assert.equal(a.maximizeMode, 0);
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
    assert.equal(c.model.pairs[0].suspended, false);
    c.unpairActive();
    assert.equal(a.maximizeMode, 3);
    assert.deepEqual(b.frameGeometry, { x: 700, y: 100, width: 640, height: 480 });
});

test("a minimum size shifts the split; members that cannot fit are left alone", () => {
    const { ws, c } = setup();
    const a = ws.open("A");
    const b = ws.open("B", { x: 700, y: 100, width: 1200, height: 480 }, { minSize: { width: 1200, height: 300 } });
    c.pairActive();
    assert.equal(a.frameGeometry.width, 720);
    assert.deepEqual(b.frameGeometry, { x: 720, y: 0, width: 1200, height: 1080 });

    const d = ws.open("D", { x: 0, y: 0, width: 1000, height: 400 }, { minSize: { width: 1000, height: 0 } });
    const e = ws.open("E", { x: 500, y: 0, width: 1000, height: 400 }, { minSize: { width: 1000, height: 0 } });
    c.pairActive();
    assert.equal(c.model.pairs.length, 1);
    assert.deepEqual(d.frameGeometry, { x: 0, y: 0, width: 1000, height: 400 });
    assert.deepEqual(e.frameGeometry, { x: 500, y: 0, width: 1000, height: 400 });
    assert.equal(d.linked + e.linked, 0);
});

test("activating one member raises its partner to just below it", () => {
    const { ws, a, b } = paired();
    const top = ws.open("C");
    assert.equal(ws.order, "A < B < C");
    ws.activate(a);
    assert.equal(ws.order, "C < B < A");
    ws.activate(top);
    ws.activate(b);
    assert.equal(ws.order, "C < A < B");
});

test("nothing is raised when the pair is already on top", () => {
    const { ws, a, b } = paired();
    ws.activate(a);
    const raises = ws.raises;
    ws.activate(b);
    ws.activate(a);
    assert.equal(ws.raises, raises);
});

test("a minimized partner, or one on another desktop, is not raised", () => {
    const { ws, a, b } = paired();
    const top = ws.open("C");
    b.minimized = true;
    ws.activate(a);
    assert.equal(ws.order, "B < C < A");
    b.minimized = false;
    b.desktops = [{ name: "Desktop 2" }];
    ws.activate(top);
    ws.activate(a);
    assert.equal(ws.order, "B < C < A");
});

test("an unrelated window opened on top does not change the pair", () => {
    const { ws, a, b } = paired();
    const sets = a.sets + b.sets;
    const top = ws.open("C", FULL);
    ws.activate(a);
    ws.activate(top);
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
    assert.equal(a.sets + b.sets, sets);
    assert.deepEqual(top.frameGeometry, FULL);
});

test("resizing the left member's edge moves the right member with it", () => {
    const { c, a, b } = paired();
    const seen = [];
    b.frameGeometryChanged.connect(() => seen.push(b.frameGeometry.x));
    a.userResize({ x: 0, y: 0, width: 1200, height: 1080 }, [
        { x: 0, y: 0, width: 1100, height: 1080 },
        { x: 0, y: 0, width: 1200, height: 1080 },
    ]);
    assert.deepEqual(seen, [1100, 1200]);
    assert.deepEqual(b.frameGeometry, { x: 1200, y: 0, width: 720, height: 1080 });
    assert.equal(c.model.pairs[0].ratio, 0.625);
});

test("the divider ends where the pointer was, though the window's geometry trails it", () => {
    const { a, b } = paired();
    a.userResizeLagging([
        { x: 0, y: 0, width: 1000, height: 1080 },
        { x: 0, y: 0, width: 1100, height: 1080 },
        { x: 0, y: 0, width: 1160, height: 1080 },
    ]);
    assert.deepEqual(a.frameGeometry, { x: 0, y: 0, width: 1160, height: 1080 });
    assert.deepEqual(b.frameGeometry, { x: 1160, y: 0, width: 760, height: 1080 });
});

test("resizing the right member's edge moves the left member with it", () => {
    const { a, b } = paired();
    b.userResize({ x: 480, y: 0, width: 1440, height: 1080 });
    assert.deepEqual(a.frameGeometry, { x: 0, y: 0, width: 480, height: 1080 });
});

test("the dragged window is not touched mid-drag and is squared up at the end", () => {
    const { a, b } = paired();
    const sets = a.sets;
    // The user drags the bottom-right corner: narrower and shorter.
    a.resize = true;
    a.interactiveMoveResizeStarted.emit();
    a.geometry = { x: 0, y: 0, width: 800, height: 700 };
    a.interactiveMoveResizeStepped.emit();
    assert.equal(a.sets, sets);
    assert.equal(b.frameGeometry.x, 800);
    a.resize = false;
    a.interactiveMoveResizeFinished.emit();
    assert.deepEqual(a.frameGeometry, { x: 0, y: 0, width: 800, height: 1080 });
    assert.deepEqual(b.frameGeometry, { x: 800, y: 0, width: 1120, height: 1080 });
});

test("a resize cannot squeeze the partner below its minimum size", () => {
    const { ws, c } = setup();
    const a = ws.open("A", { x: 0, y: 0, width: 600, height: 400 });
    const b = ws.open("B", { x: 700, y: 0, width: 600, height: 400 }, { minSize: { width: 500, height: 0 } });
    c.pairActive();
    a.userResize({ x: 0, y: 0, width: 1700, height: 1080 });
    assert.deepEqual(a.frameGeometry, { x: 0, y: 0, width: 1420, height: 1080 });
    assert.deepEqual(b.frameGeometry, { x: 1420, y: 0, width: 500, height: 1080 });
});

test("maximizing a member suspends the pair and restoring brings it back", () => {
    const { ws, c, a, b } = paired();
    const pair = c.model.pairs[0];
    a.setMaximize(true, true);
    assert.equal(pair.suspended, true);
    assert.deepEqual(a.frameGeometry, FULL);
    assert.deepEqual(b.frameGeometry, RIGHT);
    const raises = ws.raises;
    ws.activate(a);
    assert.equal(ws.raises, raises, "a suspended pair is not raised together");
    a.setMaximize(false, false);
    assert.equal(pair.suspended, false);
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
});

test("fullscreen suspends the pair as well", () => {
    const { c, a } = paired();
    a.fullScreen = true;
    a.fullScreenChanged.emit();
    assert.equal(c.model.pairs[0].suspended, true);
    a.fullScreen = false;
    a.fullScreenChanged.emit();
    assert.equal(c.model.pairs[0].suspended, false);
});

test("closing a member expands the other and removes the pair", () => {
    for (const closeLeft of [true, false]) {
        const { ws, c, a, b } = paired();
        const [gone, kept] = closeLeft ? [a, b] : [b, a];
        ws.close(gone);
        assert.equal(c.model.pairs.length, 0);
        assert.equal(kept.maximizeMode, 3);
        assert.deepEqual(kept.frameGeometry, FULL);
        assert.equal(kept.linked, 0);
        assert.equal(c.windows.size + c.before.size + c.links.size, 0);
    }
});

test("the expanded survivor un-maximizes to where it was before the pair", () => {
    const { ws, a, b } = paired();
    ws.close(a);
    b.setMaximize(false, false);
    assert.deepEqual(b.frameGeometry, { x: 600, y: 200, width: 640, height: 480 });
});

test("a survivor that was maximized before the pair is simply maximized again", () => {
    const { ws, c } = setup();
    const a = ws.open("A");
    a.setMaximize(true, true);
    const b = ws.open("B", { x: 700, y: 100, width: 640, height: 480 });
    c.pairActive();
    ws.close(b);
    assert.equal(a.maximizeMode, 3);
    // The script saw it being maximized, so it knows where it floated.
    a.setMaximize(false, false);
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 640, height: 480 });
});

test("a survivor that was already maximized when the script started keeps its half", () => {
    const ws = new FakeWorkspace();
    const a = ws.open("A");
    a.setMaximize(true, true);
    const c = new Controller({ workspace: ws, maximizeArea: 2 });
    c.start();
    const b = ws.open("B", { x: 700, y: 100, width: 640, height: 480 });
    c.pairActive();
    const sets = a.sets;
    ws.close(b);
    assert.equal(a.maximizeMode, 3);
    assert.equal(a.sets, sets, "no floating geometry is known, none is written");
});

test("a member sent to another desktop takes its partner along and stays paired", () => {
    const { ws, c, a, b } = paired();
    const second = { name: "Desktop 2" };
    a.desktops = [second];
    assert.deepEqual(b.desktops, [second]);
    assert.equal(c.model.pairs.length, 1);
    // The other way round, and back.
    b.desktops = [ws.currentDesktop];
    assert.deepEqual(a.desktops, [ws.currentDesktop]);
    // Still a working pair: raised together.
    const top = ws.open("C");
    ws.activate(a);
    assert.equal(ws.order, "C < B < A");
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
    assert.ok(top);
});

test("a member sent to another output takes the pair there", () => {
    const { ws, c, a, b } = paired();
    const second = ws.addOutput("fake-1", { x: 1920, y: 0, width: 2560, height: 1440 });
    b.sendToOutput(second);
    assert.equal(c.model.pairs.length, 1);
    assert.deepEqual(a.frameGeometry, { x: 1920, y: 0, width: 1280, height: 1440 });
    assert.deepEqual(b.frameGeometry, { x: 3200, y: 0, width: 1280, height: 1440 });
    assert.equal(a.output, second);
    // And back, led by the other member.
    a.sendToOutput(ws.output);
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
});

test("a maximized member sent to another output brings the pair along when restored", () => {
    const { ws, a, b } = paired();
    const second = ws.addOutput("fake-1", { x: 1920, y: 0, width: 1920, height: 1080 });
    a.setMaximize(true, true);
    a.sendToOutput(second);
    assert.deepEqual(b.frameGeometry, RIGHT, "nothing moves while the pair is suspended");
    a.restoreGeometry = { x: 1920, y: 0, width: 960, height: 1080 };
    a.setMaximize(false, false);
    assert.deepEqual(a.frameGeometry, { x: 1920, y: 0, width: 960, height: 1080 });
    assert.deepEqual(b.frameGeometry, { x: 2880, y: 0, width: 960, height: 1080 });
});

test("a member put on all desktops takes its partner along", () => {
    const { a, b } = paired();
    a.onAllDesktops = true;
    a.desktops = [];
    assert.equal(b.onAllDesktops, true);
    a.onAllDesktops = false;
    const second = { name: "Desktop 2" };
    a.desktops = [second];
    assert.equal(b.onAllDesktops, false);
    assert.deepEqual(b.desktops, [second]);
});

test("after separating, windows change desktop on their own again", () => {
    const { c, a, b } = paired();
    c.unpairActive();
    a.desktops = [{ name: "Desktop 2" }];
    assert.equal(b.desktops[0].name, "Desktop 1");
});

test("closing an unpaired window changes nothing", () => {
    const { ws, c, a, b } = paired();
    const other = ws.open("C");
    ws.close(other);
    assert.equal(c.model.pairs.length, 1);
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
});

test("dragging a member away dissolves the pair and expands the other", () => {
    const { c, a, b } = paired();
    b.userMove(300, 200); // held in the middle of its title bar
    assert.equal(c.model.pairs.length, 0);
    // Back to the size it had before the pair, still under the pointer at the same
    // relative spot: pointer at 780, half of 640 to its left.
    assert.deepEqual(b.frameGeometry, { x: 460, y: 200, width: 640, height: 480 });
    assert.equal(a.maximizeMode, 3);
    assert.equal(a.linked + b.linked, 0);
    a.setMaximize(false, false);
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 640, height: 480 });
});

test("a member taken by native tiling releases the pair without moving anything", () => {
    const { c, a, b } = paired();
    const sets = a.sets + b.sets;
    a.tile = {};
    a.tileChanged.emit();
    assert.equal(c.model.pairs.length, 0);
    assert.equal(a.sets + b.sets, sets);
    assert.equal(b.maximizeMode, 0);
});

test("separating a pair puts both windows back where they were", () => {
    const { c, a, b } = paired();
    assert.equal(c.unpairActive(), true);
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 640, height: 480 });
    assert.deepEqual(b.frameGeometry, { x: 600, y: 200, width: 640, height: 480 });
    assert.equal(c.model.pairs.length, 0);
    assert.equal(a.linked + b.linked, 0);
    assert.equal(c.unpairActive(), false);
});

test("separating leaves a member the user has maximized as it is", () => {
    const { c, a, b } = paired();
    b.setMaximize(true, true);
    c.unpairActive();
    assert.equal(b.maximizeMode, 3);
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 640, height: 480 });
});

test("dissolve all separates every pair and closes no window", () => {
    const { ws, c, a, b } = paired();
    const d = ws.open("D", { x: 10, y: 10, width: 300, height: 300 });
    const e = ws.open("E", { x: 400, y: 10, width: 300, height: 300 });
    c.pairActive();
    c.dissolveAll();
    assert.equal(c.model.pairs.length, 0);
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 640, height: 480 });
    assert.deepEqual(e.frameGeometry, { x: 400, y: 10, width: 300, height: 300 });
    assert.equal(ws.stackingOrder.length, 4);
    assert.equal([a, b, d, e].reduce((n, w) => n + w.linked, 0), 0);
});

test("stopping disconnects everything and leaves windows where they are", () => {
    const { ws, c, a, b } = paired();
    c.stop();
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
    assert.equal(a.allLinked + b.allLinked, 0);
    assert.equal(ws.windowActivated.count + ws.windowRemoved.count + ws.windowAdded.count, 0);
    const raises = ws.raises;
    ws.open("C");
    ws.activate(a);
    assert.equal(ws.raises, raises);
});

test("windows already open when the script starts can be paired", () => {
    const ws = new FakeWorkspace();
    const a = ws.open("A", { x: 0, y: 0, width: 300, height: 300 });
    const b = ws.open("B", { x: 500, y: 0, width: 300, height: 300 });
    const c = new Controller({ workspace: ws, maximizeArea: 2 });
    c.start();
    assert.equal(c.pairActive(), true);
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
});

// --- Focus -------------------------------------------------------------------------

function focused(config = {}) {
    const ws = new FakeWorkspace();
    const c = new Controller({ workspace: ws, maximizeArea: 2, config: makeConfig(config) });
    c.start();
    return { ws, c };
}

test("with Focus on, an ordinary new window opens maximized", () => {
    const { ws } = focused();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    assert.equal(a.maximizeMode, 3);
    assert.deepEqual(a.frameGeometry, FULL);
    a.setMaximize(false, false);
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 640, height: 480 }, "it un-maximizes to the size it opened with");
});

test("a window whose class is on the float list is left alone", () => {
    const { ws } = focused();
    const d = ws.open("Dolphin", undefined, { resourceClass: "org.kde.dolphin" });
    assert.equal(d.maximizeMode, 0);
    assert.equal(d.sets, 0);
});

test("dialogs, fixed-size windows and the compositor's own surfaces are left alone", () => {
    const { ws } = focused();
    for (const props of [{ transient: true }, { maximizable: false }, { resizeable: false },
        { pid: -1 }, { specialWindow: true }, { normalWindow: false }]) {
        assert.equal(ws.open("w", undefined, props).maximizeMode, 0, JSON.stringify(props));
    }
});

test("a window that arrives fullscreen or minimized is left alone", () => {
    const { ws } = focused();
    assert.equal(ws.open("F", undefined, { fullScreen: true }).maximizeMode, 0);
    assert.equal(ws.open("M", undefined, { minimized: true }).maximizeMode, 0);
});

test("windows already open when the script starts are not maximized", () => {
    const ws = new FakeWorkspace();
    const a = ws.open("A");
    new Controller({ workspace: ws, maximizeArea: 2, config: makeConfig() }).start();
    assert.equal(a.maximizeMode, 0);
});

test("with Focus off nothing is maximized", () => {
    const { ws } = focused({ focus: false });
    assert.equal(ws.open("A").maximizeMode, 0);
});

test("a settings change applies to windows opened afterwards only", () => {
    const { ws, c } = focused();
    const a = ws.open("A");
    c.setConfig(makeConfig({ floatClasses: "org.example.app" }));
    const b = ws.open("B");
    assert.equal(a.maximizeMode, 3);
    assert.equal(b.maximizeMode, 0);
    c.setConfig(makeConfig({ focus: false, floatClasses: "" }));
    assert.equal(ws.open("C").maximizeMode, 0);
});

test("a new maximized window opens over a pair without disturbing it", () => {
    const { ws, c } = focused({ floatClasses: "floaty" });
    const a = ws.open("A", { x: 0, y: 0, width: 600, height: 400 }, { resourceClass: "floaty" });
    const b = ws.open("B", { x: 700, y: 0, width: 600, height: 400 }, { resourceClass: "floaty" });
    c.pairActive();
    const sets = a.sets + b.sets;
    const top = ws.open("C");
    assert.equal(top.maximizeMode, 3);
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
    assert.equal(a.sets + b.sets, sets);
    assert.equal(c.model.pairs[0].suspended, false);
    ws.activate(a);
    assert.equal(ws.order, "C < B < A");
});

test("two windows that Focus maximized can be paired and go back to maximized", () => {
    const { ws, c } = focused();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    const b = ws.open("B", { x: 300, y: 100, width: 640, height: 480 });
    assert.equal(c.pairActive(), true);
    assert.equal(a.frameGeometry.width + b.frameGeometry.width, 1920);
    assert.equal(a.maximizeMode + b.maximizeMode, 0);
    c.unpairActive();
    assert.equal(a.maximizeMode, 3);
    assert.equal(b.maximizeMode, 3);
});

// --- Hardening ---------------------------------------------------------------------

test("a panel appearing or going re-lays the pair in the new working area", () => {
    const { ws, c, a, b } = paired();
    ws.setArea({ x: 0, y: 0, width: 1920, height: 1036 });
    assert.deepEqual(a.frameGeometry, { x: 0, y: 0, width: 960, height: 1036 });
    assert.deepEqual(b.frameGeometry, { x: 960, y: 0, width: 960, height: 1036 });
    ws.setArea({ x: 0, y: 0, width: 1920, height: 1080 });
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
    ws.setArea({ x: 60, y: 30, width: 1860, height: 1050 });
    assert.deepEqual(a.frameGeometry, { x: 60, y: 30, width: 930, height: 1050 });
    assert.deepEqual(b.frameGeometry, { x: 990, y: 30, width: 930, height: 1050 });
    assert.equal(c.model.pairs.length, 1);
});

test("the pair keeps its ratio when the working area changes", () => {
    const { ws, a, b } = paired();
    a.userResize({ x: 0, y: 0, width: 1440, height: 1080 });
    ws.setArea({ x: 0, y: 0, width: 1920, height: 1000 });
    assert.deepEqual(a.frameGeometry, { x: 0, y: 0, width: 1440, height: 1000 });
    assert.deepEqual(b.frameGeometry, { x: 1440, y: 0, width: 480, height: 1000 });
});

test("a member moved by other means while the area is unchanged is not pulled back", () => {
    const { a, b } = paired();
    const sets = a.sets + b.sets;
    a.geometry = { x: 40, y: 40, width: 960, height: 1080 };
    a.frameGeometryChanged.emit();
    assert.equal(a.sets + b.sets, sets);
    assert.equal(a.frameGeometry.x, 40);
});

test("a working-area change during a drag, or while suspended, waits", () => {
    const { ws, a, b } = paired();
    a.resize = true;
    a.interactiveMoveResizeStarted.emit();
    const sets = b.sets;
    ws.setArea({ x: 0, y: 0, width: 1920, height: 1036 });
    assert.equal(b.sets, sets, "nothing is written mid-drag");
    a.resize = false;
    a.interactiveMoveResizeFinished.emit();
    assert.equal(a.frameGeometry.height, 1036);
    assert.equal(b.frameGeometry.height, 1036);

    a.setMaximize(true, true);
    ws.setArea({ x: 0, y: 0, width: 1920, height: 1080 });
    a.restoreGeometry = { x: 0, y: 1, width: 960, height: 1036 };
    a.setMaximize(false, false);
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
});

test("a screen size change re-lays pairs even if KWin moved no member", () => {
    const { ws, a, b } = paired();
    ws.area = ws.output.area = { x: 0, y: 0, width: 2560, height: 1440 };
    ws.virtualScreenGeometryChanged.emit();
    assert.deepEqual(a.frameGeometry, { x: 0, y: 0, width: 1280, height: 1440 });
    assert.deepEqual(b.frameGeometry, { x: 1280, y: 0, width: 1280, height: 1440 });
});

test("a working area too small for the members releases the pair", () => {
    const { ws, c } = setup();
    const a = ws.open("A", { x: 0, y: 0, width: 900, height: 400 }, { minSize: { width: 900, height: 0 } });
    const b = ws.open("B", { x: 950, y: 0, width: 900, height: 400 }, { minSize: { width: 900, height: 0 } });
    c.pairActive();
    assert.equal(c.model.pairs.length, 1);
    ws.setArea({ x: 200, y: 0, width: 1720, height: 1080 });
    assert.equal(c.model.pairs.length, 0);
    assert.equal(a.linked + b.linked, 0);
});

test("pairing maximized windows does not pass through a suspended state", () => {
    const ws = new FakeWorkspace();
    const logs = [];
    const c = new Controller({ workspace: ws, maximizeArea: 2, log: (...x) => logs.push(x.join(" ")) });
    c.start();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    const b = ws.open("B", { x: 300, y: 100, width: 640, height: 480 });
    a.setMaximize(true, true);
    b.setMaximize(true, true);
    ws.deferred = [];
    c.pairActive();
    ws.flush();
    assert.deepEqual(logs.filter(l => /suspended|resumed/.test(l)), []);
    assert.equal(c.model.pairs[0].suspended, false);
    // The user maximizing a member afterwards still suspends it.
    a.setMaximize(true, true);
    ws.flush();
    assert.equal(c.model.pairs[0].suspended, true);
});

test("nothing is written to a window that is being destroyed", () => {
    const { ws, c, a, b } = paired();
    const top = ws.open("C");
    b.deleted = true; // KWin marks it before windowRemoved arrives
    const sets = a.sets + b.sets, raises = ws.raises;
    ws.activate(a);
    c.apply(c.model.pairs[0]);
    ws.setArea({ x: 0, y: 0, width: 1920, height: 1000 });
    assert.equal(b.sets, 0 + (sets - a.sets), "the dying window is not written to");
    assert.equal(ws.raises, raises, "and not raised");
    assert.ok(top);
});

// A controller whose deferred work runs when the test says so, as it does in KWin.
function deferring() {
    const ws = new FakeWorkspace();
    const queue = [];
    const c = new Controller({ workspace: ws, maximizeArea: 2, defer: f => queue.push(f) });
    c.start();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    const b = ws.open("B", { x: 600, y: 200, width: 640, height: 480 });
    c.pairActive();
    const later = () => { while (queue.length) queue.shift()(); };
    return { ws, c, a, b, queue, later };
}

test("the output a pair is on is switched off: the pair ends up on the other, on screen", () => {
    const { ws, a, b, later } = deferring();
    const second = ws.addOutput("fake-1", { x: 1920, y: 0, width: 1920, height: 1080 });
    b.sendToOutput(second);
    later();
    assert.deepEqual(b.frameGeometry, { x: 2880, y: 0, width: 960, height: 1080 });
    ws.removeOutput(second);
    later();
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
});

test("several changes in one go cause one re-layout", () => {
    const { ws, a, b, queue, later } = deferring();
    const second = ws.addOutput("fake-1", { x: 1920, y: 0, width: 1920, height: 1080 });
    b.sendToOutput(second);
    later();
    ws.removeOutput(second);
    assert.equal(queue.length, 1);
    later();
    assert.equal(queue.length, 0);
    assert.deepEqual(a.frameGeometry, LEFT);
});

test("a re-layout that is still waiting is dropped when the pair goes away", () => {
    const { ws, c, a, b, later } = deferring();
    ws.setArea({ x: 0, y: 0, width: 1920, height: 1036 });
    c.unpairActive();
    const sets = a.sets + b.sets;
    later();
    assert.equal(a.sets + b.sets, sets);
});

// --- Separating under Focus --------------------------------------------------------

// Reported from the first live trial: after dragging a member out of a pair and pairing
// the two again, "separate" maximized one window and left the other at half width.
// The dragged-out window had kept its half-pair shape, and that was restored as its
// state from before the pair.
test("with Focus on, separating maximizes both members whatever shape they had", () => {
    const { ws, c } = focused();
    const konsole = ws.open("Konsole", { x: 100, y: 100, width: 800, height: 500 });
    const kate = ws.open("Kate", { x: 200, y: 150, width: 900, height: 600 });
    c.pairActive();
    kate.userMove(300, 200); // dragged out; Konsole is maximized
    assert.equal(konsole.maximizeMode, 3);
    ws.activate(konsole);
    ws.activate(kate);
    c.pairActive();
    c.unpairActive();
    assert.equal(konsole.maximizeMode, 3);
    assert.equal(kate.maximizeMode, 3);
});

test("with Focus on, dissolve all maximizes every member", () => {
    const { ws, c } = focused();
    const ws4 = ["A", "B", "C", "D"].map((n, i) => ws.open(n, { x: 100 * i, y: 50, width: 700, height: 500 }));
    for (const w of ws4) {
        w.setMaximize(false, false); // the user had un-maximized them all
    }
    ws.activate(ws4[0]); ws.activate(ws4[1]); c.pairActive();
    ws.activate(ws4[2]); ws.activate(ws4[3]); c.pairActive();
    assert.equal(c.model.pairs.length, 2);
    c.dissolveAll();
    assert.deepEqual(ws4.map(w => w.maximizeMode), [3, 3, 3, 3]);
});

test("a separated window un-maximizes to where it was before the pair", () => {
    const { ws, c } = focused();
    const a = ws.open("A", { x: 100, y: 100, width: 800, height: 500 });
    const b = ws.open("B", { x: 200, y: 150, width: 900, height: 600 });
    a.setMaximize(false, false);
    b.setMaximize(false, false);
    c.pairActive();
    c.unpairActive();
    a.setMaximize(false, false);
    b.setMaximize(false, false);
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 800, height: 500 });
    assert.deepEqual(b.frameGeometry, { x: 200, y: 150, width: 900, height: 600 });
});

test("a separated window on the float list goes back to its place, not maximized", () => {
    const { ws, c } = focused();
    const d = ws.open("Dolphin", { x: 100, y: 100, width: 800, height: 500 }, { resourceClass: "org.kde.dolphin" });
    const a = ws.open("A", { x: 200, y: 150, width: 900, height: 600 });
    c.pairActive();
    c.unpairActive();
    assert.equal(d.maximizeMode, 0);
    assert.deepEqual(d.frameGeometry, { x: 100, y: 100, width: 800, height: 500 });
    assert.equal(a.maximizeMode, 3);
});

// --- Floating geometry -------------------------------------------------------------

test("a Focus-maximized window dragged out of a pair gets its floating size back", () => {
    const { ws, c } = focused();
    const a = ws.open("A", { x: 100, y: 100, width: 800, height: 500 });
    const b = ws.open("B", { x: 200, y: 150, width: 900, height: 600 });
    assert.equal(b.maximizeMode, 3);
    c.pairActive();
    const dragged = b.frameGeometry.x === 960 ? b : a;
    const size = dragged === b ? [900, 600] : [800, 500];
    dragged.userMove(400, 300);
    assert.deepEqual([dragged.frameGeometry.width, dragged.frameGeometry.height], size);
    assert.equal(dragged.frameGeometry.y, 300);
    assert.equal(dragged.maximizeMode, 0);
});

test("a window dragged out by keyboard, pointer elsewhere, keeps its left edge", () => {
    const { ws, a, b } = paired();
    b.move = true;
    b.interactiveMoveResizeStarted.emit();
    b.geometry = { ...b.geometry, x: 500, y: 100 };
    ws.cursorPos = { x: 5, y: 5 };
    b.interactiveMoveResizeStepped.emit(b.geometry);
    b.move = false;
    b.interactiveMoveResizeFinished.emit();
    assert.deepEqual(b.frameGeometry, { x: 500, y: 100, width: 640, height: 480 });
    assert.equal(a.maximizeMode, 3);
});

test("maximizing a member of a pair does not overwrite where it floated", () => {
    const { ws, c } = focused();
    const a = ws.open("A", { x: 100, y: 100, width: 800, height: 500 });
    const b = ws.open("B", { x: 200, y: 150, width: 900, height: 600 });
    c.pairActive();
    a.setMaximize(true, true); // the user suspends the pair
    a.setMaximize(false, false);
    ws.close(b);
    a.setMaximize(false, false);
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 800, height: 500 });
});

test("stopping stops watching every window", () => {
    const { ws, c } = focused();
    const a = ws.open("A");
    ws.open("B");
    assert.equal(a.allLinked, 6);
    c.stop();
    assert.equal(a.allLinked, 0);
});

// --- A pair in the window switcher ---------------------------------------------------

function switching(config = { pairSwitcher: true, focus: false }) {
    const ws = new FakeWorkspace();
    const registry = { entries: {} };
    const c = new Controller({ workspace: ws, maximizeArea: 2, config: makeConfig(config), registry });
    c.start();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    const b = ws.open("B", { x: 600, y: 200, width: 640, height: 480 });
    c.pairActive();
    return { ws, c, a, b, registry };
}

test("the switcher layout can look up each member's partner and side", () => {
    const { a, b, registry } = switching();
    assert.equal(registry.entries[a.internalId].window, a);
    assert.equal(registry.entries[a.internalId].partner, b);
    assert.equal(registry.entries[a.internalId].first, true);
    assert.equal(registry.entries[b.internalId].partner, a);
    assert.equal(registry.entries[b.internalId].first, false);
});

test("a pair takes one switcher entry: the member used last", () => {
    const { ws, a, b } = switching();
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher], [true, false], "B was active when paired");
    ws.activate(a);
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher], [false, true]);
    const other = ws.open("C");
    assert.equal(other.skipSwitcher, false);
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher], [false, true], "an unrelated window changes nothing");
});

test("without the setting no window is hidden from the switcher", () => {
    const { ws, c, a, b, registry } = switching({ pairSwitcher: false, focus: false });
    ws.activate(a);
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher], [false, false]);
    assert.deepEqual(registry.entries, {}, "and the layout draws them as two windows");
    c.setConfig(makeConfig({ pairSwitcher: true, focus: false }));
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher], [false, true], "switching it on applies to existing pairs");
    c.setConfig(makeConfig({ pairSwitcher: false, focus: false }));
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher], [false, false]);
});

test("a suspended pair is two switcher entries again", () => {
    const { a, b, registry } = switching();
    a.setMaximize(true, true);
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher], [false, false]);
    assert.deepEqual(registry.entries, {});
    a.setMaximize(false, false);
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher], [true, false]);
    assert.equal(registry.entries[a.internalId].partner, b);
});

test("every way a pair ends gives both windows their switcher entry back", () => {
    const endings = {
        separate: ({ c }) => c.unpairActive(),
        dissolveAll: ({ c }) => c.dissolveAll(),
        dragOut: ({ b }) => b.userMove(300, 200),
        nativeTile: ({ a }) => { a.tile = {}; a.tileChanged.emit(); },
        stop: ({ c }) => c.stop(),
        close: ({ ws, b }) => ws.close(b),
    };
    for (const [name, end] of Object.entries(endings)) {
        const s = switching();
        end(s);
        assert.equal(s.a.skipSwitcher, false, name);
        if (name !== "close") {
            assert.equal(s.b.skipSwitcher, false, name);
        }
        assert.deepEqual(s.registry.entries, {}, name);
    }
});

test("the switch shortcut moves the focus to the other member", () => {
    const { ws, c, a, b } = switching();
    assert.equal(ws.activeWindow, b);
    assert.equal(c.switchInPair(), true);
    assert.equal(ws.activeWindow, a);
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher], [false, true]);
});

test("the switch shortcut does nothing for an unpaired window", () => {
    const { ws, c } = switching();
    ws.open("C");
    assert.equal(c.switchInPair(), false);
});

test("the layout is told whether to highlight both members", () => {
    const { c, registry } = switching();
    assert.equal(registry.highlight, true);
    c.setConfig(makeConfig({ pairSwitcher: true, pairHighlight: false, focus: false }));
    assert.equal(registry.highlight, false);
});

// --- A member that changes its own size ------------------------------------------------

test("a member that resizes itself is put back in its place", () => {
    const { b } = paired();
    b.selfResize(1900, 1000);
    assert.deepEqual(b.frameGeometry, RIGHT);
});

test("a size within a pixel of its place is left alone", () => {
    const { b } = paired();
    const sets = b.sets;
    b.geometry = { x: 960.6, y: 0, width: 959.4, height: 1080 };
    b.frameGeometryChanged.emit();
    assert.equal(b.sets, sets);
});

test("a member that will not stay in its place is left after three tries", () => {
    const { b } = paired();
    b.stubborn = { width: 1900, height: 1000 };
    const start = b.sets;
    for (let i = 0; i < 6; i++) {
        b.selfResize(1900, 1000 - i);
    }
    assert.equal(b.sets - start, 3, "three tries, then no more writes");
    b.stubborn = null;
    b.selfResize(960, 1080); // back in its place: the count starts again
    b.selfResize(1900, 1000);
    assert.deepEqual(b.frameGeometry, RIGHT);
});

test("a window that was maximized from the start ends in its half when paired", () => {
    const ws = new FakeWorkspace();
    ws.deferred = [];
    const c = new Controller({ workspace: ws, maximizeArea: 2 });
    c.start();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    const m = ws.open("M", { x: 0, y: 0, width: 1920, height: 1080 });
    m.maximizeMode = 3;
    m.ownSize = { width: 1332, height: 1024 };
    c.pairActive();
    ws.flush(); // the un-maximize happens now, and M takes its own size
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(m.frameGeometry, RIGHT);
    assert.equal(c.model.pairs[0].suspended, false);
});

// --- Choosing the partner ------------------------------------------------------------

function choosing(config = { focus: false }) {
    const ws = new FakeWorkspace();
    const shown = [];
    const registry = { entries: {}, chooser: { show: request => shown.push(request) } };
    const c = new Controller({ workspace: ws, maximizeArea: 2, config: makeConfig(config), registry });
    c.start();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    const b = ws.open("B", { x: 300, y: 100, width: 640, height: 480 });
    const d = ws.open("D", { x: 500, y: 100, width: 640, height: 480 });
    return { ws, c, a, b, d, shown, registry };
}

test("with the chooser the pair shortcut asks, listing the most recently used first", () => {
    const { c, a, b, d, shown } = choosing();
    assert.equal(c.pairActive(), true);
    assert.equal(c.model.pairs.length, 0, "nothing is paired until a window is picked");
    assert.equal(shown.length, 1);
    assert.equal(shown[0].active, d);
    assert.deepEqual(shown[0].candidates, [b, a]);
});

test("picking a window pairs it with the window the chooser was opened for", () => {
    const { ws, c, a, b, d, shown } = choosing();
    c.pairActive();
    ws.activate(b); // focus moved on while the chooser was open
    assert.equal(shown[0].pick(a), true);
    const [pair] = c.model.pairs;
    assert.deepEqual([pair.a, pair.b].sort(), [a.internalId, d.internalId].sort());
    assert.ok(!c.model.pairOf(b.internalId));
});

test("the chooser lists no dialogs, paired, minimized or other-desktop windows", () => {
    const { ws, c, a, b, d, shown } = choosing();
    const e = ws.open("E");
    const f = ws.open("F");
    c.pair(f, e);
    b.minimized = true;
    a.desktops = [{ name: "Desktop 2" }];
    ws.open("Dialog", undefined, { transient: true });
    const g = ws.open("G");
    c.pairActive();
    assert.deepEqual(shown[0].candidates, [d]);
    assert.ok(g);
});

test("a pick that is no longer possible pairs nothing", () => {
    const { ws, c, a, b, shown } = choosing();
    c.pairActive();
    ws.close(a);
    assert.equal(shown[0].pick(a), false);
    assert.equal(c.model.pairs.length, 0);
    c.pairActive();
    shown[1].pick(b);
    assert.equal(c.model.pairs.length, 1);
    assert.equal(shown[1].pick(b), false, "picking twice does not pair twice");
});

test("with no window to pair with the chooser does not open", () => {
    const ws = new FakeWorkspace();
    const shown = [];
    const c = new Controller({ workspace: ws, maximizeArea: 2, registry: { entries: {}, chooser: { show: r => shown.push(r) } } });
    c.start();
    ws.open("A");
    assert.equal(c.pairActive(), false);
    assert.equal(shown.length, 0);
});

test("with the setting off, or without the effect, the previous window is the partner", () => {
    const off = choosing({ focus: false, pairChooser: false });
    assert.equal(off.c.pairActive(), true);
    assert.equal(off.shown.length, 0);
    assert.equal(off.c.model.pairs.length, 1);
    const none = choosing();
    none.registry.chooser = null;
    assert.equal(none.c.pairActive(), true);
    assert.equal(none.c.model.pairs.length, 1);
});

// --- Stacks ----------------------------------------------------------------------------

const sid = w => String(w.internalId);
// The right half without the strip of tabs above it.
const BODY = { x: 960, y: 30, width: 960, height: 1050 };
const RIGHT_STRIP = { x: 960, y: 0, width: 960, height: 30 };
// The whole working area without the strip of tabs.
const FILL = { x: 0, y: 30, width: 1920, height: 1050 };
const FILL_STRIP = { x: 0, y: 0, width: 1920, height: 30 };

// A | B paired, then C opened floating and stacked onto B's half (no chooser in tests:
// the place is that of the window active before, which is B).
function stackedInPair() {
    const s = paired();
    s.cGeometry = { x: 300, y: 300, width: 500, height: 400 };
    s.d = s.ws.open("C", s.cGeometry);
    assert.equal(s.c.stackActive(), true);
    return s;
}

test("stacking onto a half of a pair gives the window that half and shows it", () => {
    const { ws, c, a, b, d } = stackedInPair();
    assert.deepEqual(d.frameGeometry, BODY);
    assert.deepEqual(b.frameGeometry, BODY, "the member underneath keeps the place");
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.equal(c.model.pairs.length, 1);
    assert.equal(c.model.partnerOf(sid(a)), sid(d));
    assert.equal(ws.activeWindow, d);
});

test("a window in a pair or a stack cannot be stacked again", () => {
    const { ws, c, a, d } = stackedInPair();
    assert.equal(c.stackActive(), false);
    ws.activate(a);
    assert.equal(c.stackActive(), false);
    assert.deepEqual(d.frameGeometry, BODY);
});

test("activating a member underneath makes it the one in the pair", () => {
    const { ws, c, a, b, d } = stackedInPair();
    ws.activate(b);
    assert.equal(c.model.partnerOf(sid(a)), sid(b));
    assert.deepEqual(b.frameGeometry, BODY);
    assert.deepEqual(d.frameGeometry, BODY);
    assert.equal(ws.stackingOrder.at(-1), b);
    assert.equal(ws.stackingOrder.at(-2), a, "the partner is raised with it");
});

test("resizing the pair resizes every window of the stack", () => {
    const { ws, a, b, d } = stackedInPair();
    a.userResize({ x: 0, y: 0, width: 700, height: 1080 });
    const right = { x: 700, y: 30, width: 1220, height: 1050 };
    assert.deepEqual(d.frameGeometry, right);
    assert.deepEqual(b.frameGeometry, right);
    ws.activate(d);
    d.userResize({ x: 800, y: 30, width: 1120, height: 1050 });
    assert.deepEqual(a.frameGeometry, { x: 0, y: 0, width: 800, height: 1080 });
    assert.deepEqual(b.frameGeometry, { x: 800, y: 30, width: 1120, height: 1050 });
});

test("closing the showing member shows the next one and keeps the pair", () => {
    const { ws, c, a, b, d } = stackedInPair();
    ws.close(d);
    assert.equal(c.model.pairs.length, 1);
    assert.equal(c.model.partnerOf(sid(a)), sid(b));
    assert.equal(c.model.stacks.length, 0, "a stack of one is no stack");
    assert.equal(ws.activeWindow, b);
    assert.deepEqual(b.frameGeometry, RIGHT, "on its own again it has the whole half");
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.equal(d.allLinked, 0);
});

test("closing a member underneath changes nothing that shows", () => {
    const { ws, c, a, b, d } = stackedInPair();
    ws.close(b);
    assert.equal(c.model.partnerOf(sid(a)), sid(d));
    assert.equal(c.model.stacks.length, 0);
    assert.deepEqual(d.frameGeometry, RIGHT);
    assert.equal(ws.activeWindow, d);
});

test("closing the other half leaves the stack with the whole area", () => {
    const { ws, c, a, b, d } = stackedInPair();
    ws.close(a);
    assert.equal(c.model.pairs.length, 0);
    assert.equal(c.model.stacks.length, 1);
    assert.equal(d.maximizeMode, 0, "a stack is not maximized: it fills the area under its tabs");
    assert.deepEqual(d.frameGeometry, FILL);
    assert.deepEqual(b.frameGeometry, FILL);
    assert.deepEqual(strips(c), [{ ...FILL_STRIP, tabs: "B C*" }]);
    ws.close(b);
    assert.equal(d.maximizeMode, 3, "the last window is an ordinary maximized window");
});

test("taking a window out of a stack puts it back where it was", () => {
    const { ws, c, a, b, d, cGeometry } = stackedInPair();
    assert.equal(c.unpairActive(), true);
    assert.deepEqual(d.frameGeometry, cGeometry);
    assert.equal(c.model.pairs.length, 1, "the pair stays");
    assert.equal(c.model.partnerOf(sid(a)), sid(b));
    assert.deepEqual(b.frameGeometry, RIGHT);
    assert.equal(d.linked, 0);
    assert.equal(c.unpairActive(), false, "C is in nothing now");
});

test("dragging a window out of a stacked half takes it out of the stack only", () => {
    const { c, a, b, d, cGeometry } = stackedInPair();
    d.userMove(1000, 300);
    assert.equal(c.model.pairs.length, 1);
    assert.equal(c.model.partnerOf(sid(a)), sid(b));
    assert.equal(d.frameGeometry.width, cGeometry.width);
    assert.equal(d.frameGeometry.height, cGeometry.height);
    assert.deepEqual(b.frameGeometry, RIGHT);
    assert.deepEqual(a.frameGeometry, LEFT);
});

test("next and previous go through the stack and wrap around", () => {
    const { ws, c, b, d } = stackedInPair();
    const e = ws.open("E");
    ws.activate(d);
    c.stackOnto(e, d);
    assert.equal(ws.activeWindow, d, "stacking by itself does not change the focus");
    ws.activate(e);
    assert.equal(c.cycleStack(1), true);
    assert.equal(ws.activeWindow, b);
    c.cycleStack(-1);
    assert.equal(ws.activeWindow, e);
    c.cycleStack(-1);
    assert.equal(ws.activeWindow, d);
    assert.deepEqual(d.frameGeometry, BODY);
});

test("separating the pair leaves the stack together where its top goes", () => {
    const { ws, c, a, b, d } = stackedInPair();
    ws.activate(a);
    c.unpairActive();
    assert.equal(c.model.pairs.length, 0);
    assert.equal(c.model.stacks.length, 1);
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 640, height: 480 });
    assert.deepEqual(d.frameGeometry, b.frameGeometry);
});

test("two free windows stack in the place of the one stacked onto", () => {
    const { ws, c } = setup();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    const b = ws.open("B", { x: 600, y: 200, width: 500, height: 300 });
    assert.equal(c.stackActive(), true);
    assert.deepEqual(b.frameGeometry, { x: 100, y: 100, width: 640, height: 480 });
    a.userMove(400, 50);
    ws.activate(b);
    assert.deepEqual(b.frameGeometry, a.frameGeometry, "a floating stack moves as one");
    b.setMaximize(true, true);
    assert.equal(b.maximizeMode, 0, "maximized, it fills the area under its tabs instead");
    assert.deepEqual(b.frameGeometry, FILL);
    assert.deepEqual(a.frameGeometry, FILL);
});

test("a stack can be paired as a whole", () => {
    const { ws, c } = setup();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    const b = ws.open("B", { x: 150, y: 100, width: 640, height: 480 });
    c.stackActive();
    const e = ws.open("E", { x: 900, y: 0, width: 300, height: 300 });
    assert.equal(c.pairActive(), true);
    const leftBody = { x: 0, y: 30, width: 960, height: 1050 };
    assert.deepEqual(b.frameGeometry, leftBody);
    assert.deepEqual(a.frameGeometry, leftBody);
    assert.deepEqual(e.frameGeometry, RIGHT);
});

test("maximizing the showing member sets the pair aside; restoring brings it back", () => {
    const { c, a, b, d } = stackedInPair();
    d.setMaximize(true, true);
    assert.equal(c.model.pairs[0].suspended, true);
    assert.deepEqual(b.frameGeometry, BODY, "the one underneath keeps the half");
    d.setMaximize(false, false);
    assert.equal(c.model.pairs[0].suspended, false);
    assert.deepEqual(d.frameGeometry, BODY);
    assert.deepEqual(a.frameGeometry, LEFT);
});

test("dissolve all takes stacks apart too", () => {
    const { c, a, b, d, cGeometry } = stackedInPair();
    c.dissolveAll();
    assert.equal(c.model.pairs.length + c.model.stacks.length, 0);
    assert.deepEqual(d.frameGeometry, cGeometry);
    assert.deepEqual(b.frameGeometry, { x: 600, y: 200, width: 640, height: 480 });
    assert.equal(a.linked + b.linked + d.linked, 0);
});

test("stopping the script lets go of stacked windows", () => {
    const { c, a, b, d } = stackedInPair();
    c.stop();
    assert.equal(a.allLinked + b.allLinked + d.allLinked, 0);
});

test("with one switcher entry per arrangement, only the showing member of a stack is listed", () => {
    const ws = new FakeWorkspace();
    const registry = { entries: {}, highlight: true, chooser: null };
    const c = new Controller({ workspace: ws, maximizeArea: 2, registry, config: makeConfig({ focus: false, pairSwitcher: true, pairChooser: false }) });
    c.start();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    const b = ws.open("B", { x: 600, y: 200, width: 640, height: 480 });
    c.pairActive();
    const d = ws.open("C");
    c.stackActive();
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher, d.skipSwitcher], [true, true, false]);
    assert.equal(registry.entries[sid(d)].partner, a);
    assert.equal(registry.entries[sid(b)], undefined);
    assert.deepEqual(registry.stacks[sid(d)], [b, d], "the layout is told what else is in the stack");
    assert.equal(registry.stacks[sid(a)], undefined);
    ws.activate(b);
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher, d.skipSwitcher], [true, false, true]);
    c.unpairActive();
    assert.deepEqual([a.skipSwitcher, b.skipSwitcher, d.skipSwitcher], [true, false, false]);
    assert.deepEqual(registry.stacks, {});
});

// --- Strips of tabs --------------------------------------------------------------------

function strips(c) {
    return c.registry.strips.map(s => ({ x: s.x, y: s.y, width: s.width, height: s.height, tabs: s.tabs.map(t => t.window.caption + (t.top ? "*" : "")).join(" ") }));
}

test("a stack in a pair has a strip of tabs along the top of its half", () => {
    const { c } = stackedInPair();
    assert.deepEqual(strips(c), [{ ...RIGHT_STRIP, tabs: "B C*" }]);
});

test("picking a tab shows that window; closing a tab closes it", () => {
    const { ws, c, b, d } = stackedInPair();
    c.activateMember(sid(b));
    assert.equal(ws.activeWindow, b);
    assert.deepEqual(strips(c), [{ ...RIGHT_STRIP, tabs: "B* C" }]);
    c.closeMember(sid(d));
    assert.equal(d.deleted, true);
    assert.deepEqual(strips(c), [], "one window is no stack and has no tabs");
});

test("a strip is taken away while a window covers its place, and comes back", () => {
    const { ws, c, a } = stackedInPair();
    const over = ws.open("over", { x: 1000, y: 10, width: 300, height: 300 });
    assert.deepEqual(strips(c), []);
    over.frameGeometry = { x: 1000, y: 200, width: 300, height: 300 };
    assert.equal(strips(c).length, 1, "moved off the strip");
    over.frameGeometry = { x: 1000, y: 10, width: 300, height: 300 };
    assert.deepEqual(strips(c), []);
    over.minimized = true;
    over.minimizedChanged.emit();
    assert.equal(strips(c).length, 1);
    over.minimized = false;
    over.minimizedChanged.emit();
    ws.activate(a);
    assert.equal(strips(c).length, 1, "the pair is in front again");
    ws.close(over);
    assert.equal(strips(c).length, 1);
});

test("no strip on another desktop, while maximized, or while the split is dragged", () => {
    const { ws, c, a, d } = stackedInPair();
    const one = ws.currentDesktop;
    ws.currentDesktop = { name: "Desktop 2" };
    ws.currentDesktopChanged.emit();
    assert.deepEqual(strips(c), []);
    ws.currentDesktop = one;
    ws.currentDesktopChanged.emit();
    assert.equal(strips(c).length, 1);
    d.setMaximize(true, true);
    assert.deepEqual(strips(c), []);
    d.setMaximize(false, false);
    assert.equal(strips(c).length, 1);
    let during = null;
    a.interactiveMoveResizeStepped.connect(() => { during = strips(c).length; });
    a.userResize({ x: 0, y: 0, width: 700, height: 1080 });
    assert.equal(during, 0);
    assert.deepEqual(strips(c), [{ x: 700, y: 0, width: 1220, height: 30, tabs: "B C*" }]);
});

test("a stack that floats has its strip above it when there is room", () => {
    const { ws, c } = setup();
    const a = ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    ws.open("B", { x: 600, y: 200, width: 500, height: 300 });
    c.stackActive();
    assert.deepEqual(strips(c), [{ x: 100, y: 70, width: 640, height: 30, tabs: "A B*" }]);
    ws.activate(a);
    a.userMove(400, 10);
    assert.deepEqual(strips(c), [], "no room above a window at the top of the screen");
});

test("with Focus on, stacking onto a half of a pair un-maximizes the window into it", () => {
    const ws = new FakeWorkspace();
    ws.deferred = [];
    const c = new Controller({ workspace: ws, maximizeArea: 2, config: makeConfig({ focus: true, pairChooser: false }), defer: f => ws.deferred.push(f) });
    c.start();
    const a = ws.open("A");
    const b = ws.open("B");
    ws.flush();
    c.pairActive();
    ws.flush(); ws.flush();
    const d = ws.open("C");
    ws.flush();
    assert.equal(d.maximizeMode, 3);
    c.stackActive();
    ws.flush(); ws.flush(); ws.flush();
    assert.equal(d.maximizeMode, 0);
    assert.deepEqual(d.frameGeometry, BODY);
    assert.deepEqual(b.frameGeometry, BODY);
    assert.deepEqual(a.frameGeometry, LEFT);
    c.unpairActive();
    ws.flush(); ws.flush(); ws.flush();
    assert.equal(d.maximizeMode, 3, "taken out, it is an ordinary maximized window again");
    assert.deepEqual(b.frameGeometry, RIGHT);
});

// Two maximized windows, as Focus leaves them, stacked.
function filled() {
    const s = setup();
    s.a = s.ws.open("A", { x: 100, y: 100, width: 640, height: 480 });
    s.a.setMaximize(true, true);
    s.b = s.ws.open("B", { x: 200, y: 150, width: 700, height: 500 });
    s.b.setMaximize(true, true);
    assert.equal(s.c.stackActive(), true);
    return s;
}

test("stacking maximized windows fills the working area under a strip of tabs", () => {
    const { ws, c, a, b } = filled();
    assert.deepEqual([a.maximizeMode, b.maximizeMode], [0, 0]);
    assert.deepEqual(a.frameGeometry, FILL);
    assert.deepEqual(b.frameGeometry, FILL);
    assert.deepEqual(strips(c), [{ ...FILL_STRIP, tabs: "A B*" }]);
    ws.activate(a);
    assert.deepEqual(strips(c), [{ ...FILL_STRIP, tabs: "A* B" }]);
    assert.deepEqual(a.frameGeometry, FILL);
});

test("taking a window out of a filling stack maximizes both again", () => {
    const { c, a, b } = filled();
    c.unpairActive();
    assert.deepEqual([a.maximizeMode, b.maximizeMode], [3, 3]);
    assert.deepEqual(strips(c), []);
    b.setMaximize(false, false);
    assert.deepEqual(b.frameGeometry, { x: 200, y: 150, width: 700, height: 500 }, "and it un-maximizes to where it floated");
    assert.equal(a.linked + b.linked, 0);
});

test("maximizing the showing window of a filling stack by hand covers the tabs until restored", () => {
    const { c, a, b } = filled();
    b.setMaximize(true, true);
    assert.equal(b.maximizeMode, 3);
    assert.equal(a.maximizeMode, 0);
    assert.deepEqual(strips(c), []);
    b.setMaximize(false, false);
    assert.deepEqual(b.frameGeometry, FILL);
    assert.equal(strips(c).length, 1);
});

test("a window dragged out of a filling stack leaves it at its earlier size", () => {
    const { c, a, b } = filled();
    b.userMove(900, 300);
    assert.equal(c.model.stacks.length, 0);
    assert.equal(b.frameGeometry.width, 700);
    assert.equal(a.maximizeMode, 3);
});

test("a filling stack follows the working area", () => {
    const { ws, a, b } = filled();
    ws.setArea({ x: 0, y: 0, width: 1920, height: 1040 });
    assert.deepEqual(b.frameGeometry, { x: 0, y: 30, width: 1920, height: 1010 });
    assert.deepEqual(a.frameGeometry, b.frameGeometry);
});

test("a filling stack paired and separated again fills the area again", () => {
    const { ws, c, a, b } = filled();
    const e = ws.open("E", { x: 900, y: 0, width: 300, height: 300 });
    c.pairActive();
    assert.deepEqual(b.frameGeometry, { x: 0, y: 30, width: 960, height: 1050 });
    c.unpairActive();
    assert.deepEqual(b.frameGeometry, FILL);
    assert.deepEqual(a.frameGeometry, FILL);
    assert.deepEqual(e.frameGeometry, { x: 900, y: 0, width: 300, height: 300 });
});

test("a window taken out of a stack in a pair stays in front of the pair", () => {
    const { ws, c, d } = stackedInPair();
    c.unpairActive();
    assert.equal(ws.stackingOrder.at(-1), d);
    assert.equal(ws.activeWindow, d);
});

// --- Dragging a window onto another ----------------------------------------------------

// A timer the test fires by hand: rest() stands for the pointer resting long enough.
function dragging(config = {}) {
    const ws = new FakeWorkspace();
    const registry = { entries: {}, strips: [], drop: null };
    let pending = null;
    const after = (ms, f) => { pending = f; return () => { if (pending === f) pending = null; }; };
    const c = new Controller({ workspace: ws, maximizeArea: 2, registry, after,
        config: makeConfig({ focus: false, pairChooser: false, ...config }) });
    c.start();
    const rest = () => { const f = pending; pending = null; if (f) f(); return f !== null; };
    return { ws, c, registry, rest };
}

// Drag `w` so that the pointer ends at (x, y), resting there if `rest` is given, and drop.
function dragTo(ws, w, x, y, rest = null) {
    w.move = true;
    w.interactiveMoveResizeStarted.emit();
    w.geometry = { ...w.geometry, x: x - 50, y: y - 10 };
    ws.cursorPos = { x, y };
    w.interactiveMoveResizeStepped.emit(w.geometry);
    const shown = rest ? (rest(), ws.shownDrop()) : null;
    w.move = false;
    w.interactiveMoveResizeFinished.emit();
    return shown;
}

function twoFree(config) {
    const s = dragging(config);
    s.ws.shownDrop = () => s.registry.drop && { ...s.registry.drop };
    s.a = s.ws.open("A", { x: 100, y: 100, width: 900, height: 600 });
    s.b = s.ws.open("B", { x: 1100, y: 500, width: 400, height: 300 });
    return s;
}

test("a window dragged across another without resting is only moved", () => {
    const { ws, c, a, b } = twoFree();
    dragTo(ws, b, 200, 300);
    assert.equal(c.model.pairs.length + c.model.stacks.length, 0);
    assert.deepEqual(b.frameGeometry, { x: 150, y: 290, width: 400, height: 300 });
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 900, height: 600 });
});

test("resting on the left third shows the left half and dropping pairs on that side", () => {
    const { ws, c, a, b, rest } = twoFree();
    const shown = dragTo(ws, b, 200, 300, rest);
    assert.deepEqual(shown, { kind: "left", x: 0, y: 0, width: 960, height: 1080 });
    assert.deepEqual(b.frameGeometry, LEFT);
    assert.deepEqual(a.frameGeometry, RIGHT);
    assert.equal(c.registry.drop, null, "the place is taken away after the drop");
});

test("the right third pairs on the right, the middle stacks", () => {
    let s = twoFree();
    assert.equal(dragTo(s.ws, s.b, 900, 300, s.rest).kind, "right");
    assert.deepEqual(s.b.frameGeometry, RIGHT);
    assert.deepEqual(s.a.frameGeometry, LEFT);
    s = twoFree();
    const shown = dragTo(s.ws, s.b, 550, 300, s.rest);
    assert.deepEqual(shown, { kind: "stack", x: 100, y: 100, width: 900, height: 600 });
    assert.equal(s.c.model.stacks.length, 1);
    assert.deepEqual(s.b.frameGeometry, s.a.frameGeometry);
});

test("moving on after the place showed takes it away; the drop is then a plain move", () => {
    const { ws, c, b, rest, registry } = twoFree();
    b.move = true;
    b.interactiveMoveResizeStarted.emit();
    ws.cursorPos = { x: 200, y: 300 };
    b.interactiveMoveResizeStepped.emit(b.geometry);
    rest();
    assert.equal(registry.drop.kind, "left");
    ws.cursorPos = { x: 1500, y: 900 }; // off the other window
    b.interactiveMoveResizeStepped.emit(b.geometry);
    assert.equal(registry.drop, null);
    assert.equal(rest(), false, "nothing is waiting to show");
    b.move = false;
    b.interactiveMoveResizeFinished.emit();
    assert.equal(c.model.pairs.length, 0);
});

test("onto a member of a pair a window can only be stacked, into that half", () => {
    const { ws, c, a, b, rest } = twoFree();
    dragTo(ws, b, 200, 300, rest); // B | A
    const d = ws.open("D", { x: 700, y: 700, width: 300, height: 200 });
    const shown = dragTo(ws, d, 1000, 400, rest); // the left third of A, which is on the right
    assert.deepEqual(shown, { kind: "stack", x: 960, y: 0, width: 960, height: 1080 });
    assert.equal(c.model.stacks.length, 1);
    assert.deepEqual(d.frameGeometry, { x: 960, y: 30, width: 960, height: 1050 });
    assert.deepEqual(b.frameGeometry, LEFT);
    assert.equal(c.model.pairs.length, 1);
});

test("dropping on a strip of tabs adds the window to that stack", () => {
    const { ws, c, a, b, rest } = twoFree();
    dragTo(ws, b, 200, 300, rest);
    const d = ws.open("D", { x: 700, y: 700, width: 300, height: 200 });
    dragTo(ws, d, 1500, 400, rest);
    const e = ws.open("E", { x: 300, y: 700, width: 300, height: 200 });
    assert.equal(dragTo(ws, e, 1200, 15, rest).kind, "stack");
    assert.equal(c.model.stacks[0].members.length, 3);
    assert.deepEqual(e.frameGeometry, { x: 960, y: 30, width: 960, height: 1050 });
});

test("a member dragged onto the far third of its partner swaps the sides", () => {
    const { ws, c, a, b, rest } = twoFree();
    dragTo(ws, b, 200, 300, rest); // B | A
    assert.equal(dragTo(ws, b, 1800, 500, rest).kind, "right");
    assert.equal(c.model.pairs.length, 1);
    assert.deepEqual(b.frameGeometry, RIGHT);
    assert.deepEqual(a.frameGeometry, LEFT);
});

test("a member dragged onto the middle of its partner turns the pair into a stack", () => {
    const { ws, c, a, b, rest } = twoFree();
    dragTo(ws, b, 200, 300, rest); // B | A
    assert.deepEqual(dragTo(ws, b, 1440, 500, rest), { kind: "stack", x: 0, y: 0, width: 1920, height: 1080 });
    assert.equal(c.model.pairs.length, 0);
    assert.equal(c.model.stacks.length, 1);
    assert.deepEqual(b.frameGeometry, FILL);
    assert.deepEqual(a.frameGeometry, FILL);
});

test("nothing is offered over a dialog, a fullscreen window, or with the setting off", () => {
    let s = twoFree();
    s.ws.open("dialog", { x: 0, y: 0, width: 1900, height: 1000 }, { transient: true });
    s.ws.activate(s.b);
    assert.equal(dragTo(s.ws, s.b, 200, 300, s.rest), null);
    s = twoFree();
    s.a.fullScreen = true;
    assert.equal(dragTo(s.ws, s.b, 200, 300, s.rest), null);
    s = twoFree({ dragDrop: false });
    assert.equal(dragTo(s.ws, s.b, 200, 300, s.rest), null);
    assert.equal(s.c.model.pairs.length, 0);
});

test("a window taken by KWin's own tiling at the drop is left to it", () => {
    const { ws, c, b, rest } = twoFree();
    b.move = true;
    b.interactiveMoveResizeStarted.emit();
    ws.cursorPos = { x: 200, y: 300 };
    b.interactiveMoveResizeStepped.emit(b.geometry);
    rest();
    b.tile = {};
    b.move = false;
    b.interactiveMoveResizeFinished.emit();
    assert.equal(c.model.pairs.length, 0);
});

test("closing the window under the pointer takes the offered place away", () => {
    const { ws, a, b, rest, registry } = twoFree();
    b.move = true;
    b.interactiveMoveResizeStarted.emit();
    ws.cursorPos = { x: 200, y: 300 };
    b.interactiveMoveResizeStepped.emit(b.geometry);
    rest();
    assert.notEqual(registry.drop, null);
    ws.close(a);
    assert.equal(registry.drop, null);
});

test("swapping sides by dragging does not leave the partner maximized (KWin applies maximize later)", () => {
    const { ws, c, a, b, rest } = twoFree();
    dragTo(ws, b, 200, 300, rest); // B | A
    ws.deferred = [];
    dragTo(ws, b, 1800, 500, rest);
    ws.flush(); ws.flush();
    assert.equal(a.maximizeMode, 0);
    assert.equal(c.model.pairs[0].suspended, false);
    assert.deepEqual(a.frameGeometry, LEFT);
    assert.deepEqual(b.frameGeometry, RIGHT);
    // Separated, A goes back to where it was before the first pair.
    c.unpairActive();
    ws.flush();
    assert.deepEqual(a.frameGeometry, { x: 100, y: 100, width: 900, height: 600 });
});

test("the swap shortcut exchanges the sides and keeps each window's width", () => {
    const { ws, c, a, b } = paired();
    a.userResize({ x: 0, y: 0, width: 700, height: 1080 });
    assert.equal(c.swapPair(), true);
    assert.deepEqual(b.frameGeometry, { x: 0, y: 0, width: 1220, height: 1080 });
    assert.deepEqual(a.frameGeometry, { x: 1220, y: 0, width: 700, height: 1080 });
    assert.equal(ws.activeWindow, b, "the focus stays where it was");
    c.swapPair();
    assert.deepEqual(a.frameGeometry, { x: 0, y: 0, width: 700, height: 1080 });
    ws.open("free");
    assert.equal(c.swapPair(), false, "a window that is in no pair");
});

test("swapping takes a stack along with its half, tabs included", () => {
    const { c, a, b, d } = stackedInPair();
    c.swapPair();
    assert.deepEqual(a.frameGeometry, RIGHT);
    assert.deepEqual(d.frameGeometry, { x: 0, y: 30, width: 960, height: 1050 });
    assert.deepEqual(b.frameGeometry, d.frameGeometry);
    assert.deepEqual(strips(c), [{ x: 0, y: 0, width: 960, height: 30, tabs: "B C*" }]);
});

test("swapping a pair that is set aside does nothing", () => {
    const { c, a, b } = paired();
    b.setMaximize(true, true);
    assert.equal(c.swapPair(), false);
    b.setMaximize(false, false);
    assert.deepEqual(a.frameGeometry, LEFT);
});
