// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// The settings of the script, as the controller uses them.

export function makeConfig({ pairSwitcher = true, pairHighlight = true,
    pairChooser = true, dragDrop = true } = {}) {
    return {
        // One entry per pair or stack in the window switcher. Meant for the switcher
        // layout that comes with this script, which draws all the windows of an entry.
        pairSwitcher: pairSwitcher === true || pairSwitcher === "true",
        // The switcher layout highlights both members of a selected pair. For people
        // who have turned off KWin's "show selected window".
        pairHighlight: pairHighlight === true || pairHighlight === "true",
        // The pair shortcut opens the chooser, if the chooser effect is running. Off:
        // it pairs with the window that was active before, as it does without the effect.
        pairChooser: pairChooser === true || pairChooser === "true",
        // A window dragged onto another and held there can be dropped to pair or stack.
        dragDrop: dragDrop === true || dragDrop === "true",
    };
}
