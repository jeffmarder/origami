// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// Can a declarative script show its own surface and place it where it wants?
// Three variants, because the first attempt (a Window with BypassWindowManagerHint
// and visible: true set declaratively) reported visible === false.
import QtQuick
import QtQuick.Window
import org.kde.kwin

Item {
    id: root
    Window {
        id: plain
        flags: Qt.FramelessWindowHint
        x: 300; y: 40; width: 400; height: 30
        color: "#c33"
        title: "plain"
    }
    Window {
        id: bypass
        flags: Qt.FramelessWindowHint | Qt.BypassWindowManagerHint
        x: 300; y: 100; width: 400; height: 30
        color: "#33c"
        title: "bypass"
    }
    Window {
        id: osd
        flags: Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint | Qt.ToolTip
        x: 300; y: 160; width: 400; height: 30
        color: "#3c3"
        title: "tooltip"
    }
    Component.onCompleted: { plain.show(); bypass.show(); osd.show(); }
    Timer {
        interval: 800; running: true
        onTriggered: {
            for (const s of [plain, bypass, osd])
                console.log("script window", s.title, s.x, s.y, s.width, s.height, "visible", s.visible);
            for (const w of Workspace.stackingOrder)
                console.log("  kwin sees:", w.caption || "(no caption)", "class", w.resourceClass, "type", w.windowType,
                    "layer", w.layer, "geo", w.x, w.y, w.width, w.height, "normal", w.normalWindow,
                    "managed", w.managed, "skipSwitcher", w.skipSwitcher, "pid", w.pid);
            plain.x = 900;
            again.start();
        }
    }
    Timer {
        id: again; interval: 300
        onTriggered: {
            const w = Workspace.stackingOrder.find(w => w.caption === "plain");
            console.log("after moving plain to x=900: kwin geo", w ? [w.x, w.y].join(",") : "not found");
        }
    }
}
