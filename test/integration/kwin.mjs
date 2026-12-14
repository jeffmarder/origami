// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Helpers for driving the sandbox compositor from Node. Run under tools/sandbox.

import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const root = fileURLToPath(new URL("../..", import.meta.url));
const dir = process.env.SANDBOX_DIR;
const logFile = process.env.SANDBOX_KWIN_LOG;
if (!dir || !logFile) {
    throw new Error("run these tests with: npm run test:integration (or test:switcher)");
}

export const settle = () => sleep(350);

function qdbus(...args) {
    return execFileSync("qdbus6", ["org.kde.KWin", ...args], { encoding: "utf8" }).trim();
}

let counter = 0;

// Run a plain KWin script and return what it printed.
export async function evalInKWin(code, wait = 150) {
    const name = `eval-${process.pid}-${counter++}`;
    const file = join(dir, `${name}.js`);
    writeFileSync(file, code);
    const before = readFileSync(logFile, "utf8").split("\n").length;
    const id = qdbus("/Scripting", "org.kde.kwin.Scripting.loadScript", file, name);
    qdbus(`/Scripting/Script${id}`, "org.kde.kwin.Script.run");
    await sleep(wait);
    qdbus("/Scripting", "org.kde.kwin.Scripting.unloadScript", name);
    const lines = readFileSync(logFile, "utf8").split("\n").slice(before - 1);
    const errors = lines.filter(l => l.startsWith("kwin_scripting:"));
    if (errors.length) {
        throw new Error(errors.join("\n"));
    }
    return lines.filter(l => l.startsWith("js: ")).map(l => l.slice(4));
}

// Geometry and state of the test windows by caption, and their stacking order.
export async function state() {
    const [line] = await evalInKWin(`
        const ws = workspace.stackingOrder.filter(w => w.normalWindow && w.pid !== -1);
        const out = { screens: workspace.screens.length, order: ws.map(w => w.caption).join(" < "), active: workspace.activeWindow ? workspace.activeWindow.caption : null };
        for (const w of ws) out[w.caption] = { cls: w.resourceClass, geo: [w.x, w.y, w.width, w.height], max: w.maximizeMode, min: w.minimized, skip: w.skipSwitcher, tiled: !!w.tile, output: w.output.name, desks: w.desktops.map(d => d.name).join(",") };
        print(JSON.stringify(out));`);
    return JSON.parse(line);
}

// The strips of tabs the script shows: [x, y, width, height] each, left to right.
export async function strips() {
    const [line] = await evalInKWin(`
        print(JSON.stringify(workspace.windowList().filter(w => w.pid === -1 && w.caption.startsWith("origami-tabs-"))
            .map(w => [w.x, w.y, w.width, w.height]).sort((p, q) => p[0] - q[0])));`);
    return JSON.parse(line);
}

export async function onWindow(caption, body) {
    await evalInKWin(`const w = workspace.windowList().find(w => w.caption === ${JSON.stringify(caption)}); ${body}`);
    await settle();
}

export const activate = caption => onWindow(caption, "workspace.activeWindow = w;");

export async function shortcut(name) {
    execFileSync("qdbus6", ["org.kde.kglobalaccel", "/component/kwin",
        "org.kde.kglobalaccel.Component.invokeShortcut", name]);
    await settle();
}

// Drive the pointer and the keyboard; see tools/input for the actions.
export async function input(...actions) {
    execFileSync(join(root, "tools/input"), actions.map(String), { stdio: ["ignore", "ignore", "inherit"] });
    await settle();
}
export const pointer = input;

const clients = new Map();

// Write the script's settings and have KWin read them again.
export async function configure(settings) {
    for (const [key, value] of Object.entries(settings)) {
        execFileSync("kwriteconfig6", ["--file", "kwinrc", "--group", "Script-origami", "--key", key, String(value)]);
    }
    qdbus("/KWin", "org.kde.KWin.reconfigure");
    await settle();
}

// Start any program as a client and wait for a window with this caption.
export async function openApp(caption, command, ...args) {
    const child = spawn(command, args, { stdio: "ignore" });
    clients.set(caption, child);
    for (let i = 0; i < 80; i++) {
        await sleep(100);
        if ((await state())[caption]) {
            await settle();
            return;
        }
    }
    throw new Error(`window ${caption} did not appear`);
}

export async function open(caption, ...min) {
    const child = spawn("qml6", [join(root, "tools/testwindow.qml"), "--", caption, ...min.map(String)], { stdio: "ignore" });
    clients.set(caption, child);
    for (let i = 0; i < 50; i++) {
        await sleep(100);
        if ((await state())[caption]) {
            await settle();
            return;
        }
    }
    throw new Error(`window ${caption} did not appear`);
}

// Start a client that has no caption to wait for, such as tools/testpanel.qml.
export async function start(name, command, ...args) {
    clients.set(name, spawn(command, args, { stdio: "ignore" }));
    await sleep(1200);
}

export function run(command, ...args) {
    return execFileSync(command, args, { encoding: "utf8" });
}

export async function close(caption) {
    clients.get(caption).kill();
    clients.delete(caption);
    await settle();
}

export function closeAll() {
    for (const child of clients.values()) {
        child.kill();
    }
    clients.clear();
}

export async function loadOrigami() {
    const started = () => readFileSync(logFile, "utf8").split("origami: started").length;
    const before = started();
    const id = qdbus("/Scripting", "org.kde.kwin.Scripting.loadDeclarativeScript",
        join(root, "package/contents/ui/main.qml"), "origami");
    qdbus(`/Scripting/Script${id}`, "org.kde.kwin.Script.run");
    await settle();
    const log = readFileSync(logFile, "utf8");
    if (started() === before) {
        throw new Error("the script did not start:\n" + log.split("\n").filter(l => /kwin_scripting|\.qml|\.mjs/.test(l)).join("\n"));
    }
}

export function unloadOrigami() {
    qdbus("/Scripting", "org.kde.kwin.Scripting.unloadScript", "origami");
    return settle();
}

export function origamiLog() {
    return readFileSync(logFile, "utf8").split("\n").filter(l => l.includes("origami:") || l.includes("main.qml") || l.includes(".mjs"));
}
