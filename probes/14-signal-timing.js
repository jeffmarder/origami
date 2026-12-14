// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Which signals does a script receive before its own write returns, and which later?
// Expects windows titled A and B.
const find = t => workspace.windowList().find(w => w.caption === t);
const a = find("A"), b = find("B");
let inside = null;
const seen = [];
const watch = (obj, name, label) => obj[name].connect(() => seen.push(`${label} ${inside ? "DURING " + inside : "later"}`));
watch(a, "frameGeometryChanged", "A.frameGeometryChanged");
watch(a, "maximizedChanged", "A.maximizedChanged");
watch(a, "maximizedAboutToChange", "A.maximizedAboutToChange");
watch(a, "fullScreenChanged", "A.fullScreenChanged");
watch(a, "desktopsChanged", "A.desktopsChanged");
watch(a, "minimizedChanged", "A.minimizedChanged");
watch(a, "stackingOrderChanged", "A.stackingOrderChanged");
watch(workspace, "windowActivated", "workspace.windowActivated");
const steps = [];
const act = (label, f) => steps.push(() => { inside = label; f(); inside = null; });
const timer = new QTimer(); timer.interval = 300;
timer.timeout.connect(() => { const f = steps.shift(); if (f) f(); else { timer.stop(); for (const s of seen) print(s); } });
workspace.createDesktop(1, "second");
act("frameGeometry=", () => { a.frameGeometry = { x: 10, y: 10, width: 700, height: 500 }; });
act("setMaximize(true)", () => a.setMaximize(true, true));
act("setMaximize(false)", () => a.setMaximize(false, false));
act("fullScreen=true", () => { a.fullScreen = true; });
act("fullScreen=false", () => { a.fullScreen = false; });
act("desktops=", () => { a.desktops = [workspace.desktops[1]]; });
act("desktops= back", () => { a.desktops = [workspace.desktops[0]]; });
act("minimized=true", () => { a.minimized = true; });
act("minimized=false", () => { a.minimized = false; });
act("activeWindow=B", () => { workspace.activeWindow = b; });
act("raiseWindow(A)", () => workspace.raiseWindow(a));
timer.start();
