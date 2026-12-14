// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Virtual desktops and activities: what a script sees when windows and the user move.
// Expects windows titled A and B.
const find = t => workspace.windowList().find(w => w.caption === t);
const a = find("A"), b = find("B");
const steps = [];
const later = f => steps.push(f);
const timer = new QTimer(); timer.interval = 300;
timer.timeout.connect(() => { const f = steps.shift(); if (f) { try { f(); } catch (e) { print("ERROR", e); } } else timer.stop(); });
const names = ds => ds.map(d => d.name).join(",");
workspace.currentDesktopChanged.connect(old => print("  signal currentDesktopChanged from", old && old.name, "to", workspace.currentDesktop.name));
workspace.desktopsChanged.connect(() => print("  signal desktopsChanged", names(workspace.desktops)));
a.desktopsChanged.connect(() => print("  signal A.desktopsChanged", names(a.desktops)));
a.outputChanged.connect(() => print("  signal A.outputChanged", a.output.name));
print("desktops", names(workspace.desktops), "activities", workspace.activities, "current", workspace.currentActivity);
print("screens", workspace.screens.map(s => s.name));
later(() => workspace.createDesktop(1, "second"));
later(() => { print("move A to second desktop"); a.desktops = [workspace.desktops[1]]; });
later(() => { print("A on", names(a.desktops), "B on", names(b.desktops), "A hidden", a.hidden, "A minimized", a.minimized);
    print("root tiles differ per desktop:", workspace.rootTile(workspace.activeScreen, workspace.desktops[0]) !== workspace.rootTile(workspace.activeScreen, workspace.desktops[1])); });
later(() => { print("switch to second"); workspace.currentDesktop = workspace.desktops[1]; });
later(() => { print("active", workspace.activeWindow && workspace.activeWindow.caption); a.onAllDesktops = true; });
later(() => { print("A onAllDesktops", a.onAllDesktops, "desktops", JSON.stringify(names(a.desktops))); a.onAllDesktops = false; });
later(() => { if (workspace.screens.length > 1) { print("send A to second screen"); workspace.sendClientToScreen(a, workspace.screens[1]); } });
later(() => { print("A output", a.output.name, "geo", a.x, a.y, a.width, a.height); workspace.currentDesktop = workspace.desktops[0]; });
later(() => workspace.removeDesktop(workspace.desktops[1]));
later(() => print("after removing the desktop: A on", names(a.desktops)));
timer.start();
