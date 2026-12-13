// SPDX-License-Identifier: GPL-2.0-or-later
import QtQuick
import org.kde.kwin
import "../code/controller.mjs" as Origami
import "../code/focus.mjs" as Focus

Item {
    id: root

    property var controller: null

    // Settings live in kwinrc, group [Script-origami]:
    //   focus         true or false: open ordinary application windows maximized
    //   floatClasses  window classes to leave floating, separated by commas or spaces
    function readConfig() {
        return Focus.makeConfig({
            focus: KWin.readConfig("focus", true),
            floatClasses: KWin.readConfig("floatClasses", Focus.DEFAULT_FLOAT_CLASSES.join(", ")),
        });
    }

    Component.onCompleted: {
        controller = new Origami.Controller({
            workspace: Workspace,
            maximizeArea: KWin.MaximizeArea,
            log: (...args) => console.log("origami:", ...args),
            config: readConfig(),
            defer: f => Qt.callLater(f),
        });
        controller.start();
    }
    Component.onDestruction: controller.stop()

    Connections {
        target: Options
        function onConfigChanged() {
            root.controller.setConfig(root.readConfig());
        }
    }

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
