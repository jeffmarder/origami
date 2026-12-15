// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Focus: which new windows open maximized. The answer comes from a list of window
// classes the user can read and change, not from guessing by size or type.

// Classes left floating by default. An entry matches a window class that equals it or
// ends in ".entry", so "dolphin" covers "org.kde.dolphin".
export const DEFAULT_FLOAT_CLASSES = [
    "dolphin",
    "kcalc",
    "systemsettings",
    "spectacle",
    "yakuake",
    "krunner",
    "plasmashell",
    "polkit-kde-authentication-agent-1",
    "xwaylandvideobridge",
    // The file dialog that Plasma shows for other applications. It is a window of its
    // own, not marked as anyone's dialog, and it remembers being maximized.
    "org.freedesktop.impl.portal.desktop.kde",
];

// The list as the user writes it in the settings: separated by commas or whitespace.
export function parseClassList(text) {
    return String(text).split(/[\s,]+/).map(entry => entry.toLowerCase()).filter(entry => entry !== "");
}

export function classMatches(list, windowClass) {
    const cls = String(windowClass).toLowerCase();
    return cls !== "" && list.some(entry => cls === entry || cls.endsWith("." + entry));
}

export function makeConfig({ focus = true, floatClasses = DEFAULT_FLOAT_CLASSES, pairSwitcher = true, pairHighlight = true,
    pairChooser = true, dragDrop = true } = {}) {
    return {
        focus: focus === true || focus === "true",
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
        floatClasses: typeof floatClasses === "string" ? parseClassList(floatClasses) : floatClasses.slice(),
    };
}
