// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Controller: translates KWin events into model updates and model state into window
// geometry and stacking. It reaches KWin only through the `workspace` object it is
// given, so it can be driven by fakes in unit tests.

import { Model } from "./model.mjs";
import { resolvePair, ratioFromMember, rect, sameRect } from "./layout.mjs";
import { classMatches, makeConfig } from "./focus.mjs";

// How often a member that changed its own size is put back before it is left alone.
const MAX_PUT_BACK = 3;

const MAXIMIZE_FULL = 3; // KWin::MaximizeFull

// How long the pointer has to rest on a window, while another is dragged over it,
// before the place to drop it is shown. Milliseconds.
export const DROP_HOVER_MS = 350;

// Height of the strip of tabs above a stack, in logical pixels.
export const STRIP_HEIGHT = 30;

export class Controller {
    // `config` is what makeConfig() returns. Without one, Focus is off.
    // `defer` runs a function once the compositor has finished what it is doing now.
    // `registry` is the object shared with the window switcher layout (shared.mjs).
    // `after` runs a function after some milliseconds and returns a function that
    // cancels it. Without one nothing is ever run, and dropping a window on another
    // does nothing.
    constructor({ workspace, maximizeArea, log = () => {}, config = makeConfig({ focus: false }), defer = f => f(),
        registry = { entries: {}, strips: [] }, after = () => () => {} }) {
        this.after = after;
        this.drag = null; // { window, candidate, shown, cancel } while a window is dragged
        this.config = config;
        this.registry = registry;
        this.registry.highlight = config.pairHighlight;
        this.defer = defer;
        this.workspace = workspace;
        this.maximizeArea = maximizeArea;
        this.log = log;
        this.model = new Model();
        this.windows = new Map(); // id -> window, for paired windows
        this.links = new Map(); // id -> [[signal, handler]], for paired windows
        this.before = new Map(); // id -> state before pairing
        this.interaction = new Map(); // id -> "move" | "resize", while the user drags
        this.requested = new Map(); // id -> geometry the user's drag last asked for
        this.unmaximizing = new Set(); // ids the script un-maximized; KWin applies it later
        this.floating = new Map(); // id -> geometry a maximized window had before, if seen
        this.watched = new Map(); // id -> [[signal, handler]], for every ordinary window
        this.history = []; // eligible windows, most recently active first
        this.globalLinks = [];
        this.stripsKey = "[]";
    }

    start() {
        const ws = this.workspace;
        this.history = [...ws.stackingOrder].reverse().filter(w => this.eligible(w));
        for (const w of ws.stackingOrder) {
            this.watch(w);
        }
        if (ws.activeWindow) {
            this.noteActivated(ws.activeWindow);
        }
        this.connect(this.globalLinks, ws.windowAdded, w => this.onAdded(w));
        this.connect(this.globalLinks, ws.windowActivated, w => this.onActivated(w));
        this.connect(this.globalLinks, ws.windowRemoved, w => this.onRemoved(w));
        this.connect(this.globalLinks, ws.virtualScreenGeometryChanged, () => this.onScreensChanged());
        this.connect(this.globalLinks, ws.currentDesktopChanged, () => this.refreshStrips());
        this.log("started");
    }

    // Forget everything and stop listening. Windows stay where they are: they are
    // ordinary floating windows at that point, under KWin's control alone.
    stop() {
        for (const pair of this.model.dissolveAll()) {
            this.unlink(pair);
            for (const w of this.members(pair)) {
                this.forget(w);
            }
        }
        this.model.dissolveAllStacks();
        for (const w of [...this.windows.values()]) {
            this.unlinkWindow(w);
            this.forget(w);
        }
        this.disconnect(this.globalLinks);
        for (const links of this.watched.values()) {
            this.disconnect(links);
        }
        this.watched.clear();
        this.floating.clear();
        this.windows.clear();
        this.before.clear();
        this.interaction.clear();
        this.requested.clear();
        this.unmaximizing.clear();
        this.history = [];
        this.endDrag();
        this.publishStrips();
        this.log("stopped");
    }

    // Settings changed. Windows that are already open stay as they are.
    setConfig(config) {
        this.config = config;
        this.registry.highlight = config.pairHighlight;
        for (const stack of this.model.stacks) {
            this.updateStackSwitcher(stack);
        }
        for (const pair of this.model.pairs) {
            this.updateSwitcher(pair);
        }
        this.publishStrips();
    }

    // --- actions -----------------------------------------------------------------

    // The windows `active` could be paired with, the most recently used first.
    candidatesFor(active) {
        return this.history.filter(w => this.reachable(active, w) && !this.model.pairOf(id(w)));
    }

    // Can `w` be offered as a partner or a place for `active`? Of a stack only the top
    // is offered; it stands for the stack.
    reachable(active, w) {
        return w !== active && this.eligible(w) && !w.minimized
            && this.model.topOf(id(w)) === id(w)
            && w.output === active.output && sharesDesktop(w, active);
    }

    // Pair the active window. If the chooser is there (the Origami Chooser effect, which
    // registers itself in the shared record) the user picks the partner; without it the
    // partner is the window that was active before.
    pairActive() {
        const active = this.workspace.activeWindow;
        if (!active || !this.eligible(active) || this.model.pairOf(id(active))) {
            this.log("pair: the active window cannot be paired");
            return false;
        }
        const candidates = this.candidatesFor(active);
        if (!candidates.length) {
            this.log("pair: no second window to pair with");
            return false;
        }
        const chooser = this.config.pairChooser ? this.registry.chooser : null;
        if (!chooser) {
            return this.pair(active, candidates[0]);
        }
        chooser.show({ active, candidates, verb: "Pair", pick: other => this.pair(active, other) });
        return true;
    }

    // Pair two windows. Checked again here: with the chooser, time has passed since the
    // candidates were listed.
    // `side` puts `active` on the left or the right; without it the two keep the order
    // they are in on the screen.
    pair(active, other, side = null) {
        const ws = this.workspace;
        if (active.deleted || !this.eligible(active) || this.model.pairOf(id(active))
            || !this.candidatesFor(active).includes(other)) {
            this.log("pair: these two windows can no longer be paired");
            return false;
        }
        // Whichever is further left stays left; on a tie the earlier window goes left.
        const activeFirst = side ? side === "left" : centre(active) < centre(other);
        const [first, second] = activeFirst ? [active, other] : [other, active];
        for (const w of [first, second]) {
            this.manage(w);
            this.unmaximize(w);
            if (this.model.stackOf(id(w))) {
                this.model.stackOf(id(w)).fill = false;
            }
        }
        const pair = this.model.createPair(id(first), id(second));
        pair.front = id(active);
        this.link(pair);
        this.updateSwitcher(pair);
        this.log(`pair ${pair.id}: ${first.caption} | ${second.caption}`);
        if (this.apply(pair)) {
            this.raiseTogether(active);
        }
        return true;
    }

    // Take the active window out of what it is in: out of its stack if it is in one,
    // otherwise its pair is dissolved and both members go back as they were.
    unpairActive() {
        const active = this.workspace.activeWindow;
        if (active && this.model.stackOf(id(active))) {
            this.leaveStack(active);
            return true;
        }
        const pair = active && this.model.pairOf(id(active));
        if (!pair) {
            this.log("unpair: the active window is not paired");
            return false;
        }
        this.dissolve(pair, { restore: true });
        return true;
    }

    // The two windows of the active window's pair change sides. Each keeps its width,
    // and a stack goes with the window it is under.
    swapPair() {
        const active = this.workspace.activeWindow;
        const pair = active && this.model.pairOfPlace(id(active));
        if (!pair || pair.suspended) {
            this.log("swap: the active window is not in a pair that shows");
            return false;
        }
        this.model.swap(pair);
        this.updateSwitcher(pair);
        this.log(`pair ${pair.id}: swapped sides`);
        return this.apply(pair);
    }

    // Move the focus to the other member of the active window's pair. With one entry per
    // pair in the window switcher, this is how the keyboard reaches the other member.
    switchInPair() {
        const active = this.workspace.activeWindow;
        const partnerId = active && this.model.partnerOf(id(active));
        if (!partnerId) {
            this.log("switch: the active window is not paired");
            return false;
        }
        this.workspace.activeWindow = this.windows.get(partnerId);
        return true;
    }

    // Stack the active window with another: it joins that window's place and is the one
    // showing. With the chooser the user picks the place; without it, the place is that
    // of the window that was active before. The active window must be on its own.
    stackActive() {
        const active = this.workspace.activeWindow;
        if (!active || !this.eligible(active) || this.model.pairOf(id(active)) || this.model.stackOf(id(active))) {
            this.log("stack: the active window is in a pair or stack already, or cannot be stacked");
            return false;
        }
        const candidates = this.history.filter(w => this.reachable(active, w));
        if (!candidates.length) {
            this.log("stack: no window to stack with");
            return false;
        }
        const chooser = this.config.pairChooser ? this.registry.chooser : null;
        if (!chooser) {
            return this.stackOnto(active, candidates[0]);
        }
        chooser.show({ active, candidates, verb: "Stack", pick: other => this.stackOnto(active, other) });
        return true;
    }

    stackOnto(joining, onto) {
        if (joining.deleted || onto.deleted || !this.eligible(joining) || !this.reachable(joining, onto)
            || !this.model.canStack(id(joining), id(onto))) {
            this.log("stack: these two windows can no longer be stacked");
            return false;
        }
        const old = onto;
        const pair = this.model.pairOf(id(old));
        for (const w of [onto, joining]) {
            this.manage(w);
            this.linkWindow(w);
        }
        const stack = this.model.stack(id(joining), id(onto));
        this.log(`stack ${stack.id}: ${joining.caption} joined ${onto.caption}`);
        this.afterTopChange(stack, old, joining, pair);
        return true;
    }

    // Show the next or previous member of the active window's stack.
    cycleStack(by) {
        const active = this.workspace.activeWindow;
        const stack = active && this.model.stackOf(id(active));
        if (!stack) {
            this.log("stack: the active window is not in a stack");
            return false;
        }
        const n = stack.members.length;
        const next = stack.members[(stack.members.indexOf(id(active)) + by + n) % n];
        this.workspace.activeWindow = this.windows.get(next);
        return true;
    }

    // Emergency action: dissolve every pair and stack and put the windows back as they
    // were.
    dissolveAll() {
        for (const pair of this.model.pairs) {
            this.dissolve(pair, { restore: true });
        }
        for (const stack of this.model.stacks) {
            const members = stack.members.map(m => this.windows.get(m));
            this.model.dissolveStack(stack);
            for (const w of members) {
                const before = this.before.get(id(w));
                this.unlinkWindow(w);
                this.forget(w);
                this.restore(w, before);
            }
            this.log(`stack ${stack.id}: dissolved`);
        }
        return true;
    }

    // --- model to KWin -----------------------------------------------------------

    members(pair) {
        return [this.windows.get(pair.a), this.windows.get(pair.b)];
    }

    // Give both members their geometry, in the working area of the output `anchor` is
    // on. Returns false if the pair had to be released.
    apply(pair, anchor = this.windows.get(pair.a)) {
        if (pair.suspended) {
            return true;
        }
        const [a, b] = this.members(pair);
        if (a.deleted || b.deleted) {
            return true; // windowRemoved is on its way and cleans up
        }
        const area = rect(this.workspace.clientArea(this.maximizeArea, anchor));
        const resolved = resolvePair(area, pair.orientation, pair.ratio, a.minSize, b.minSize);
        if (!resolved) {
            this.log(`pair ${pair.id}: the members do not fit, releasing`);
            this.dissolve(pair, { restore: true });
            return false;
        }
        pair.ratio = resolved.ratio;
        pair.area = area;
        pair.places = { [pair.a]: resolved.a, [pair.b]: resolved.b };
        pair.slots = { [pair.a]: this.body(a, resolved.a), [pair.b]: this.body(b, resolved.b) };
        this.setPlace(a, resolved.a);
        this.setPlace(b, resolved.b);
        this.refreshStrips();
        return true;
    }

    // Lay the pair out again in the working area `anchor` is on, after KWin has finished
    // reacting to whatever changed. When an output is switched off, KWin reports the new
    // output first and moves the windows afterwards, by the distance between the outputs;
    // a layout written in between is shifted off screen by that move (seen in the
    // sandbox: a member ended at x = -960).
    relayout(pair, anchor) {
        pair.relayoutAnchor = anchor;
        if (pair.relayoutPending) {
            return;
        }
        pair.relayoutPending = true;
        this.defer(() => {
            pair.relayoutPending = false;
            if (this.model.pairOf(pair.a) === pair && !pair.relayoutAnchor.deleted) {
                this.apply(pair, pair.relayoutAnchor);
            }
        });
    }

    setGeometry(w, target) {
        if (!w.deleted && !sameRect(rect(w.frameGeometry), target)) {
            w.frameGeometry = target;
        }
    }

    // --- stacks ------------------------------------------------------------------

    // Start looking after a window: note how it is now, to put it back later.
    // `geometry` is the window's floating geometry: what it has now, or for a maximized
    // window what it had before, if the script saw it being maximized.
    manage(w) {
        if (!this.before.has(id(w))) {
            const maximized = w.maximizeMode === MAXIMIZE_FULL;
            this.before.set(id(w), {
                maximized,
                geometry: maximized ? this.floating.get(id(w)) ?? null : rect(w.frameGeometry),
            });
        }
        this.windows.set(id(w), w);
    }

    // Applied later by KWin: until then the window still reads as maximized, which must
    // not count as the user maximizing it.
    unmaximize(w) {
        if (w.maximizeMode !== 0) {
            this.unmaximizing.add(id(w));
            w.setMaximize(false, false);
        }
    }

    // Put a window back as it was before the script looked after it.
    restore(w, before) {
        if (!before || w.deleted || w.maximizeMode !== 0 || w.fullScreen) {
            return;
        }
        // A window Focus would open maximized goes back to maximized, whatever shape it
        // had before: that shape is often the half left over from an earlier pair. It
        // becomes the geometry the window un-maximizes to.
        if (before.maximized || this.focusApplies(w)) {
            this.expand(w, before);
        } else if (before.geometry) {
            w.frameGeometry = before.geometry;
        }
    }

    followers(w) {
        const stack = this.model.stackOf(id(w));
        if (!stack) {
            return [];
        }
        return stack.members.filter(m => m !== id(w)).map(m => this.windows.get(m)).filter(f => f && !f.deleted);
    }

    // What a window gets of its place in a pair: all of it, or for a stack what is left
    // under the strip of tabs.
    body(w, place) {
        if (!this.model.stackOf(id(w))) {
            return place;
        }
        return { x: place.x, y: place.y + STRIP_HEIGHT, width: place.width, height: place.height - STRIP_HEIGHT };
    }

    // Give a window its place in a pair, and the windows stacked under it the same.
    setPlace(w, place) {
        const target = this.body(w, place);
        this.setGeometry(w, target);
        if (this.model.topOf(id(w)) === id(w)) {
            for (const f of this.followers(w)) {
                this.unmaximize(f);
                this.setGeometry(f, target);
            }
        }
    }

    // The members under the top of a stack take the top's place: its half of a pair, or
    // wherever it floats.
    //
    // A stack that would be maximized fills the working area instead (stack.fill): its
    // windows are not maximized but take the area under the strip of tabs, which a
    // maximized window would leave no room for. Maximizing the showing window of such a
    // stack by hand does maximize it, over the strip, until it is restored.
    syncStack(stack) {
        const top = this.windows.get(stack.top);
        if (this.model.stackOf(stack.top) !== stack || !top || top.deleted || top.fullScreen
            || this.interaction.has(stack.top) || this.unmaximizing.has(stack.top)) {
            return;
        }
        const pair = this.model.pairOf(stack.top);
        this.refreshStrips();
        if (top.maximizeMode === MAXIMIZE_FULL) {
            if (pair || stack.fill) {
                return; // maximized by hand: set aside until it is restored
            }
            stack.fill = true;
            this.unmaximize(top); // comes back here once KWin has applied it
            return;
        }
        if (top.maximizeMode !== 0) {
            return;
        }
        if (pair) {
            const slot = !pair.suspended && pair.slots ? pair.slots[stack.top] : null;
            const target = slot ?? rect(top.frameGeometry);
            for (const f of this.followers(top)) {
                this.unmaximize(f);
                this.setGeometry(f, target);
            }
            return;
        }
        const target = stack.fill ? this.fillBody(top) : rect(top.frameGeometry);
        this.setGeometry(top, target);
        for (const f of this.followers(top)) {
            this.unmaximize(f);
            this.setGeometry(f, target);
        }
    }

    // The working area of the output `w` is on, without the strip of tabs at its top.
    fillBody(w) {
        const area = rect(this.workspace.clientArea(this.maximizeArea, w));
        return { x: area.x, y: area.y + STRIP_HEIGHT, width: area.width, height: area.height - STRIP_HEIGHT };
    }

    scheduleSync(stack) {
        if (stack.syncPending) {
            return;
        }
        stack.syncPending = true;
        this.defer(() => {
            stack.syncPending = false;
            this.syncStack(stack);
        });
    }

    // `w` is now the top of its stack in place of `old`. If `old` was in `pair`, the
    // model has already given `w` its position there.
    afterTopChange(stack, old, w, pair) {
        if (pair) {
            if (pair.front === id(old)) {
                pair.front = id(w);
            }
            delete this.registry.entries[id(old)];
            this.unmaximize(w);
            this.updateStackSwitcher(stack);
            this.updateSwitcher(pair);
            // `old` may have been maximized, with the pair set aside for it.
            this.onPresentationChanged(w);
            if (!pair.suspended && this.apply(pair, w)) {
                this.raiseTogether(w);
            }
            return;
        }
        if (!old.deleted && old.maximizeMode === MAXIMIZE_FULL && this.model.stackOf(id(old)) === stack) {
            stack.fill = true;
            this.unmaximize(old);
        }
        if (stack.fill) {
            this.unmaximize(w);
        } else if (!old.deleted && old.maximizeMode === 0) {
            this.unmaximize(w);
            this.setGeometry(w, rect(old.frameGeometry));
        }
        this.updateStackSwitcher(stack);
        this.scheduleSync(stack);
        this.refreshStrips();
    }

    // --- strips of tabs ----------------------------------------------------------
    //
    // A stack shows a strip of tabs, one per member. The script only works out where
    // strips go (registry.strips); main.qml draws them. KWin keeps a script's own
    // windows above all application windows, so a strip is only listed while nothing
    // covers the place it goes.

    activateMember(windowId) {
        const w = this.windows.get(windowId);
        if (w && !w.deleted) {
            this.workspace.activeWindow = w;
        }
    }

    closeMember(windowId) {
        const w = this.windows.get(windowId);
        if (w && !w.deleted) {
            w.closeWindow();
        }
    }

    refreshStrips() {
        if (this.stripsPending || (!this.model.stacks.length && this.stripsKey === "[]" && !this.stacksListed)) {
            return;
        }
        this.stripsPending = true;
        this.defer(() => {
            this.stripsPending = false;
            this.publishStrips();
        });
    }

    publishStrips() {
        // For the window switcher layout: the windows of each stack, by member. Only
        // when a stack takes one entry there, so that the layout can show the rest.
        const listed = {};
        if (this.config.pairSwitcher) {
            for (const stack of this.model.stacks) {
                const windows = stack.members.map(m => this.windows.get(m)).filter(w => w && !w.deleted);
                for (const m of stack.members) {
                    listed[m] = windows;
                }
            }
        }
        this.registry.stacks = listed;
        this.stacksListed = this.model.stacks.length > 0;
        const strips = this.model.stacks.map(stack => this.stripFor(stack)).filter(s => s !== null);
        const key = JSON.stringify(strips.map(s => [s.id, s.x, s.y, s.width, s.height, s.tabs.map(t => [t.id, t.top])]));
        if (key === this.stripsKey) {
            return;
        }
        this.stripsKey = key;
        this.registry.strips = strips;
        if (this.registry.onStrips) {
            this.registry.onStrips();
        }
    }

    stripFor(stack) {
        const ws = this.workspace;
        const top = this.windows.get(stack.top);
        if (!top || top.deleted || top.minimized || top.fullScreen || top.maximizeMode !== 0
            || !onCurrentDesktop(top, ws) || this.interaction.has(stack.top) || this.unmaximizing.has(stack.top)) {
            return null;
        }
        const pair = this.model.pairOf(stack.top);
        let band;
        if (pair) {
            // In a pair the strip takes the top of the stack's half.
            const place = pair.places ? pair.places[stack.top] : null;
            if (pair.suspended || !place || this.interaction.has(this.model.partnerOf(stack.top))) {
                return null;
            }
            band = { x: place.x, y: place.y, width: place.width, height: STRIP_HEIGHT };
        } else if (stack.fill) {
            const area = rect(ws.clientArea(this.maximizeArea, top));
            band = { x: area.x, y: area.y, width: area.width, height: STRIP_HEIGHT };
        } else {
            // A stack that floats has its strip above it, if there is room.
            const g = rect(top.frameGeometry);
            if (g.y - STRIP_HEIGHT < rect(ws.clientArea(this.maximizeArea, top)).y) {
                return null;
            }
            band = { x: g.x, y: g.y - STRIP_HEIGHT, width: g.width, height: STRIP_HEIGHT };
        }
        const order = ws.stackingOrder;
        for (let i = order.indexOf(top) + 1; i < order.length; i++) {
            const o = order[i];
            if (o.deleted || o.minimized || o.pid === -1 || stack.members.includes(id(o)) || !onCurrentDesktop(o, ws)) {
                continue;
            }
            if (intersects(rect(o.frameGeometry), band)) {
                return null;
            }
        }
        const tabs = stack.members.map(m => ({ id: m, window: this.windows.get(m), top: m === stack.top }));
        return { id: stack.id, x: band.x, y: band.y, width: band.width, height: band.height, tabs };
    }

    // A member other than the top was activated: it becomes the top.
    bringToTop(stack, w) {
        const old = this.windows.get(stack.top);
        const pair = this.model.pairOf(stack.top);
        this.model.setTop(stack, id(w));
        this.afterTopChange(stack, old, w, pair);
    }

    // `w` leaves its stack: it was closed, taken out or dragged out. If it was the top,
    // the member used last takes over. Returns what `w` was like before it was managed.
    dropFromStack(w, { closed, wasActive = false }) {
        const stack = this.model.stackOf(id(w));
        const wasTop = stack.top === id(w);
        const pair = this.model.pairOf(id(w));
        const next = this.history.find(x => x !== w && stack.members.includes(id(x)));
        const removed = this.model.removeFromStack(id(w), next ? id(next) : null);
        const top = this.windows.get(removed.top);
        const before = this.before.get(id(w));
        this.unlinkWindow(w);
        this.forget(w);
        if (removed.dissolved) {
            this.log(`stack ${stack.id}: one window left, dissolved`);
        }
        if (wasTop) {
            this.afterTopChange(stack, w, top, pair);
            if (closed && wasActive) {
                this.workspace.activeWindow = top;
            }
        }
        if (pair || this.model.pairOf(id(top))) {
            // The half is laid out again: without a stack there is no strip of tabs.
            const inPair = this.model.pairOf(id(top));
            if (inPair && !inPair.suspended) {
                this.apply(inPair, top);
            }
        }
        this.refreshStrips();
        if (removed.dissolved) {
            if (!this.model.pairOf(id(top))) {
                const topBefore = this.before.get(id(top));
                this.unlinkWindow(top);
                this.forget(top);
                if (stack.fill) {
                    this.expand(top, topBefore); // on its own it is maximized again
                }
            } else if (!top.deleted && top.skipSwitcher && !this.config.pairSwitcher) {
                top.skipSwitcher = false;
            }
        } else {
            this.updateStackSwitcher(stack);
        }
        return before;
    }

    // Take a window out of its stack and put it back as it was.
    leaveStack(w) {
        const stack = this.model.stackOf(id(w));
        const before = this.dropFromStack(w, { closed: false });
        this.log(`stack ${stack.id}: ${w.caption} left`);
        if (w.maximizeMode !== 0 && before && !before.maximized && !this.focusApplies(w)) {
            // It was showing a maximized place; on its own it floated.
            w.setMaximize(false, false);
            if (before.geometry) {
                w.frameGeometry = before.geometry;
            }
        } else {
            this.restore(w, before);
        }
        // Showing the next window of the stack raised its pair; the window that was
        // taken out is the one the user is working with.
        this.workspace.raiseWindow(w);
    }

    // In the window switcher only the top of a stack has an entry, when the setting for
    // one entry per arrangement is on.
    updateStackSwitcher(stack) {
        if (this.model.stackOf(stack.top) !== stack) {
            return;
        }
        for (const m of stack.members) {
            const w = this.windows.get(m);
            const hide = this.config.pairSwitcher && m !== stack.top;
            const paired = m === stack.top && this.model.pairOf(m);
            if (w && !w.deleted && !paired && w.skipSwitcher !== hide) {
                w.skipSwitcher = hide;
            }
        }
    }

    dissolve(pair, { restore }) {
        const members = this.members(pair);
        this.model.dissolve(pair);
        for (const w of members) {
            this.unlinkWindow(w); // stays connected if the window is still in a stack
            const before = this.before.get(id(w));
            this.forget(w);
            if (restore) {
                this.restore(w, before);
            }
            // A stack that was in this half goes where its top goes.
            const stack = this.model.stackOf(id(w));
            if (stack) {
                this.updateStackSwitcher(stack);
                this.scheduleSync(stack);
            }
        }
        this.refreshStrips();
        this.log(`pair ${pair.id}: dissolved`);
    }

    // The pair lost a member; the one left behind takes the whole working area.
    // `before` is its state from before the pair: un-maximizing it later returns it to
    // that floating geometry, not to its half. KWin restores to the geometry last set
    // before maximizing, also when both happen in one turn (probes/12). If the floating
    // geometry is not known (the window was already maximized when the script started),
    // the half stays as restore geometry.
    expand(w, before) {
        if (w.deleted || w.maximizeMode !== 0 || w.fullScreen) {
            return;
        }
        const stack = this.model.stackOf(id(w));
        if (stack) {
            // A stack fills the working area rather than being maximized.
            stack.fill = true;
            this.scheduleSync(stack);
            return;
        }
        const floating = before ? before.geometry : null;
        if (floating) {
            w.frameGeometry = floating;
        }
        w.setMaximize(true, true);
        // The maximize above was seen with the half still in place; put the record right.
        if (floating) {
            this.floating.set(id(w), floating);
        } else {
            this.floating.delete(id(w));
        }
    }

    // In the window switcher a pair takes one entry: the member used last. The other is
    // hidden from the switcher. A suspended pair is two separate windows again.
    updateSwitcher(pair) {
        const asOne = this.config.pairSwitcher && !pair.suspended;
        const [first, second] = this.members(pair);
        if (asOne) {
            this.registry.entries[id(first)] = { window: first, partner: second, first: true };
            this.registry.entries[id(second)] = { window: second, partner: first, first: false };
        } else {
            delete this.registry.entries[id(first)];
            delete this.registry.entries[id(second)];
        }
        for (const w of this.members(pair)) {
            const hide = asOne && id(w) !== pair.front;
            if (!w.deleted && w.skipSwitcher !== hide) {
                w.skipSwitcher = hide;
            }
        }
    }

    // The window is no longer in a pair. If it is still in a stack the script goes on
    // looking after it, and only what belonged to the pair is dropped.
    forget(w) {
        delete this.registry.entries[id(w)];
        this.interaction.delete(id(w));
        this.requested.delete(id(w));
        if (this.model.stackOf(id(w))) {
            return;
        }
        if (!w.deleted && w.skipSwitcher) {
            w.skipSwitcher = false;
        }
        this.windows.delete(id(w));
        this.before.delete(id(w));
        this.unmaximizing.delete(id(w));
    }

    // Raise the partner of `w` to just below it, so the pair shows as a unit.
    raiseTogether(w) {
        const pair = this.model.pairOf(id(w));
        if (!pair || pair.suspended) {
            return;
        }
        const partner = this.windows.get(this.model.partnerOf(id(w)));
        if (w.deleted || partner.deleted) {
            return;
        }
        if (partner.minimized || !onCurrentDesktop(partner, this.workspace)) {
            return;
        }
        const order = this.workspace.stackingOrder.filter(x => x.normalWindow);
        const top = order.length - 1;
        if (order[top] === w && order[top - 1] === partner) {
            return;
        }
        this.workspace.raiseWindow(partner);
        this.workspace.raiseWindow(w);
        this.refreshStrips();
    }

    // --- KWin to model -----------------------------------------------------------

    eligible(w) {
        // Windows the compositor itself creates (pid -1, for example a script's own
        // QML surfaces) also report normalWindow.
        return w.normalWindow && !w.transient && !w.specialWindow && w.pid !== -1
            && w.moveable && w.resizeable && !w.fullScreen && !w.deleted;
    }

    // Focus: an ordinary application window opens maximized, unless its class is on the
    // float list. A window that already arrives maximized, fullscreen or minimized was
    // put that way by the application or a window rule and is left alone.
    wantsFocus(w) {
        return this.eligible(w) && this.focusApplies(w) && w.maximizeMode === 0 && !w.minimized;
    }

    // Is this a window whose normal state, under the current settings, is maximized?
    focusApplies(w) {
        return this.config.focus && w.maximizable
            && !classMatches(this.config.floatClasses, w.resourceClass);
    }

    // Every ordinary window is watched for being maximized, so that the geometry it
    // floated at is known later. A script cannot read KWin's own restore geometry.
    watch(w) {
        if (!w.normalWindow || w.transient || w.pid === -1 || this.watched.has(id(w))) {
            return;
        }
        const links = [];
        this.connect(links, w.maximizedAboutToChange, mode => this.onAboutToMaximize(w, mode));
        // Any window may come to cover a strip of tabs, or stop covering it.
        this.connect(links, w.frameGeometryChanged, () => this.refreshStrips());
        this.connect(links, w.minimizedChanged, () => this.refreshStrips());
        // Every ordinary window can be dragged onto another to pair or stack them.
        this.connect(links, w.interactiveMoveResizeStarted, () => this.onMoveResizeStarted(w));
        this.connect(links, w.interactiveMoveResizeStepped, g => this.onMoveResizeStepped(w, g));
        this.connect(links, w.interactiveMoveResizeFinished, () => this.onMoveResizeFinished(w));
        this.watched.set(id(w), links);
    }

    // Fires before the window changes. Members of a pair are skipped: their geometry is
    // their half, not where they float.
    onAboutToMaximize(w, mode) {
        if (mode !== 0 && w.maximizeMode === 0 && !w.fullScreen && !this.model.pairOf(id(w))) {
            this.floating.set(id(w), rect(w.frameGeometry));
        }
    }

    onAdded(w) {
        this.refreshStrips();
        this.watch(w);
        if (this.wantsFocus(w)) {
            this.log(`focus: maximizing ${w.caption} (${w.resourceClass})`);
            w.setMaximize(true, true);
        }
    }

    noteActivated(w) {
        this.history = [w, ...this.history.filter(x => x !== w)];
    }

    onActivated(w) {
        this.refreshStrips();
        if (!w || !this.eligible(w)) {
            return;
        }
        this.noteActivated(w);
        const stack = this.model.stackOf(id(w));
        if (stack && stack.top !== id(w)) {
            this.bringToTop(stack, w);
        }
        const pair = this.model.pairOf(id(w));
        if (pair && pair.front !== id(w)) {
            pair.front = id(w);
            this.updateSwitcher(pair);
        }
        this.raiseTogether(w);
    }

    onRemoved(w) {
        this.refreshStrips();
        const wasActive = this.history[0] === w;
        this.history = this.history.filter(x => x !== w);
        this.disconnect(this.watched.get(id(w)) ?? []);
        this.watched.delete(id(w));
        this.floating.delete(id(w));
        this.interaction.delete(id(w));
        this.requested.delete(id(w));
        if (this.drag && (this.drag.window === w || (this.drag.shown && this.drag.shown.target === w)
            || (this.drag.candidate && this.drag.candidate.target === w))) {
            this.endDrag();
        }
        if (this.model.stackOf(id(w))) {
            // The rest of the stack keeps the place, and with it the half of a pair.
            this.log(`${w.caption} closed, its stack shows the next window`);
            this.dropFromStack(w, { closed: true, wasActive });
            return;
        }
        const removed = this.model.removeWindow(id(w));
        if (!removed) {
            return;
        }
        const survivor = this.windows.get(removed.survivor);
        const before = this.before.get(id(survivor));
        this.unlinkWindow(w);
        this.unlinkWindow(survivor);
        this.forget(w);
        this.forget(survivor);
        this.log(`pair ${removed.pair.id}: ${w.caption} closed, expanding ${survivor.caption}`);
        this.expand(survivor, before);
    }

    onMoveResizeStarted(w) {
        this.refreshStrips();
        this.interaction.set(id(w), w.resize ? "resize" : "move");
    }

    // While the user drags a member's edge, the partner follows.
    //
    // The signal carries the geometry the drag asks for. The window's frameGeometry
    // trails it, because it only changes once the client has drawn the new size, and it
    // is still behind when the drag ends. So the requested geometry is what counts.
    onMoveResizeStepped(w, geometry) {
        if (this.interaction.get(id(w)) === "move") {
            this.trackDrag(w);
        }
        const pair = this.model.pairOf(id(w));
        if (!pair || pair.suspended) {
            return;
        }
        this.requested.set(id(w), rect(geometry ?? w.frameGeometry));
        if (this.interaction.get(id(w)) === "resize") {
            this.followResize(pair, w, { settle: false });
        }
    }

    onMoveResizeFinished(w) {
        const mode = this.interaction.get(id(w));
        const drop = this.drag && this.drag.window === w ? this.drag.shown : null;
        this.endDrag();
        // settleDrag leaves the window `w` is being dropped on as it is (see there).
        this.dropping = mode === "move" ? drop : null;
        this.kept = null;
        this.settleDrag(w);
        this.dropping = null;
        if (mode === "move" && drop && !this.applyDrop(w, drop) && this.kept) {
            // The drop came to nothing: the partner left behind takes the area after all.
            this.before.delete(id(this.kept.window));
            this.expand(this.kept.window, this.kept.before);
        }
        this.kept = null;
    }

    // --- dragging a window onto another ------------------------------------------
    //
    // A window dragged by its title bar over another, and held still there for a
    // moment, is offered a place: the left or right third of the window underneath
    // pairs the two with the dragged one on that side, the middle stacks it onto the
    // other. The place is shown (registry.drop, drawn by main.qml) and taken if the
    // window is dropped while it shows. A drag that does not rest is an ordinary move.

    trackDrag(w) {
        if (!this.config.dragDrop || !this.eligible(w)) {
            return;
        }
        if (!this.drag || this.drag.window !== w) {
            this.endDrag();
            this.drag = { window: w, candidate: null, shown: null, cancel: null };
        }
        const drag = this.drag;
        const found = this.dropAt(w, this.workspace.cursorPos);
        if (drag.shown && found && sameDrop(found, drag.shown)) {
            return; // still on the place that shows
        }
        // Moved on: what showed is taken away, and the pointer has to rest again.
        if (drag.cancel) {
            drag.cancel();
            drag.cancel = null;
        }
        if (drag.shown) {
            drag.shown = null;
            this.publishDrop();
        }
        drag.candidate = found;
        if (found) {
            drag.cancel = this.after(DROP_HOVER_MS, () => {
                if (this.drag === drag && drag.candidate === found) {
                    drag.cancel = null;
                    drag.shown = found;
                    this.publishDrop();
                }
            });
        }
    }

    endDrag() {
        const drag = this.drag;
        this.drag = null;
        if (drag && drag.cancel) {
            drag.cancel();
        }
        if (drag && drag.shown) {
            this.publishDrop();
        }
    }

    publishDrop() {
        const shown = this.drag ? this.drag.shown : null;
        this.registry.drop = shown ? { kind: shown.kind, x: shown.place.x, y: shown.place.y, width: shown.place.width, height: shown.place.height } : null;
        if (this.registry.onDrop) {
            this.registry.onDrop();
        }
    }

    // What dropping `w` at `pos` would do: { kind: "left" | "right" | "stack", target,
    // place }, where place is the rectangle `w` would get; or null.
    dropAt(w, pos) {
        const ws = this.workspace;
        const own = this.model.stackOf(id(w));
        let target = null;
        // On a strip of tabs: the stack it belongs to.
        for (const strip of this.registry.strips || []) {
            if (contains(strip, pos)) {
                const top = strip.tabs.find(t => t.top);
                target = top ? top.window : null;
                if (!target || (own && own.members.includes(id(target)))) {
                    return null;
                }
                return this.stackDrop(w, target);
            }
        }
        const order = ws.stackingOrder;
        for (let i = order.length - 1; i >= 0 && !target; i--) {
            const o = order[i];
            if (o === w || o.deleted || o.minimized || o.pid === -1 || !onCurrentDesktop(o, ws)
                || (own && own.members.includes(id(o))) || !contains(rect(o.frameGeometry), pos)) {
                continue;
            }
            target = o; // the window the pointer is over, whatever it is
        }
        if (!target || !this.eligible(target) || this.model.topOf(id(target)) !== id(target)
            || target.fullScreen || target.output !== w.output) {
            return null;
        }
        const g = rect(target.frameGeometry);
        const across = (pos.x - g.x) / g.width;
        const side = across < 1 / 3 ? "left" : across > 2 / 3 ? "right" : null;
        // A pair holds two: onto a member of a pair a window can only be stacked. Its
        // own partner is different: the pair ends when the window is dragged out, so
        // the two can be paired the other way round, or stacked.
        const targetPair = this.model.pairOf(id(target));
        if (!side || (targetPair && targetPair !== this.model.pairOf(id(w)))) {
            return this.stackDrop(w, target);
        }
        const area = rect(ws.clientArea(this.maximizeArea, target));
        const half = Math.round(area.width / 2);
        const place = side === "left" ? { x: area.x, y: area.y, width: half, height: area.height }
            : { x: area.x + half, y: area.y, width: area.width - half, height: area.height };
        return { kind: side, target, place };
    }

    stackDrop(w, target) {
        // A window that will still be in a stack of its own after the drag cannot join
        // another: a floating stack is moved as a whole.
        const own = this.model.stackOf(id(w));
        if (own && !own.fill && !this.model.pairOf(id(w))) {
            return null;
        }
        const targetPair = this.model.pairOf(id(target));
        const pair = targetPair && targetPair === this.model.pairOf(id(w)) ? null : targetPair;
        const stack = this.model.stackOf(id(target));
        let place = rect(target.frameGeometry);
        if (targetPair && !pair) {
            // Its own partner will have the whole working area once the pair has ended.
            place = rect(this.workspace.clientArea(this.maximizeArea, target));
        } else if (pair && pair.places && pair.places[id(target)]) {
            place = pair.places[id(target)];
        } else if (stack && (stack.fill || target.maximizeMode === MAXIMIZE_FULL) || target.maximizeMode === MAXIMIZE_FULL) {
            place = rect(this.workspace.clientArea(this.maximizeArea, target));
        }
        return { kind: "stack", target, place };
    }

    applyDrop(w, drop) {
        const target = drop.target;
        if (w.deleted || target.deleted || w.tile) {
            return false; // gone, or KWin's own tiling took the window at a screen edge
        }
        this.log(`${w.caption} was dropped on ${target.caption}: ${drop.kind}`);
        if (drop.kind !== "stack") {
            return this.pair(w, target, drop.kind);
        }
        if (this.kept && this.kept.window === target) {
            // Stacked onto its former partner, the two fill the working area.
            if (!this.stackOnto(w, target)) {
                return false;
            }
            const stack = this.model.stackOf(id(w));
            stack.fill = true;
            this.scheduleSync(stack);
            return true;
        }
        return this.stackOnto(w, target);
    }

    // The end of a drag for the pair or stack the window was in.
    settleDrag(w) {
        const mode = this.interaction.get(id(w));
        this.interaction.delete(id(w));
        this.refreshStrips();
        const requested = this.requested.get(id(w));
        this.requested.delete(id(w));
        const stack = this.model.stackOf(id(w));
        if (stack && mode === "move") {
            const inPair = this.model.pairOf(id(w));
            if (inPair ? inPair.suspended : !stack.fill) {
                // A stack that floats is moved as a whole.
                this.scheduleSync(stack);
                return;
            }
            // Dragged out of a half of a pair, or out of a stack that fills the working
            // area: it leaves the stack, the rest stays.
            const mine = this.dropFromStack(w, { closed: false });
            this.log(`${w.caption} was moved out of its stack`);
            if (mine && mine.geometry) {
                this.setGeometry(w, shapeAtDrop(requested ?? rect(w.frameGeometry), mine.geometry, this.workspace.cursorPos));
            }
            return;
        }
        const pair = this.model.pairOf(id(w));
        if (!pair || pair.suspended) {
            if (stack) {
                if (!pair && mode === "resize") {
                    stack.fill = false; // resized by hand: it floats from here on
                }
                this.scheduleSync(stack);
            }
            return;
        }
        if (mode === "resize") {
            if (requested) {
                this.requested.set(id(w), requested);
            }
            this.followResize(pair, w, { settle: true });
            this.requested.delete(id(w));
        } else if (mode === "move") {
            // The user dragged a member out: it stays where they put it, at the size
            // it floated at before the pair, and the member left behind takes the whole
            // working area.
            const partner = this.windows.get(this.model.partnerOf(id(w)));
            const before = this.before.get(id(partner));
            const mine = this.before.get(id(w));
            this.dissolve(pair, { restore: false });
            this.log(`${w.caption} was moved out of its pair`);
            if (mine && mine.geometry) {
                this.setGeometry(w, shapeAtDrop(requested ?? rect(w.frameGeometry), mine.geometry, this.workspace.cursorPos));
            }
            if (this.dropping && this.dropping.target === partner) {
                // `w` is being dropped back onto its partner, to swap sides or to stack.
                // The partner is not maximized in between: KWin would apply that after
                // the new arrangement had been made. What it was like before the pair
                // is kept for when the new arrangement ends.
                this.kept = { window: partner, before };
                if (before) {
                    this.before.set(id(partner), before);
                }
            } else {
                this.expand(partner, before);
            }
        }
    }

    followResize(pair, w, { settle }) {
        const [a, b] = this.members(pair);
        const member = w === a ? "a" : "b";
        const area = this.workspace.clientArea(this.maximizeArea, a);
        const geometry = this.requested.get(id(w)) ?? w.frameGeometry;
        this.model.setRatio(pair, ratioFromMember(area, pair.orientation, member, geometry));
        if (settle) {
            this.apply(pair);
            return;
        }
        // Mid-drag only the partner is moved; the dragged window belongs to the user.
        const resolved = resolvePair(area, pair.orientation, pair.ratio, a.minSize, b.minSize);
        if (resolved) {
            this.setPlace(member === "a" ? b : a, member === "a" ? resolved.b : resolved.a);
        }
    }

    // Maximizing or fullscreening a member suspends the pair; restoring resumes it.
    onPresentationChanged(w) {
        const unmaximizedByScript = w.maximizeMode === 0 && this.unmaximizing.delete(id(w));
        const stack = this.model.stackOf(id(w));
        if (stack) {
            this.scheduleSync(stack);
        }
        this.refreshStrips();
        const pair = this.model.pairOf(id(w));
        if (!pair) {
            return;
        }
        if (unmaximizedByScript && !pair.suspended) {
            // The un-maximize asked for when pairing has now happened. An application
            // that was maximized from the start has no earlier size to return to and
            // picks one itself, in place of the half it was given (seen with Firefox).
            this.relayout(pair, w);
        }
        const suspended = this.members(pair).some(m =>
            (m.maximizeMode !== 0 && !this.unmaximizing.has(id(m))) || m.fullScreen);
        if (suspended === pair.suspended) {
            return;
        }
        pair.suspended = suspended;
        this.log(`pair ${pair.id}: ${suspended ? "suspended" : "resumed"}`);
        this.updateSwitcher(pair);
        if (!suspended && this.apply(pair, w)) {
            this.raiseTogether(w);
        }
    }

    // The working area changed under a pair: a panel appeared, went or was resized, or
    // the screen changed size. KWin adjusts windows itself when that happens, but not back
    // into a pair (probes/13), so the pair is laid out again.
    //
    // A member's geometry changing is the cue, because by then clientArea() reports the
    // new area; when a panel's window is removed it still reports the old one. Nothing
    // is done unless the area differs from the one the pair was last laid out in, so a
    // window moved by other means is not pulled back.
    onGeometryChanged(w) {
        const stack = this.model.stackOf(id(w));
        if (stack && stack.top === id(w) && !this.model.pairOf(id(w)) && !this.interaction.has(id(w))) {
            this.scheduleSync(stack); // a stack that floats goes where its top goes
        }
        const pair = this.model.pairOf(id(w));
        if (!pair || pair.suspended || !pair.area || this.members(pair).some(m => this.interaction.has(id(m)))) {
            return;
        }
        if (w.deleted || this.unmaximizing.has(id(w))) {
            return;
        }
        // Members on different outputs are on their way to one; onOutputChanged deals
        // with that, and acting here as well would send them back and forth.
        const [a, b] = this.members(pair);
        if (a.output !== b.output) {
            return;
        }
        const area = rect(this.workspace.clientArea(this.maximizeArea, w));
        if (!sameRect(area, pair.area)) {
            this.log(`pair ${pair.id}: the working area changed`);
            this.relayout(pair, w);
            return;
        }
        this.keepInPlace(pair, w);
    }

    // A member changed its size with nobody dragging it: an application restoring a
    // remembered size, for example. It is put back in its place. An application that
    // will not stay there is left alone after a few tries, until it next fits. A member
    // that was only moved, by a shortcut or another script, is not touched.
    keepInPlace(pair, w) {
        const slot = pair.slots && pair.slots[id(w)];
        if (!slot) {
            return;
        }
        pair.strays = pair.strays || {};
        if (nearSize(rect(w.frameGeometry), slot)) {
            pair.strays[id(w)] = 0;
            return;
        }
        const tries = (pair.strays[id(w)] || 0) + 1;
        pair.strays[id(w)] = tries;
        if (tries <= MAX_PUT_BACK) {
            this.log(`pair ${pair.id}: ${w.caption} changed its own size, putting it back`);
            this.relayout(pair, w);
        } else if (tries === MAX_PUT_BACK + 1) {
            this.log(`pair ${pair.id}: ${w.caption} does not stay in its place, leaving it`);
        }
    }

    onScreensChanged() {
        for (const stack of this.model.stacks) {
            this.scheduleSync(stack);
        }
        for (const pair of this.model.pairs) {
            this.onGeometryChanged(this.windows.get(pair.a));
        }
    }

    // A member was sent to another output: the pair is laid out again there, which
    // brings the partner over. A drag between outputs is left to the end of the drag.
    onOutputChanged(w) {
        const pair = this.model.pairOf(id(w));
        if (!pair || this.interaction.has(id(w))) {
            return;
        }
        this.log(`pair ${pair.id}: ${w.caption} is now on ${w.output.name}`);
        this.relayout(pair, w);
    }

    // A member was sent to another virtual desktop: its partner goes with it, so the
    // pair keeps working there. The partner's own change signal ends up here too and
    // finds nothing left to do.
    onDesktopsChanged(w) {
        if (this.model.topOf(id(w)) === id(w)) {
            for (const f of this.followers(w)) {
                if (f.onAllDesktops !== w.onAllDesktops) {
                    f.onAllDesktops = w.onAllDesktops;
                }
                if (!sameDesktops(f, w)) {
                    f.desktops = w.desktops;
                }
            }
        }
        const pair = this.model.pairOf(id(w));
        if (!pair) {
            return;
        }
        const partner = this.windows.get(this.model.partnerOf(id(w)));
        const allDiffers = partner.onAllDesktops !== w.onAllDesktops;
        const listDiffers = !sameDesktops(partner, w);
        if (!allDiffers && !listDiffers) {
            return;
        }
        if (allDiffers) {
            partner.onAllDesktops = w.onAllDesktops;
        }
        if (listDiffers) {
            partner.desktops = w.desktops;
        }
        this.log(`pair ${pair.id}: ${partner.caption} followed ${w.caption} to another desktop`);
    }

    // Native tiling took the window: let it go rather than fight over geometry.
    onTileChanged(w) {
        if (w.tile && this.model.stackOf(id(w))) {
            this.log(`${w.caption} was tiled natively, taking it out of its stack`);
            this.dropFromStack(w, { closed: false });
            return;
        }
        const pair = this.model.pairOf(id(w));
        if (pair && w.tile) {
            this.log(`${w.caption} was tiled natively, releasing its pair`);
            this.dissolve(pair, { restore: false });
        }
    }

    // --- signal bookkeeping ------------------------------------------------------

    link(pair) {
        for (const w of this.members(pair)) {
            this.linkWindow(w);
        }
    }

    // Every window in a pair or a stack is listened to in the same way; the handlers
    // work out what the window is part of.
    linkWindow(w) {
        if (this.links.has(id(w))) {
            return;
        }
        {
            const links = [];
            this.connect(links, w.maximizedChanged, () => this.onPresentationChanged(w));
            this.connect(links, w.fullScreenChanged, () => this.onPresentationChanged(w));
            this.connect(links, w.tileChanged, () => this.onTileChanged(w));
            this.connect(links, w.desktopsChanged, () => this.onDesktopsChanged(w));
            this.connect(links, w.outputChanged, () => this.onOutputChanged(w));
            this.connect(links, w.frameGeometryChanged, () => this.onGeometryChanged(w));
            this.links.set(id(w), links);
        }
    }

    unlink(pair) {
        for (const w of this.members(pair)) {
            this.unlinkWindow(w);
        }
    }

    unlinkWindow(w) {
        if (this.model.stackOf(id(w)) || this.model.pairOf(id(w))) {
            return; // still part of something
        }
        this.disconnect(this.links.get(id(w)) ?? []);
        this.links.delete(id(w));
    }

    connect(links, signal, handler) {
        signal.connect(handler);
        links.push([signal, handler]);
    }

    disconnect(links) {
        for (const [signal, handler] of links) {
            signal.disconnect(handler);
        }
        links.length = 0;
    }
}

function id(w) {
    return String(w.internalId);
}

function centre(w) {
    return w.frameGeometry.x + w.frameGeometry.width / 2;
}

// A window dropped at `drop` gets the size of `floating`. Its top stays where it is, and
// it is placed sideways so that the pointer holds it at the same relative spot, the way
// KWin does when a maximized window is dragged off the top of the screen.
function shapeAtDrop(drop, floating, cursor) {
    let x = drop.x;
    if (cursor && cursor.x >= drop.x && cursor.x <= drop.x + drop.width && drop.width > 0) {
        x = Math.round(cursor.x - (cursor.x - drop.x) * floating.width / drop.width);
    }
    return { x, y: drop.y, width: floating.width, height: floating.height };
}

// The same size to within a pixel or two. KWin snaps geometry to the screen's pixels,
// so on a scaled screen a window does not end up at exactly the numbers it was given.
function nearSize(p, q) {
    return Math.abs(p.width - q.width) < 2 && Math.abs(p.height - q.height) < 2;
}

function contains(r, pos) {
    return pos.x >= r.x && pos.x < r.x + r.width && pos.y >= r.y && pos.y < r.y + r.height;
}

function sameDrop(p, q) {
    return p.kind === q.kind && p.target === q.target;
}

function intersects(p, q) {
    return p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;
}

function sharesDesktop(p, q) {
    return p.onAllDesktops || q.onAllDesktops || p.desktops.some(d => q.desktops.includes(d));
}

function sameDesktops(p, q) {
    return p.desktops.length === q.desktops.length && p.desktops.every(d => q.desktops.includes(d));
}

function onCurrentDesktop(w, workspace) {
    return w.onAllDesktops || w.desktops.includes(workspace.currentDesktop);
}
