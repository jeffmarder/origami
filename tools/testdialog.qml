// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// A client window that opens a modal child window, for sandbox tests.
//   qml6 tools/testdialog.qml
import QtQuick
import QtQuick.Window

Window {
    id: main
    title: "Parent"
    width: 640; height: 480
    visible: true
    Window {
        title: "Child"
        width: 300; height: 200
        transientParent: main
        modality: Qt.WindowModal
        flags: Qt.Dialog
        visible: true
    }
}
