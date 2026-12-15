// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FLOAT_CLASSES, parseClassList, classMatches, makeConfig } from "../../package/contents/code/focus.mjs";

test("a class list is split on commas and whitespace and lower-cased", () => {
    assert.deepEqual(parseClassList("Dolphin, kcalc  org.kde.Spectacle\n,,"), ["dolphin", "kcalc", "org.kde.spectacle"]);
    assert.deepEqual(parseClassList(""), []);
    assert.deepEqual(parseClassList("  "), []);
});

test("an entry matches the same class or one that ends in .entry", () => {
    const list = ["dolphin", "org.kde.kcalc"];
    assert.equal(classMatches(list, "dolphin"), true);
    assert.equal(classMatches(list, "org.kde.dolphin"), true);
    assert.equal(classMatches(list, "org.kde.Dolphin"), true);
    assert.equal(classMatches(list, "org.kde.kcalc"), true);
    assert.equal(classMatches(list, "kcalc"), false, "a full id does not match a shorter class");
    assert.equal(classMatches(list, "notdolphin"), false);
    assert.equal(classMatches(list, "org.kde.dolphin.helper"), false);
    assert.equal(classMatches(list, ""), false);
    assert.equal(classMatches([], "dolphin"), false);
});

test("the default list covers the agreed applications by their real ids", () => {
    for (const cls of ["org.kde.dolphin", "org.kde.kcalc", "systemsettings", "org.kde.spectacle", "org.kde.yakuake", "org.kde.krunner"]) {
        assert.equal(classMatches(DEFAULT_FLOAT_CLASSES, cls), true, cls);
    }
    for (const cls of ["org.kde.kate", "firefox", "org.kde.konsole"]) {
        assert.equal(classMatches(DEFAULT_FLOAT_CLASSES, cls), false, cls);
    }
});

test("settings arrive as text or as values and come out normalised", () => {
    assert.deepEqual(makeConfig(), { focus: true, pairSwitcher: true, pairHighlight: true, pairChooser: true, dragDrop: true, floatClasses: DEFAULT_FLOAT_CLASSES });
    assert.deepEqual(makeConfig({ focus: "false", floatClasses: "Kate, qml", pairSwitcher: "true", pairHighlight: "false", pairChooser: "false" }),
        { focus: false, pairSwitcher: true, pairHighlight: false, pairChooser: false, dragDrop: true, floatClasses: ["kate", "qml"] });
    assert.equal(makeConfig({ focus: "true" }).focus, true);
    assert.equal(makeConfig({ focus: false }).focus, false);
    assert.deepEqual(makeConfig({ floatClasses: "" }).floatClasses, []);
    assert.notEqual(makeConfig().floatClasses, DEFAULT_FLOAT_CLASSES, "the default list is copied, not shared");
});

test("Plasma's file dialog for other applications is on the default float list", () => {
    assert.ok(classMatches(makeConfig().floatClasses, "org.freedesktop.impl.portal.desktop.kde"));
});
