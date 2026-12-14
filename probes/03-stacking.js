// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Can a script raise two windows together when one of them is activated?
// Expects windows titled A, B (the pair) and C (unrelated, on top).
const find = t => workspace.windowList().find(w => w.caption === t);
const a = find("A"), b = find("B"), c = find("C");
const order = () => workspace.stackingOrder.filter(w => w.normalWindow).map(w => w.caption).join(" < ");
const steps = [];
const later = f => steps.push(f);
const t = new QTimer(); t.interval = 200;
t.timeout.connect(() => { const f = steps.shift(); if (f) f(); else t.stop(); });

workspace.windowActivated.connect(w => print("activated", w ? w.caption : null));
print("start", order(), "active", workspace.activeWindow && workspace.activeWindow.caption);

later(() => { workspace.activeWindow = c; });
later(() => print("C activated:", order()));
later(() => { workspace.activeWindow = a; });
later(() => print("A activated, no help:", order()));
later(() => { workspace.activeWindow = c; });
later(() => { workspace.raiseWindow(b); workspace.activeWindow = a; });
later(() => print("raise B then activate A:", order(), "active", workspace.activeWindow.caption));
// Does activating through the script API raise at all, or only focus?
later(() => { workspace.activeWindow = c; });
later(() => { workspace.raiseWindow(a); });
later(() => print("raiseWindow(A) only:", order(), "active", workspace.activeWindow.caption));
// constrain(below, above): does a constraint make B follow A?
later(() => { workspace.activeWindow = c; });
later(() => { workspace.constrain(b, a); print("constrain(B below A):", order()); });
later(() => { workspace.activeWindow = a; });
later(() => print("activate A with constraint:", order()));
later(() => { workspace.activeWindow = c; });
later(() => { workspace.activeWindow = b; });
later(() => print("activate B with constraint:", order()));
later(() => { workspace.unconstrain(b, a); workspace.activeWindow = c; });
later(() => print("unconstrained, C activated:", order()));
t.start();
