// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// A plain client window for sandbox tests.
//   qml6 tools/testwindow.qml -- TITLE [MIN_WIDTH MIN_HEIGHT]
import QtQuick
import QtQuick.Window

Window {
    readonly property var args: {
        const a = Qt.application.arguments;
        return a.slice(a.indexOf("--") + 1);
    }
    title: args[0] || "test"
    width: 640
    height: 480
    minimumWidth: Number(args[1] || 0)
    minimumHeight: Number(args[2] || 0)
    visible: true
    color: "#2a6"
    Text { anchors.centerIn: parent; text: parent.title; font.pixelSize: 48 }
}
