// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import QtQuick
import org.kde.kwin as KWin
import "../../../../scripts/chooserprobe/contents/code/shared.mjs" as Shared
KWin.SceneEffect {
    id: effect
    property var request: null
    property int current: 0
    delegate: Rectangle {
        color: "#cc202020"
        focus: true
        Keys.onPressed: event => {
            console.log("chooser probe effect: key", event.key);
            const n = effect.request.candidates.length;
            if (event.key === Qt.Key_Right) effect.current = (effect.current + 1) % n;
            if (event.key === Qt.Key_Escape) effect.visible = false;
            if (event.key === Qt.Key_Return) { effect.visible = false; effect.request.pick(effect.request.candidates[effect.current]); }
        }
        Row { anchors.centerIn: parent; spacing: 30
            Repeater { model: effect.request ? effect.request.candidates : []
                Rectangle { width: 320; height: 220; color: index === effect.current ? "#3daee9" : "transparent"
                    KWin.WindowThumbnail { anchors.fill: parent; anchors.margins: 10; wId: modelData.internalId }
                    MouseArea { anchors.fill: parent; onClicked: console.log("chooser probe effect: clicked", modelData.caption) } } } }
        Component.onCompleted: console.log("chooser probe effect: delegate created")
    }
    Component.onCompleted: { Shared.registry.chooser = { show: r => { effect.request = r; effect.current = 0; effect.visible = true; } }; console.log("chooser probe effect: registered"); }
}
