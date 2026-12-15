// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import QtQuick
import QtQuick.Window
import org.kde.kirigami as Kirigami
import org.kde.kwin
import "../code/controller.mjs" as Origami
import "../code/focus.mjs" as Focus
import "../code/shared.mjs" as Shared

Item {
    id: root

    property var controller: null

    // Where the controller wants strips of tabs, one per stack that shows.
    property var strips: []

    // Where a window being dragged would land if it were dropped now, or null.
    property var drop: null

    Timer {
        id: hover
        property var then: null
        onTriggered: {
            const f = then;
            then = null;
            if (f) {
                f();
            }
        }
    }

    // Settings live in kwinrc, group [Script-origami]:
    //   focus         true or false: open ordinary application windows maximized
    //   floatClasses  window classes to leave floating, separated by commas or spaces
    //   pairSwitcher  true or false: a pair takes one entry in the window switcher; meant
    //                 for the "Origami" switcher layout, which draws both members
    //   pairHighlight true or false: that layout highlights both members of a selected pair
    //   pairChooser   true or false: the pair shortcut opens the chooser, if its effect runs
    //   dragDrop      true or false: a window dragged onto another and held there can be
    //                 dropped to pair or stack the two
    function readConfig() {
        return Focus.makeConfig({
            focus: KWin.readConfig("focus", true),
            floatClasses: KWin.readConfig("floatClasses", Focus.DEFAULT_FLOAT_CLASSES.join(", ")),
            pairSwitcher: KWin.readConfig("pairSwitcher", true),
            pairHighlight: KWin.readConfig("pairHighlight", true),
            pairChooser: KWin.readConfig("pairChooser", true),
            dragDrop: KWin.readConfig("dragDrop", true),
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
            after: (ms, f) => {
                hover.interval = ms;
                hover.then = f;
                hover.restart();
                return () => {
                    if (hover.then === f) {
                        hover.stop();
                        hover.then = null;
                    }
                };
            },
        });
        Shared.registry.onDrop = () => { root.drop = Shared.registry.drop; };
        Shared.registry.onStrips = () => { root.strips = Shared.registry.strips; };
        controller.start();
    }
    Component.onDestruction: {
        controller.stop();
        Shared.registry.onStrips = null;
        Shared.registry.onDrop = null;
    }

    // The place a dragged window would take, shown while the pointer rests on another
    // window. Like the strips it is a window of the script's own, above everything.
    Window {
        id: dropTarget

        property var handle: null
        readonly property var spec: root.drop

        title: "origami-drop"
        flags: Qt.FramelessWindowHint | Qt.WindowDoesNotAcceptFocus | Qt.WindowTransparentForInput
        color: "transparent"
        // Shown and hidden by hand: a binding on `visible` did nothing here. Qt holds
        // back a window declared inside an Item that is itself in no window, and the
        // root of a KWin script is such an Item (seen in the sandbox, Qt 6.11).
        visible: false
        x: spec ? spec.x : 0
        y: spec ? spec.y : 0
        width: spec ? spec.width : 1
        height: spec ? spec.height : 1

        function place() {
            if (handle && spec) {
                handle.frameGeometry = Qt.rect(spec.x, spec.y, spec.width, spec.height);
            }
        }
        onSpecChanged: {
            if (spec) {
                show();
                place();
            } else {
                hide();
            }
        }

        Connections {
            target: Workspace
            function onWindowAdded(w) {
                if (w.pid === -1 && w.caption === dropTarget.title) {
                    w.skipTaskbar = true;
                    w.skipSwitcher = true;
                    w.skipPager = true;
                    dropTarget.handle = w;
                    dropTarget.place();
                }
            }
            function onWindowRemoved(w) {
                if (w === dropTarget.handle) {
                    dropTarget.handle = null;
                }
            }
        }

        Rectangle {
            anchors.fill: parent
            anchors.margins: Kirigami.Units.smallSpacing * 2
            radius: Kirigami.Units.smallSpacing * 2
            color: Qt.alpha(Kirigami.Theme.highlightColor, 0.3)
            border.width: 2
            border.color: Kirigami.Theme.highlightColor

            Rectangle {
                anchors.centerIn: parent
                width: label.implicitWidth + Kirigami.Units.gridUnit * 2
                height: label.implicitHeight + Kirigami.Units.gridUnit
                radius: height / 2
                color: Kirigami.Theme.backgroundColor
                Text {
                    id: label
                    anchors.centerIn: parent
                    color: Kirigami.Theme.textColor
                    font.pointSize: Kirigami.Theme.defaultFont.pointSize * 1.3
                    textFormat: Text.PlainText
                    text: !dropTarget.spec ? "" : dropTarget.spec.kind === "stack" ? "Stack here, in tabs" : "Pair side by side"
                }
            }
        }
    }

    // A strip of tabs is a window of the script's own. KWin shows such windows above
    // all application windows and never gives them the keyboard focus; the controller
    // lists a strip only while nothing covers its place.
    Instantiator {
        model: root.strips.length
        delegate: Window {
            id: strip

            required property int index
            readonly property var spec: root.strips[index] || null
            // KWin's object for this window, once it is shown.
            property var handle: null

            title: "origami-tabs-" + index
            flags: Qt.FramelessWindowHint | Qt.WindowDoesNotAcceptFocus
            color: Kirigami.Theme.backgroundColor
            visible: spec !== null
            x: spec ? spec.x : 0
            y: spec ? spec.y : 0
            width: spec ? spec.width : 1
            height: spec ? spec.height : 1

            Kirigami.Theme.colorSet: Kirigami.Theme.Header
            Kirigami.Theme.inherit: false

            function place() {
                if (!handle || !spec) {
                    return;
                }
                const g = handle.frameGeometry;
                if (g.x !== spec.x || g.y !== spec.y || g.width !== spec.width || g.height !== spec.height) {
                    handle.frameGeometry = Qt.rect(spec.x, spec.y, spec.width, spec.height);
                }
            }
            onSpecChanged: place()

            Connections {
                target: Workspace
                function onWindowAdded(w) {
                    if (w.pid === -1 && w.caption === strip.title) {
                        w.skipTaskbar = true;
                        w.skipSwitcher = true;
                        w.skipPager = true;
                        strip.handle = w;
                        strip.place();
                    }
                }
                function onWindowRemoved(w) {
                    if (w === strip.handle) {
                        strip.handle = null;
                    }
                }
            }

            Row {
                anchors.fill: parent
                Repeater {
                    model: strip.spec ? strip.spec.tabs : []
                    delegate: Rectangle {
                        id: tab

                        required property var modelData
                        readonly property bool hovered: area.containsMouse || closeArea.containsMouse

                        width: Math.min(Kirigami.Units.gridUnit * 14, Math.floor(strip.width / Math.max(1, strip.spec ? strip.spec.tabs.length : 1)))
                        height: strip.height
                        color: modelData.top ? Kirigami.Theme.alternateBackgroundColor
                            : hovered ? Qt.alpha(Kirigami.Theme.hoverColor, 0.25) : "transparent"
                        opacity: modelData.top || hovered ? 1 : 0.75

                        MouseArea {
                            id: area
                            anchors.fill: parent
                            hoverEnabled: true
                            acceptedButtons: Qt.LeftButton | Qt.MiddleButton
                            onClicked: mouse => {
                                if (mouse.button === Qt.MiddleButton) {
                                    root.controller.closeMember(tab.modelData.id);
                                } else {
                                    root.controller.activateMember(tab.modelData.id);
                                }
                            }
                        }
                        Kirigami.Icon {
                            id: icon
                            anchors.left: parent.left
                            anchors.leftMargin: Kirigami.Units.smallSpacing * 2
                            anchors.verticalCenter: parent.verticalCenter
                            width: Kirigami.Units.iconSizes.small
                            height: width
                            source: tab.modelData.window.icon
                        }
                        Text {
                            anchors.left: icon.right
                            anchors.leftMargin: Kirigami.Units.smallSpacing * 2
                            anchors.right: close.left
                            anchors.rightMargin: Kirigami.Units.smallSpacing
                            anchors.verticalCenter: parent.verticalCenter
                            elide: Text.ElideRight
                            textFormat: Text.PlainText
                            color: Kirigami.Theme.textColor
                            font.bold: tab.modelData.top
                            text: tab.modelData.window.caption
                        }
                        Kirigami.Icon {
                            id: close
                            anchors.right: parent.right
                            anchors.rightMargin: Kirigami.Units.smallSpacing * 2
                            anchors.verticalCenter: parent.verticalCenter
                            width: Kirigami.Units.iconSizes.small
                            height: width
                            source: "window-close-symbolic"
                            opacity: tab.hovered ? (closeArea.containsMouse ? 1 : 0.7) : 0
                            MouseArea {
                                id: closeArea
                                anchors.fill: parent
                                anchors.margins: -Kirigami.Units.smallSpacing
                                hoverEnabled: true
                                onClicked: root.controller.closeMember(tab.modelData.id)
                            }
                        }
                        // The line under the tab that shows.
                        Rectangle {
                            visible: tab.modelData.top
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.bottom: parent.bottom
                            height: 2
                            color: Kirigami.Theme.highlightColor
                        }
                    }
                }
            }
        }
    }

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
        text: "Origami: Take Active Window out of Its Stack, or Separate Its Pair"
        sequence: "Meta+Alt+U"
        onActivated: root.controller.unpairActive()
    }
    ShortcutHandler {
        name: "OrigamiSwapPair"
        text: "Origami: Swap the Sides of the Pair"
        sequence: "Meta+Alt+X"
        onActivated: root.controller.swapPair()
    }
    ShortcutHandler {
        name: "OrigamiSwitchInPair"
        text: "Origami: Switch to the Other Window of the Pair"
        sequence: "Meta+Alt+O"
        onActivated: root.controller.switchInPair()
    }
    ShortcutHandler {
        name: "OrigamiStack"
        text: "Origami: Stack Active Window with Another"
        sequence: "Meta+Alt+G"
        onActivated: root.controller.stackActive()
    }
    ShortcutHandler {
        name: "OrigamiStackNext"
        text: "Origami: Next Window of the Stack"
        sequence: "Meta+Alt+]"
        onActivated: root.controller.cycleStack(1)
    }
    ShortcutHandler {
        name: "OrigamiStackPrevious"
        text: "Origami: Previous Window of the Stack"
        sequence: "Meta+Alt+["
        onActivated: root.controller.cycleStack(-1)
    }
    ShortcutHandler {
        name: "OrigamiDissolveAll"
        text: "Origami: Dissolve All Arrangements"
        sequence: "Meta+Alt+Backspace"
        onActivated: root.controller.dissolveAll()
    }
}
