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
    "outputChanged"];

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
            resourceClass: "org.example.app", maximizable: true,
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
        this.geometry = { x: g.x, y: g.y, width: g.width, height: g.height };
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

    setMaximize(vertical, horizontal) {
        const full = vertical && horizontal;
        if (full === (this.maximizeMode === 3)) {
            return;
        }
        if (full) {
            this.restoreGeometry = { ...this.geometry };
            this.geometry = { ...this.workspace.area };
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

    userMove(x, y) {
        this.move = true;
        this.interactiveMoveResizeStarted.emit();
        this.geometry = { ...this.geometry, x, y };
        this.interactiveMoveResizeStepped.emit(this.geometry);
        this.move = false;
        this.interactiveMoveResizeFinished.emit();
    }

    get linked() {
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
        this.activeWindow = null;
        this.windowAdded = new FakeSignal();
        this.windowActivated = new FakeSignal();
        this.windowRemoved = new FakeSignal();
        this.raises = 0;
    }

    clientArea(option, w) {
        return { ...w.output.area };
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
        this.activeWindow = w;
        this.windowActivated.emit(w);
    }

    close(w) {
        w.deleted = true;
        this.stackingOrder = this.stackingOrder.filter(x => x !== w);
        this.windowRemoved.emit(w);
        if (this.activeWindow === w) {
            const next = this.stackingOrder.at(-1) ?? null;
            this.activeWindow = next;
            this.windowActivated.emit(next);
        }
    }

    get order() {
        return this.stackingOrder.map(w => w.caption).join(" < ");
    }
}
