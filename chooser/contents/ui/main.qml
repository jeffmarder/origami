// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// The chooser of the Origami script: a full-screen list of the windows the active window
// can be paired with. A KWin script's own windows are not given key presses, a scene
// effect is, so the chooser is an effect. It does nothing by itself: the script opens it
// through the record both import, and gets the picked window back the same way. KWin
// runs effects and scripts in one QML engine, so that record is one object, provided
// both packages are installed in the same data directory (kwin/scripts/origami and
// kwin/effects/origamichooser).
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.kwin as KWin
import org.kde.plasma.components as PlasmaComponents3
import "../../../../scripts/origami/contents/code/shared.mjs" as Shared

KWin.SceneEffect {
    id: effect

    // { active, candidates, verb, pick } from the script while the chooser is open.
    property var request: null
    property int current: 0
    readonly property var candidates: request ? request.candidates : []
    readonly property var api: ({ show: r => effect.show(r) })

    function show(r) {
        request = r;
        current = 0;
        visible = true;
    }

    function close() {
        visible = false;
        request = null;
    }

    function pick(index) {
        const r = request, chosen = candidates[index];
        close();
        if (r && chosen) {
            r.pick(chosen);
        }
    }

    function step(by) {
        const n = candidates.length;
        if (n) {
            current = (current + by + n) % n;
        }
    }

    Component.onCompleted: Shared.registry.chooser = api
    Component.onDestruction: {
        if (Shared.registry.chooser === api) {
            Shared.registry.chooser = null;
        }
    }

    // One per screen: the desktop as it was, dimmed. The list is on the screen of the
    // window being paired.
    delegate: Rectangle {
        id: view

        // Light text and a dark highlight, whatever the desktop's colour scheme: the
        // list sits on a darkened picture.
        Kirigami.Theme.colorSet: Kirigami.Theme.Complementary
        Kirigami.Theme.inherit: false

        readonly property var screen: KWin.SceneView.screen
        readonly property bool main: effect.request !== null && screen === effect.request.active.output
        readonly property int columns: Math.max(1, Math.min(effect.candidates.length,
            Math.floor((width * 0.9) / grid.cellWidth)))

        color: "black"
        focus: true

        // A scene effect replaces the picture of the screen, so the desktop is drawn
        // again here: every window of this screen and virtual desktop, the wallpaper and
        // panels among them, where it is and in stacking order.
        Repeater {
            model: KWin.WindowFilterModel {
                activity: KWin.Workspace.currentActivity
                desktop: KWin.Workspace.currentDesktop
                screenName: view.screen.name
                windowModel: KWin.WindowModel {}
            }
            KWin.WindowThumbnail {
                wId: model.window.internalId
                x: model.window.x - view.screen.geometry.x
                y: model.window.y - view.screen.geometry.y
                width: model.window.width
                height: model.window.height
                z: model.window.stackingOrder
                visible: !model.window.minimized
            }
        }
        Rectangle {
            anchors.fill: parent
            z: 100000
            color: "black"
            opacity: 0.7
        }

        Keys.onPressed: event => {
            switch (event.key) {
            case Qt.Key_Escape:
                effect.close();
                break;
            case Qt.Key_Return:
            case Qt.Key_Enter:
            case Qt.Key_Space:
                effect.pick(effect.current);
                break;
            case Qt.Key_Right:
            case Qt.Key_Tab:
                effect.step(1);
                break;
            case Qt.Key_Left:
            case Qt.Key_Backtab:
                effect.step(-1);
                break;
            case Qt.Key_Down:
                effect.step(view.columns);
                break;
            case Qt.Key_Up:
                effect.step(-view.columns);
                break;
            default:
                return;
            }
            event.accepted = true;
        }

        // A click beside the list cancels.
        MouseArea {
            anchors.fill: parent
            z: 100001
            onClicked: effect.close()
        }

        ColumnLayout {
            visible: view.main
            z: 100002
            anchors.centerIn: parent
            spacing: Kirigami.Units.gridUnit

            Kirigami.Heading {
                Layout.alignment: Qt.AlignHCenter
                Layout.maximumWidth: view.width * 0.9
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: effect.request ? (effect.request.verb || "Pair") + " “" + effect.request.active.caption + "” with" : ""
            }

            GridView {
                id: grid

                readonly property int thumbnailWidth: Kirigami.Units.gridUnit * 16
                readonly property int thumbnailHeight: Math.round(thumbnailWidth * view.height / view.width)
                readonly property int padding: Kirigami.Units.largeSpacing

                Layout.alignment: Qt.AlignHCenter
                Layout.preferredWidth: cellWidth * view.columns
                Layout.preferredHeight: Math.min(cellHeight * Math.ceil(effect.candidates.length / view.columns), view.height * 0.75)
                cellWidth: thumbnailWidth + 2 * padding
                cellHeight: thumbnailHeight + Kirigami.Units.gridUnit * 2 + 2 * padding
                clip: true
                interactive: contentHeight > height
                model: effect.candidates
                currentIndex: effect.current
                highlightMoveDuration: 0
                highlight: Rectangle {
                    color: Kirigami.Theme.highlightColor
                    opacity: 0.35
                    radius: Kirigami.Units.cornerRadius
                    border.color: Kirigami.Theme.highlightColor
                }

                delegate: MouseArea {
                    id: entry

                    required property var modelData
                    required property int index

                    width: grid.cellWidth
                    height: grid.cellHeight
                    hoverEnabled: true
                    Accessible.name: modelData.caption
                    Accessible.role: Accessible.ListItem
                    onPositionChanged: effect.current = index
                    onClicked: effect.pick(index)

                    ColumnLayout {
                        anchors.fill: parent
                        anchors.margins: grid.padding
                        spacing: 0

                        Item {
                            Layout.fillWidth: true
                            Layout.fillHeight: true

                            KWin.WindowThumbnail {
                                anchors.fill: parent
                                wId: entry.modelData.internalId
                            }
                            Kirigami.Icon {
                                anchors.horizontalCenter: parent.horizontalCenter
                                anchors.verticalCenter: parent.bottom
                                anchors.verticalCenterOffset: Math.round(-Kirigami.Units.iconSizes.huge / 4)
                                width: Kirigami.Units.iconSizes.huge
                                height: Kirigami.Units.iconSizes.huge
                                source: entry.modelData.icon
                            }
                        }
                        PlasmaComponents3.Label {
                            Layout.fillWidth: true
                            Layout.preferredHeight: Kirigami.Units.gridUnit * 2
                            text: entry.modelData.caption
                            horizontalAlignment: Text.AlignHCenter
                            verticalAlignment: Text.AlignVCenter
                            textFormat: Text.PlainText
                            elide: Text.ElideRight
                        }
                    }
                }
            }

            PlasmaComponents3.Label {
                Layout.alignment: Qt.AlignHCenter
                opacity: 0.7
                text: "Arrow keys to move, Enter to choose, Escape to cancel"
            }
        }
    }
}
