// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// A client window that changes its own size some time after it opens, the way an
// application does when it restores a remembered window size.
//   qml6 tools/testresizer.qml -- TITLE SECONDS WIDTH HEIGHT
import QtQuick
import QtQuick.Window

Window {
    id: win
    readonly property var args: {
        const a = Qt.application.arguments;
        return a.slice(a.indexOf("--") + 1);
    }
    title: args[0] || "resizer"
    width: 640
    height: 480
    visible: true
    color: "#a62"
    Text { anchors.centerIn: parent; text: parent.title; font.pixelSize: 48 }
    Timer {
        interval: Number(win.args[1] || 3) * 1000
        running: true
        onTriggered: { win.width = Number(win.args[2] || 1600); win.height = Number(win.args[3] || 900); }
    }
}
