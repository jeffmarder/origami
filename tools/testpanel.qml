// SPDX-FileCopyrightText: 2026 Jeff Marder
// SPDX-License-Identifier: GPL-2.0-or-later
// A stand-in for a desktop panel: a layer-shell surface that reserves screen space.
//   qml6 tools/testpanel.qml -- EDGE SIZE        EDGE is top, bottom, left or right
import QtQuick
import QtQuick.Window
import org.kde.layershell as LayerShell

Window {
    readonly property var args: {
        const a = Qt.application.arguments;
        return a.slice(a.indexOf("--") + 1);
    }
    readonly property string edge: args[0] || "bottom"
    readonly property int size: Number(args[1] || 44)
    readonly property bool horizontal: edge === "top" || edge === "bottom"
    title: "Panel"
    width: horizontal ? 100 : size
    height: horizontal ? size : 100
    color: "#446"
    visible: true
    LayerShell.Window.scope: "dock"
    LayerShell.Window.layer: LayerShell.Window.LayerTop
    LayerShell.Window.exclusionZone: size
    LayerShell.Window.anchors: horizontal
        ? (edge === "top" ? LayerShell.Window.AnchorTop : LayerShell.Window.AnchorBottom) | LayerShell.Window.AnchorLeft | LayerShell.Window.AnchorRight
        : (edge === "left" ? LayerShell.Window.AnchorLeft : LayerShell.Window.AnchorRight) | LayerShell.Window.AnchorTop | LayerShell.Window.AnchorBottom
}
