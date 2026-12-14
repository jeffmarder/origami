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

export class Controller {
    // `config` is what makeConfig() returns. Without one, Focus is off.
    // `defer` runs a function once the compositor has finished what it is doing now.
    // `registry` is the object shared with the window switcher layout (shared.mjs).
    constructor({ workspace, maximizeArea, log = () => {}, config = makeConfig({ focus: false }), defer = f => f(),
        registry = { entries: {} } }) {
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
        this.log("stopped");
    }

    // Settings changed. Windows that are already open stay as they are.
    setConfig(config) {
        this.config = config;
        this.registry.highlight = config.pairHighlight;
        for (const pair of this.model.pairs) {
            this.updateSwitcher(pair);
        }
    }

    // --- actions -----------------------------------------------------------------

    // The windows `active` could be paired with, the most recently used first.
    candidatesFor(active) {
        return this.history.filter(w => w !== active && this.eligible(w)
            && !this.model.pairOf(id(w)) && !w.minimized
            && w.output === active.output && sharesDesktop(w, active));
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
        chooser.show({ active, candidates, pick: other => this.pair(active, other) });
        return true;
    }

    // Pair two windows. Checked again here: with the chooser, time has passed since the
    // candidates were listed.
    pair(active, other) {
        const ws = this.workspace;
        if (active.deleted || !this.eligible(active) || this.model.pairOf(id(active))
            || !this.candidatesFor(active).includes(other)) {
            this.log("pair: these two windows can no longer be paired");
            return false;
        }
        // Whichever is further left stays left; on a tie the earlier window goes left.
        const [first, second] = centre(active) < centre(other) ? [active, other] : [other, active];
        for (const w of [first, second]) {
            // `geometry` is the window's floating geometry: what it has now, or for a
            // maximized window what it had before, if the script saw it being maximized.
            const maximized = w.maximizeMode === MAXIMIZE_FULL;
            this.before.set(id(w), {
                maximized,
                geometry: maximized ? this.floating.get(id(w)) ?? null : rect(w.frameGeometry),
            });
            if (w.maximizeMode !== 0) {
                // Applied later: until then the window still reads as maximized, which
                // must not count as the user maximizing a member.
                this.unmaximizing.add(id(w));
                w.setMaximize(false, false);
            }
            this.windows.set(id(w), w);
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

    // Dissolve the active window's pair and put both members back as they were.
    unpairActive() {
        const active = this.workspace.activeWindow;
        const pair = active && this.model.pairOf(id(active));
        if (!pair) {
            this.log("unpair: the active window is not paired");
            return false;
        }
        this.dissolve(pair, { restore: true });
        return true;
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

    // Emergency action: dissolve every pair and put the windows back as they were.
    dissolveAll() {
        for (const pair of this.model.pairs) {
            this.dissolve(pair, { restore: true });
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
        pair.slots = { [pair.a]: resolved.a, [pair.b]: resolved.b };
        this.setGeometry(a, resolved.a);
        this.setGeometry(b, resolved.b);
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

    dissolve(pair, { restore }) {
        const members = this.members(pair);
        this.unlink(pair);
        this.model.dissolve(pair);
        for (const w of members) {
            const before = this.before.get(id(w));
            this.forget(w);
            if (!restore || !before || w.deleted || w.maximizeMode !== 0 || w.fullScreen) {
                continue;
            }
            // A window Focus would open maximized goes back to maximized, whatever shape
            // it had when it was paired: that shape is often the half left over from an
            // earlier pair. It becomes the geometry the window un-maximizes to.
            if (before.maximized || this.focusApplies(w)) {
                this.expand(w, before);
            } else {
                w.frameGeometry = before.geometry;
            }
        }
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

    forget(w) {
        if (!w.deleted && w.skipSwitcher) {
            w.skipSwitcher = false;
        }
        delete this.registry.entries[id(w)];
        this.windows.delete(id(w));
        this.before.delete(id(w));
        this.interaction.delete(id(w));
        this.requested.delete(id(w));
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
        if (!w || !this.eligible(w)) {
            return;
        }
        this.noteActivated(w);
        const pair = this.model.pairOf(id(w));
        if (pair && pair.front !== id(w)) {
            pair.front = id(w);
            this.updateSwitcher(pair);
        }
        this.raiseTogether(w);
    }

    onRemoved(w) {
        this.history = this.history.filter(x => x !== w);
        this.disconnect(this.watched.get(id(w)) ?? []);
        this.watched.delete(id(w));
        this.floating.delete(id(w));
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
        this.interaction.set(id(w), w.resize ? "resize" : "move");
    }

    // While the user drags a member's edge, the partner follows.
    //
    // The signal carries the geometry the drag asks for. The window's frameGeometry
    // trails it, because it only changes once the client has drawn the new size, and it
    // is still behind when the drag ends. So the requested geometry is what counts.
    onMoveResizeStepped(w, geometry) {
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
        this.interaction.delete(id(w));
        const requested = this.requested.get(id(w));
        this.requested.delete(id(w));
        const pair = this.model.pairOf(id(w));
        if (!pair || pair.suspended) {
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
            this.expand(partner, before);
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
            this.setGeometry(member === "a" ? b : a, member === "a" ? resolved.b : resolved.a);
        }
    }

    // Maximizing or fullscreening a member suspends the pair; restoring resumes it.
    onPresentationChanged(w) {
        const unmaximizedByScript = w.maximizeMode === 0 && this.unmaximizing.delete(id(w));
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
        const pair = this.model.pairOf(id(w));
        if (pair && w.tile) {
            this.log(`${w.caption} was tiled natively, releasing its pair`);
            this.dissolve(pair, { restore: false });
        }
    }

    // --- signal bookkeeping ------------------------------------------------------

    link(pair) {
        for (const w of this.members(pair)) {
            const links = [];
            this.connect(links, w.interactiveMoveResizeStarted, () => this.onMoveResizeStarted(w));
            this.connect(links, w.interactiveMoveResizeStepped, g => this.onMoveResizeStepped(w, g));
            this.connect(links, w.interactiveMoveResizeFinished, () => this.onMoveResizeFinished(w));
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

function sharesDesktop(p, q) {
    return p.onAllDesktops || q.onAllDesktops || p.desktops.some(d => q.desktops.includes(d));
}

function sameDesktops(p, q) {
    return p.desktops.length === q.desktops.length && p.desktops.every(d => q.desktops.includes(d));
}

function onCurrentDesktop(w, workspace) {
    return w.onAllDesktops || w.desktops.includes(workspace.currentDesktop);
}
