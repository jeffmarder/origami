// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Acts out the demo at the top of the README while tools/record films it. Run inside
// the sandbox with all three packages installed:
//
//   tools/sandbox --size 1280x720 --setup test/switcher/setup.sh -- node tools/readme-video.mjs DIR
//   tools/record compose DIR assets/demo.gif
//
// It starts Kate, Konsole, Okular and KCalc, so those have to be installed. The
// shortcuts are invoked by name; the captions say which keys they are by default.

import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import * as kwin from "../test/integration/kwin.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dir = resolve(process.argv[2]);
const W = 1280, H = 720;

const captions = [];
const say = async (text, seconds = 1.2) => {
    captions.push([Date.now() / 1000, text]);
    await sleep(seconds * 1000);
};
const byClass = (cls, body) => kwin.evalInKWin(
    `const w = workspace.windowList().find(w => w.normalWindow && w.resourceClass.indexOf(${JSON.stringify(cls)}) >= 0); ${body}`, 300);
const activate = cls => byClass(cls, "workspace.activeWindow = w;");
const key = (...codes) => kwin.input(...codes.flatMap(c => ["keydown", c, "keyup", c, "sleep", 0.5]));
const ENTER = 28, RIGHT = 106, ALT = 56, TAB = 15;

await kwin.configure({ pairChooser: true, pairSwitcher: true });
await kwin.input("move", W / 2, H / 2);
await kwin.start("kate", "kate", "-n", join(root, "package/contents/code/model.mjs"));
const recorder = spawn(join(root, "tools/record"), ["capture", dir], { stdio: "inherit" });
await sleep(1500);

await say("Your windows open as they always did", 1);
await kwin.start("konsole", "konsole", "--workdir", "/usr/share", "-e", "env", "PS1=$ ", "bash", "--norc", "--noprofile");
await kwin.start("okular", "okular", join(root, "LICENSES/GPL-2.0-or-later.txt"));
await sleep(600);

await activate("kate");
await say("Meta+Alt+J: pair this window with another", 0.6);
await kwin.shortcut("OrigamiPair");
await sleep(1500);
await key(RIGHT, ENTER); // the viewer was used last and is first; the terminal is next
await say("The two fill the screen side by side, and stay together", 1.8);

await say("Drag the edge between them: both resize");
await kwin.input("glide", W / 2, 400, "sleep", 0.3, "down", "glide", 520, 400, "sleep", 0.5, "glide", 700, 400, "sleep", 0.3, "up");
await sleep(900);

await activate("okular");
await say("Another window on top does not disturb the pair", 1.6);
await say("Meta+Alt+G: stack this window with another", 0.6);
await kwin.shortcut("OrigamiStack");
await sleep(1500);
await key(RIGHT, ENTER); // the editor is first; the terminal is next
await say("It shares the terminal's half. Each window has a tab", 2);

const stripY = 15;
const [strip] = await kwin.strips();
await say("Click a tab to show that window");
await kwin.input("glide", strip[0] + 90, stripY, "sleep", 0.3, "down", "up");
await sleep(1300);
await kwin.input("glide", strip[0] + 330, stripY, "sleep", 0.3, "down", "up");
await sleep(1300);

await say("Meta+Alt+] and Meta+Alt+[ : next and previous window of the stack", 0.8);
await kwin.shortcut("OrigamiStackNext");
await sleep(900);
await kwin.shortcut("OrigamiStackPrevious");
await sleep(900);

await kwin.start("kcalc", "kcalc");
await say("Alt+Tab shows the arrangement as one entry", 0.5);
await kwin.input("keydown", ALT, "keydown", TAB, "keyup", TAB, "sleep", 2.2, "keyup", ALT);
await sleep(1200);
await kwin.close("kcalc");

await say("Meta+Alt+U: take the window out of its stack. It goes back to where it was", 0.6);
await kwin.shortcut("OrigamiUnpair");
await sleep(1800);

await activate("kate");
await say("Close one of a pair: the other takes the whole screen", 1);
await kwin.close("kate");
await sleep(1800);

await activate("okular");
await say("Two windows stacked on their own fill the screen under their tabs", 0.8);
await kwin.shortcut("OrigamiStack");
await sleep(1500);
await key(ENTER); // the terminal is the only other window
await sleep(1000);
const [full] = await kwin.strips();
await kwin.input("glide", full[0] + 90, stripY, "sleep", 0.3, "down", "up");
await sleep(1500);

await say("Meta+Alt+Backspace: everything back as it was", 0.6);
await kwin.shortcut("OrigamiDissolveAll");
await sleep(1800);

// The same with the mouse. Whatever is on top is taken by its title bar.
await say("With the mouse: drag a window over another and hold still", 0.6);
await kwin.input("glide", W / 2, 12, "sleep", 0.3, "down", "glide", W / 2, 180, "glide", 220, 380, "sleep", 1.8, "up");
await say("Dropped on the left third: a pair. The middle would stack", 2.2);
await kwin.shortcut("OrigamiDissolveAll");
await say("", 0.8);
captions.push([Date.now() / 1000, ""]);

recorder.kill("SIGTERM");
await sleep(800);
writeFileSync(join(dir, "captions.json"), JSON.stringify(captions));
console.log(kwin.origamiLog().slice(-14).join("\n"));
kwin.closeAll();
process.exit(0);
