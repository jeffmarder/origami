// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Stand-ins for the parts of KWin's scripting API the controller uses. Their behaviour
// follows what the probes in probes/ recorded on KWin 6.7.6; the one deliberate
// difference is that geometry changes apply at once, where KWin applies them later.

export class FakeSignal {
    #handlers = [];
    connect(handler) {
        this.#handlers.push(handler);
    }
    disconnect(handler) {
        this.#handlers = this.#handlers.filter(h => h !== handler);
    }
    emit(...args) {
        for (const handler of [...this.#handlers]) {
            handler(...args);
        }
    }
    get count() {
        return this.#handlers.length;
    }
}

const SIGNALS = ["interactiveMoveResizeStarted", "interactiveMoveResizeStepped",
    "interactiveMoveResizeFinished", "maximizedChanged", "fullScreenChanged", "tileChanged",
    "frameGeometryChanged", "desktopsChanged",
    "outputChanged", "maximizedAboutToChange", "minimizedChanged"];

// Signals the controller connects on every ordinary window, paired or not.
const WATCHED = 6;

let nextId = 1;

export class FakeWindow {
    constructor(workspace, caption, geometry, props = {}) {
        this.workspace = workspace;
        this.caption = caption;
        this.internalId = `{fake-${nextId++}}`;
        this.geometry = { ...geometry };
        this.restoreGeometry = null;
        this.sets = 0; // how often a script assigned frameGeometry
        for (const name of SIGNALS) {
            this[name] = new FakeSignal();
        }
        Object.assign(this, {
            normalWindow: true, transient: false, specialWindow: false, pid: 1000,
            resourceClass: "org.example.app", maximizable: true, skipSwitcher: false,
            moveable: true, resizeable: true, fullScreen: false, deleted: false,
            minimized: false, onAllDesktops: false, maximizeMode: 0, tile: null,
            move: false, resize: false, minSize: { width: 0, height: 0 },
            output: workspace.output, desktops: [workspace.currentDesktop],
        }, props);
    }

    get desktops() {
        return this._desktops;
    }

    set desktops(list) {
        this._desktops = [...list];
        this.desktopsChanged.emit();
    }

    get frameGeometry() {
        return { ...this.geometry };
    }

    set frameGeometry(g) {
        this.sets++;
        // A stubborn client takes the position and keeps the size it wants.
        const next = this.stubborn
            ? { x: g.x, y: g.y, width: this.stubborn.width, height: this.stubborn.height }
            : { x: g.x, y: g.y, width: g.width, height: g.height };
        const same = ["x", "y", "width", "height"].every(k => next[k] === this.geometry[k]);
        this.geometry = next;
        if (same) {
            return;
        }
        this.frameGeometryChanged.emit();
        this.updateOutput();
    }

    // As in KWin, a window belongs to the output its centre is on.
    updateOutput() {
        const cx = this.geometry.x + this.geometry.width / 2;
        const output = this.workspace.outputs.find(o => cx >= o.area.x && cx < o.area.x + o.area.width);
        if (output && output !== this.output) {
            this.output = output;
            this.outputChanged.emit();
        }
    }

    // What "move to next screen" does: same place relative to the other output.
    sendToOutput(output) {
        this.geometry = { ...this.geometry, x: this.geometry.x - this.output.area.x + output.area.x };
        this.output = output;
        this.outputChanged.emit();
    }

    closeWindow() {
        this.workspace.close(this);
    }

    setMaximize(vertical, horizontal) {
        const full = vertical && horizontal;
        if (!this.applyingDeferred && full !== (this.maximizeMode === 3)) {
            // KWin announces the change before the call returns (probes/14).
            this.maximizedAboutToChange.emit(full ? 3 : 0);
        }
        if (this.workspace.deferred && !this.applyingDeferred) {
            // As in KWin: the request is applied after the script's turn has ended.
            this.workspace.deferred.push(() => {
                this.applyingDeferred = true;
                this.setMaximize(vertical, horizontal);
                this.applyingDeferred = false;
            });
            return;
        }
        if (full === (this.maximizeMode === 3)) {
            return;
        }
        if (full) {
            this.restoreGeometry = { ...this.geometry };
            this.geometry = { ...this.workspace.area };
        } else if (this.ownSize) {
            // An application that was maximized from the start: un-maximized, it keeps
            // the position it was given last and takes a size of its own choosing.
            this.geometry = { x: this.geometry.x, y: this.geometry.y, width: this.ownSize.width, height: this.ownSize.height };
            this.frameGeometryChanged.emit();
        } else {
            this.geometry = this.restoreGeometry;
        }
        this.maximizeMode = full ? 3 : 0;
        this.maximizedChanged.emit();
    }

    // What the user does with the pointer.
    userResize(geometry, steps = [geometry]) {
        this.resize = true;
        this.interactiveMoveResizeStarted.emit();
        for (const step of steps) {
            this.geometry = { ...step };
            this.interactiveMoveResizeStepped.emit(step);
        }
        this.resize = false;
        this.interactiveMoveResizeFinished.emit();
    }

    // As userResize, but the way KWin behaves with a real client: the frame geometry
    // trails the pointer, because it only changes once the client has drawn the new size.
    // At each step, and when the drag ends, it still shows the step before.
    userResizeLagging(steps) {
        this.resize = true;
        this.interactiveMoveResizeStarted.emit();
        let previous = null;
        for (const step of steps) {
            if (previous) {
                this.geometry = { ...previous };
            }
            this.interactiveMoveResizeStepped.emit(step);
            previous = step;
        }
        this.resize = false;
        this.interactiveMoveResizeFinished.emit();
        this.geometry = { ...previous };
        this.frameGeometryChanged.emit();
    }

    // The application changes its own size; nobody is dragging.
    selfResize(width, height) {
        this.geometry = { ...this.geometry, width, height };
        this.frameGeometryChanged.emit();
    }

    // Dragged by the title bar to x, y, held `grab` pixels from the window's left edge.
    userMove(x, y, grab = this.geometry.width / 2) {
        this.move = true;
        this.interactiveMoveResizeStarted.emit();
        this.geometry = { ...this.geometry, x, y };
        this.workspace.cursorPos = { x: x + grab, y: y + 10 };
        this.interactiveMoveResizeStepped.emit(this.geometry);
        this.move = false;
        this.interactiveMoveResizeFinished.emit();
    }

    // Connections a pair makes to its members. The controller also watches every
    // ordinary window for being maximized; that one is counted in allLinked only.
    get linked() {
        return this.allLinked - WATCHED * this.maximizedAboutToChange.count;
    }

    get allLinked() {
        return SIGNALS.reduce((n, name) => n + this[name].count, 0);
    }
}

export class FakeWorkspace {
    constructor(area = { x: 0, y: 0, width: 1920, height: 1080 }) {
        this.area = area;
        this.output = { name: "fake-0", area };
        this.outputs = [this.output];
        this.currentDesktop = { name: "Desktop 1" };
        this.stackingOrder = []; // bottom first, as in KWin
        this.active = null;
        this.cursorPos = { x: 0, y: 0 };
        this.windowAdded = new FakeSignal();
        this.virtualScreenGeometryChanged = new FakeSignal();
        this.currentDesktopChanged = new FakeSignal();
        this.deferred = null; // set to [] to make setMaximize take effect on flush()
        this.windowActivated = new FakeSignal();
        this.windowRemoved = new FakeSignal();
        this.raises = 0;
    }

    clientArea(option, w) {
        return { ...w.output.area };
    }

    flush() {
        const pending = this.deferred;
        this.deferred = [];
        for (const f of pending) {
            f();
        }
    }

    // A panel appears, goes or changes size. As KWin does, windows are pushed inside the
    // new area but not grown back (probes/13).
    setArea(area, output = this.output) {
        const old = output.area;
        output.area = area;
        if (output === this.output) {
            this.area = area;
        }
        const affected = this.stackingOrder.filter(w => w.output === output);
        for (const w of affected) {
            const g = w.geometry;
            if (w.maximizeMode === 3) {
                w.geometry = { ...area };
            } else if (area.height < old.height || area.width < old.width) {
                w.geometry = { x: Math.max(g.x, area.x), y: Math.max(g.y, area.y),
                    width: Math.min(g.width, area.width), height: Math.min(g.height, area.height) };
            } else {
                w.geometry = { ...g, y: g.y + 1 }; // nudged, as observed, not restored
            }
        }
        // KWin works out every window's new geometry first; the signals follow.
        for (const w of affected) {
            w.frameGeometryChanged.emit();
        }
    }

    // An output is switched off. As seen in KWin 6.7: the windows on it are told their
    // new output first, and only then moved over by the distance between the outputs.
    removeOutput(output, to = this.output) {
        this.outputs = this.outputs.filter(o => o !== output);
        const moved = this.stackingOrder.filter(w => w.output === output);
        const before = new Map(moved.map(w => [w, w.geometry.x]));
        for (const w of moved) {
            w.output = to;
            w.outputChanged.emit();
        }
        for (const w of moved) {
            const shift = to.area.x - output.area.x;
            w.geometry = { ...w.geometry, x: w.geometry.x + shift };
            w.frameGeometryChanged.emit();
        }
        return before;
    }

    addOutput(name, area) {
        const output = { name, area };
        this.outputs.push(output);
        return output;
    }

    raiseWindow(w) {
        this.raises++;
        this.stackingOrder = [...this.stackingOrder.filter(x => x !== w), w];
    }

    // Test helpers.
    open(caption, geometry = { x: 100, y: 100, width: 640, height: 480 }, props = {}) {
        const w = new FakeWindow(this, caption, geometry, props);
        this.stackingOrder.push(w);
        this.windowAdded.emit(w);
        this.activate(w);
        return w;
    }

    // KWin raises a window when it is activated (probe 03).
    activate(w) {
        this.stackingOrder = [...this.stackingOrder.filter(x => x !== w), w];
        this.active = w;
        this.windowActivated.emit(w);
    }

    get activeWindow() {
        return this.active;
    }

    // As in KWin, a script activates a window by assigning it.
    set activeWindow(w) {
        if (w && w !== this.active) {
            this.activate(w);
        }
    }

    close(w) {
        w.deleted = true;
        this.stackingOrder = this.stackingOrder.filter(x => x !== w);
        this.windowRemoved.emit(w);
        if (this.activeWindow === w) {
            const next = this.stackingOrder.at(-1) ?? null;
            this.active = next;
            this.windowActivated.emit(next);
        }
    }

    get order() {
        return this.stackingOrder.map(w => w.caption).join(" < ");
    }
}
