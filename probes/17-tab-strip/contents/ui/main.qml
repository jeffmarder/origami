// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import QtQuick
import QtQuick.Window
import org.kde.kwin
Item {
    id: root
    property var strip: null      // the KWin window of the tab strip
    function find() { return Workspace.windows.find(w => w.pid === -1 && w.caption === "origami-tabs") || null; }
    function report(when) {
        const s = root.strip, a = Workspace.windows.find(w => w.caption === "A");
        console.log("tabprobe", when, "| strip", s ? JSON.stringify([s.x, s.y, s.width, s.height]) + " layer " + s.layer + " border " + !s.noBorder + " skipTaskbar " + s.skipTaskbar + " keepAbove " + s.keepAbove : "none",
            "| order", Workspace.stackingOrder.map(w => w.caption || "?").join(" < "), "| active", Workspace.activeWindow ? Workspace.activeWindow.caption : "none");
    }
    Window {
        id: tabs
        title: "origami-tabs"
        flags: Qt.FramelessWindowHint
        width: 600; height: 32
        color: "#31363b"
        Row {
            anchors.fill: parent
            Repeater {
                model: ["A", "Second tab", "Third"]
                Rectangle {
                    width: 200; height: 32; color: index === 0 ? "#3daee9" : "#31363b"; border.color: "#111"
                    Text { anchors.centerIn: parent; text: modelData; color: "white" }
                    MouseArea { anchors.fill: parent; onClicked: console.log("tabprobe clicked", modelData) }
                }
            }
        }
    }
    Timer { interval: 2500; running: true; onTriggered: {
        tabs.show();
        Qt.callLater(() => {
            root.strip = root.find();
            root.report("shown");
            const a = Workspace.windows.find(w => w.caption === "A");
            const s = root.strip;
            s.skipTaskbar = true; s.skipSwitcher = true; s.skipPager = true;
            s.frameGeometry = Qt.rect(a.x, a.y - 32, a.width, 32);
            later.start();
        });
    } }
    Timer { id: later; interval: 600; onTriggered: root.report("placed above A") }
    Timer { interval: 5200; running: true; onTriggered: root.report("after B opened and click") }
    Timer { interval: 5600; running: true; onTriggered: {
        const a = Workspace.windows.find(w => w.caption === "A");
        Workspace.activeWindow = a; Workspace.raiseWindow(root.strip);
        raised.start();
    } }
    Timer { id: raised; interval: 400; onTriggered: root.report("A activated, strip raised") }
}
