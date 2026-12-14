// SPDX-License-Identifier: GPL-2.0-or-later
import QtQuick
import org.kde.kwin
import "../code/controller.mjs" as Origami
import "../code/focus.mjs" as Focus
import "../code/shared.mjs" as Shared

Item {
    id: root

    property var controller: null

    // Settings live in kwinrc, group [Script-origami]:
    //   focus         true or false: open ordinary application windows maximized
    //   floatClasses  window classes to leave floating, separated by commas or spaces
    //   pairSwitcher  true or false: a pair takes one entry in the window switcher; meant
    //                 for the "Origami" switcher layout, which draws both members
    //   pairHighlight true or false: that layout highlights both members of a selected pair
    //   pairChooser   true or false: the pair shortcut opens the chooser, if its effect runs
    function readConfig() {
        return Focus.makeConfig({
            focus: KWin.readConfig("focus", true),
            floatClasses: KWin.readConfig("floatClasses", Focus.DEFAULT_FLOAT_CLASSES.join(", ")),
            pairSwitcher: KWin.readConfig("pairSwitcher", false),
            pairHighlight: KWin.readConfig("pairHighlight", true),
            pairChooser: KWin.readConfig("pairChooser", true),
        });
    }

    Component.onCompleted: {
        controller = new Origami.Controller({
            workspace: Workspace,
            maximizeArea: KWin.MaximizeArea,
            log: (...args) => console.log("origami:", ...args),
            config: readConfig(),
            defer: f => Qt.callLater(f),
            registry: Shared.registry,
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
        text: "Origami: Pair Active Window with Another"
        sequence: "Meta+Alt+J"
        onActivated: root.controller.pairActive()
    }
    ShortcutHandler {
        name: "OrigamiUnpair"
        text: "Origami: Separate Active Window's Pair"
        sequence: "Meta+Alt+U"
        onActivated: root.controller.unpairActive()
    }
    ShortcutHandler {
        name: "OrigamiSwitchInPair"
        text: "Origami: Switch to the Other Window of the Pair"
        sequence: "Meta+Alt+O"
        onActivated: root.controller.switchInPair()
    }
    ShortcutHandler {
        name: "OrigamiDissolveAll"
        text: "Origami: Dissolve All Arrangements"
        sequence: "Meta+Alt+Backspace"
        onActivated: root.controller.dissolveAll()
    }
}
