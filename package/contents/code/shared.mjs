// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// State the script shares with the window switcher layout (switcher/ in the repository).
// KWin runs both in one QML engine, and a module is loaded once per engine, so the two
// see the same object as long as they import this file from the same place.
//
// entries: window id -> { window, partner: the other member's window, first: true for
// the left or top member }. A window has an entry only while its pair is shown as one entry in the
// switcher: the pairSwitcher setting is on and the pair is not suspended.
// highlight: whether the layout asks KWin to highlight both members of a selected pair.
// chooser: set by the chooser effect while it runs: { show({ active, candidates, pick }) }.
export const registry = { entries: {}, stacks: {}, highlight: true, chooser: null };
