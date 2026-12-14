// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
import QtQuick
import org.kde.kwin as KWin
import org.kde.kirigami as Kirigami
import "../../../../scripts/pairprobe/contents/code/shared.mjs" as Shared
KWin.TabBoxSwitcher {
    id: tabBox
    onVisibleChanged: console.log("probe switcher: visible", visible, "| shared note:", Shared.registry.note, "| entries", tabBox.model ? tabBox.model.rowCount() : -1)
    Window {
        visible: tabBox.visible
        flags: Qt.BypassWindowManagerHint | Qt.FramelessWindowHint
        x: 100; y: 100; width: 600; height: 120
        Row {
            Repeater {
                model: tabBox.model
                Row {
                    id: entry
                    required property var model
                    readonly property var partner: Shared.registry.partners[String(model.windowId)] || null
                    Kirigami.Icon { source: entry.model.icon; width: 48; height: 48 }
                    Kirigami.Icon { visible: entry.partner !== null; source: entry.partner ? entry.partner.icon : ""; width: 48; height: 48
                        onStatusChanged: console.log("probe switcher: partner icon status", status, "valid", valid) }
                    Component.onCompleted: console.log("probe switcher: entry", model.caption, "id", model.windowId, "partner", partner ? partner.caption : "none",
                        "partner icon type", partner ? typeof partner.icon + " " + partner.icon : "-")
                }
            }
        }
    }
}
