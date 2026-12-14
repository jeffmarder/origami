// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Takes the pictures in the README. Run inside the sandbox with all three packages
// installed:
//
//   tools/sandbox --size 1600x900 --setup test/switcher/setup.sh -- node tools/readme-screenshots.mjs assets
//
// It starts Kate, Konsole, Okular and KCalc, so those have to be installed.

import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as kwin from "../test/integration/kwin.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2] ?? "assets");
const shot = name => kwin.input("run", `timeout 10 ${join(root, "tools/screenshot")} ${join(out, name)}`);

// Windows are found by application, since real applications choose their own titles.
const byClass = (cls, body) => kwin.evalInKWin(
    `const w = workspace.windowList().find(w => w.normalWindow && w.resourceClass.indexOf(${JSON.stringify(cls)}) >= 0); ${body}`, 400);
const activate = cls => byClass(cls, "workspace.activeWindow = w;");

await kwin.configure({ focus: true, pairChooser: true, pairSwitcher: true });
await kwin.start("kate", "kate", "-n", join(root, "package/contents/code/model.mjs"));
await kwin.start("konsole", "konsole", "--workdir", "/usr/share", "-e", "env", "PS1=$ ", "bash", "--norc", "--noprofile");
await kwin.start("okular", "okular", join(root, "LICENSES/GPL-2.0-or-later.txt"));
await kwin.start("kcalc", "kcalc");
await kwin.settle();

// The chooser, asked for from the editor.
await activate("konsole");
await activate("kate");
await kwin.shortcut("OrigamiPair");
await kwin.settle();
await shot("chooser.png");
await kwin.input("keydown", 28, "keyup", 28); // Enter: pair with the first one listed, the terminal
await kwin.settle();
await shot("pair.png");

// The document viewer joins the terminal's half. The editor is listed first, as the
// window used last, so the terminal is one step to the right.
await activate("okular");
await kwin.shortcut("OrigamiStack");
await kwin.settle();
await kwin.input("keydown", 106, "keyup", 106, "sleep", 0.3, "keydown", 28, "keyup", 28);
await kwin.settle();
await kwin.settle();
await shot("stack.png");

console.log(JSON.stringify(await kwin.strips()));
console.log(kwin.origamiLog().slice(-8).join("\n"));
kwin.closeAll();
process.exit(0);
