// SPDX-License-Identifier: GPL-2.0-or-later
import QtQuick
import org.kde.kwin
import "../code/controller.mjs" as Origami

Item {
    id: root

    property var controller: null

    Component.onCompleted: {
        controller = new Origami.Controller({
            workspace: Workspace,
            maximizeArea: KWin.MaximizeArea,
            log: (...args) => console.log("origami:", ...args),
        });
        controller.start();
    }
    Component.onDestruction: controller.stop()

    ShortcutHandler {
        name: "OrigamiPair"
        text: "Origami: Pair Active Window with Previous Window"
        sequence: "Meta+Alt+P"
        onActivated: root.controller.pairActive()
    }
    ShortcutHandler {
        name: "OrigamiUnpair"
        text: "Origami: Separate Active Window's Pair"
        sequence: "Meta+Alt+U"
        onActivated: root.controller.unpairActive()
    }
    ShortcutHandler {
        name: "OrigamiDissolveAll"
        text: "Origami: Dissolve All Arrangements"
        sequence: "Meta+Alt+Backspace"
        onActivated: root.controller.dissolveAll()
    }
}
