// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Register a shortcut; the shell side then looks for it in kglobalaccel and invokes it.
registerShortcut("OrigamiProbe", "Origami probe shortcut", "Meta+Ctrl+Alt+P", () => print("shortcut fired"));
print("registered");
