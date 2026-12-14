/*
 Window switcher layout for Origami: KWin's Thumbnail Grid layout, changed so that a
 pair of windows is drawn as one entry with both windows and both icons.

 Based on the Thumbnail Grid switcher of KWin, the KDE window manager:
 SPDX-FileCopyrightText: 2020 Chris Holland <zrenfire@gmail.com>
 SPDX-FileCopyrightText: 2023 Nate Graham <nate@kde.org>

 SPDX-FileCopyrightText: 2026 Jeff Marder
 SPDX-License-Identifier: GPL-2.0-or-later
 */

import QtQuick
import QtQuick.Layouts
import org.kde.plasma.core as PlasmaCore
import org.kde.ksvg as KSvg
import org.kde.plasma.components as PlasmaComponents3
import org.kde.kwin as KWin
import org.kde.kirigami as Kirigami
// The Origami script's record of pairs. KWin runs the switcher and the script in one QML
// engine, so this is the same object the script writes to, provided both packages are
// installed in the same data directory (kwin/scripts/origami and kwin/tabbox/origami).
import "../../../../scripts/origami/contents/code/shared.mjs" as Shared

KWin.TabBoxSwitcher {
    id: tabBox

    // KWin's "show selected window" highlight is given the one window an entry stands
    // for. For a pair the highlight is asked again, for both members, shortly after
    // KWin has asked for the one. KWin ends the highlight itself when the switcher goes.
    // A list<string> so that it goes over D-Bus as a list of strings; a plain
    // JavaScript array goes as a list of variants, which the effect does not accept.
    property list<string> pairToHighlight: []
    function highlightPair(windows) {
        if (!Shared.registry.highlight) {
            return;
        }
        pairToHighlight = windows.map(w => String(w.internalId));
        pairHighlightTimer.restart();
    }
    Timer {
        id: pairHighlightTimer
        interval: 30
        onTriggered: {
            if (tabBox.visible) {
                // The effect raises the windows on its list above the rest, so the
                // switcher's own window has to be on it. KWin's own windows have no
                // process id; the switcher's is among them once it is on screen.
                for (const w of KWin.Workspace.windows) {
                    if (w.pid === -1) {
                        tabBox.pairToHighlight.push(String(w.internalId));
                    }
                }
                highlightCall.arguments = [tabBox.pairToHighlight];
                highlightCall.call();
            }
        }
    }
    KWin.DBusCall {
        id: highlightCall
        service: "org.kde.KWin.HighlightWindow"
        path: "/org/kde/KWin/HighlightWindow"
        dbusInterface: "org.kde.KWin.HighlightWindow"
        method: "highlightWindows"
    }

    Instantiator {
        active: tabBox.visible
        delegate: PlasmaCore.Dialog {
            location: PlasmaCore.Types.Floating
            visible: true
            flags: Qt.Popup | Qt.X11BypassWindowManagerHint
            x: tabBox.screenGeometry.x + tabBox.screenGeometry.width * 0.5 - dialogMainItem.width * 0.5
            y: tabBox.screenGeometry.y + tabBox.screenGeometry.height * 0.5 - dialogMainItem.height * 0.5

            mainItem: FocusScope {
                id: dialogMainItem

                focus: true

                property int maxWidth: tabBox.screenGeometry.width * 0.9
                property int maxHeight: tabBox.screenGeometry.height * 0.7
                property real screenFactor: tabBox.screenGeometry.width / tabBox.screenGeometry.height
                property int maxGridColumnsByWidth: Math.floor(maxWidth / thumbnailGridView.cellWidth)

                property int gridColumns: {         // Simple greedy algorithm
                    // respect screenGeometry
                    const c = Math.min(thumbnailGridView.count, maxGridColumnsByWidth);
                    const residue = thumbnailGridView.count % c;
                    if (residue == 0) {
                        return c;
                    }
                    // start greedy recursion
                    return columnCountRecursion(c, c, c - residue);
                }

                property int gridRows: Math.ceil(thumbnailGridView.count / gridColumns)
                property int optimalWidth: thumbnailGridView.cellWidth * gridColumns
                property int optimalHeight: thumbnailGridView.cellHeight * gridRows
                width: Math.min(Math.max(thumbnailGridView.cellWidth, optimalWidth), maxWidth)
                height: Math.min(Math.max(thumbnailGridView.cellHeight, optimalHeight), maxHeight)

                clip: true

                // Step for greedy algorithm
                function columnCountRecursion(prevC, prevBestC, prevDiff) {
                    const c = prevC - 1;

                    // don't increase vertical extent more than horizontal
                    // and don't exceed maxHeight
                    if (prevC * prevC <= thumbnailGridView.count + prevDiff ||
                            maxHeight < Math.ceil(thumbnailGridView.count / c) * thumbnailGridView.cellHeight) {
                        return prevBestC;
                    }
                    const residue = thumbnailGridView.count % c;
                    // halts algorithm at some point
                    if (residue == 0) {
                        return c;
                    }
                    // empty slots
                    const diff = c - residue;

                    // compare it to previous count of empty slots
                    if (diff < prevDiff) {
                        return columnCountRecursion(c, c, diff);
                    } else if (diff == prevDiff) {
                        // when it's the same try again, we'll stop early enough thanks to the landscape mode condition
                        return columnCountRecursion(c, prevBestC, diff);
                    }
                    // when we've found a local minimum choose this one (greedy)
                    return columnCountRecursion(c, prevBestC, diff);
                }

                // Just to get the margin sizes
                KSvg.FrameSvgItem {
                    id: hoverItem
                    imagePath: "widgets/viewitem"
                    prefix: "hover"
                    visible: false
                }

                GridView {
                    id: thumbnailGridView
                    anchors.fill: parent
                    focus: true
                    model: tabBox.model
                    currentIndex: tabBox.currentIndex

                    readonly property int iconSize: Kirigami.Units.iconSizes.huge
                    readonly property int captionRowHeight: Kirigami.Units.gridUnit * 2
                    readonly property int columnSpacing: Kirigami.Units.gridUnit
                    readonly property int thumbnailWidth: Kirigami.Units.gridUnit * 16
                    readonly property int thumbnailHeight: thumbnailWidth * (1.0/dialogMainItem.screenFactor)
                    cellWidth: hoverItem.margins.left + thumbnailWidth + hoverItem.margins.right
                    cellHeight: hoverItem.margins.top + captionRowHeight + thumbnailHeight + hoverItem.margins.bottom

                    keyNavigationWraps: true
                    highlightMoveDuration: 0

                    delegate: MouseArea {
                        id: thumbnailGridItem
                        width: thumbnailGridView.cellWidth
                        height: thumbnailGridView.cellHeight
                        focus: GridView.isCurrentItem
                        hoverEnabled: true

                        // The other member, if this entry stands for a pair. Entries are
                        // made anew each time the switcher opens, so this is read once.
                        readonly property var pairing: Shared.registry.entries[String(windowId)] || null
                        readonly property var partner: pairing ? pairing.partner : null
                        readonly property string pairCaption: !partner ? model.caption
                            : pairing.first ? model.caption + "  +  " + partner.caption
                            : partner.caption + "  +  " + model.caption

                        // The windows stacked under this entry's window, and under its
                        // partner: they have no entries of their own.
                        readonly property var stackedUnder: {
                            const all = Shared.registry.stacks || {};
                            const own = all[String(windowId)] || [];
                            const others = partner ? all[String(partner.internalId)] || [] : [];
                            const shown = pairing ? [pairing.window, partner] : [];
                            return own.concat(others).filter(w => String(w.internalId) !== String(windowId) && shown.indexOf(w) < 0);
                        }

                        Accessible.name: stackedUnder.length ? pairCaption + ", and " + stackedUnder.length + " more in tabs" : pairCaption

                        readonly property bool current: GridView.isCurrentItem
                        function highlightIfPair() {
                            if (current && pairing) {
                                tabBox.highlightPair([pairing.window, partner]);
                            } else if (current) {
                                pairHighlightTimer.stop();
                            }
                        }
                        onCurrentChanged: highlightIfPair()
                        Component.onCompleted: highlightIfPair()
                        Accessible.role: Accessible.ListItem

                        onClicked: {
                            tabBox.model.activate(index);
                        }

                        ColumnLayout {
                            id: columnLayout
                            z: 0
                            spacing: thumbnailGridView.columnSpacing
                            anchors.fill: parent
                            anchors.leftMargin: hoverItem.margins.left * 2
                            anchors.topMargin: hoverItem.margins.top * 2
                            anchors.rightMargin: hoverItem.margins.right * 2
                            anchors.bottomMargin: hoverItem.margins.bottom * 2


                            // KWin.WindowThumbnail needs a container
                            // otherwise it will be drawn the same size as the parent ColumnLayout
                            Item {
                                Layout.fillWidth: true
                                Layout.fillHeight: true

                                id: preview

                                KWin.WindowThumbnail {
                                    anchors.fill: parent
                                    visible: !thumbnailGridItem.partner
                                    wId: windowId
                                }

                                // A pair: both members, placed as they are on the screen.
                                Item {
                                    id: pairPreview
                                    anchors.fill: parent
                                    visible: thumbnailGridItem.partner !== null

                                    readonly property var members: thumbnailGridItem.pairing
                                        ? [thumbnailGridItem.pairing.window, thumbnailGridItem.partner] : []
                                    readonly property rect bounds: {
                                        if (members.length !== 2) {
                                            return Qt.rect(0, 0, 1, 1);
                                        }
                                        const a = members[0].frameGeometry, b = members[1].frameGeometry;
                                        const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
                                        return Qt.rect(x, y, Math.max(a.x + a.width, b.x + b.width) - x,
                                                       Math.max(a.y + a.height, b.y + b.height) - y);
                                    }
                                    readonly property real factor: Math.min(width / bounds.width, height / bounds.height)

                                    Repeater {
                                        model: pairPreview.members
                                        KWin.WindowThumbnail {
                                            required property var modelData
                                            wId: modelData.internalId
                                            x: Math.round((pairPreview.width - pairPreview.bounds.width * pairPreview.factor) / 2
                                                + (modelData.frameGeometry.x - pairPreview.bounds.x) * pairPreview.factor)
                                            y: Math.round((pairPreview.height - pairPreview.bounds.height * pairPreview.factor) / 2
                                                + (modelData.frameGeometry.y - pairPreview.bounds.y) * pairPreview.factor)
                                            width: Math.round(modelData.frameGeometry.width * pairPreview.factor)
                                            height: Math.round(modelData.frameGeometry.height * pairPreview.factor)
                                        }
                                    }
                                }

                                // One icon, or for a pair both: the left or top member's
                                // first, the two overlapping.
                                Row {
                                    anchors.horizontalCenter: parent.horizontalCenter
                                    anchors.verticalCenter: parent.bottom
                                    anchors.verticalCenterOffset: Math.round(-thumbnailGridView.iconSize / 4)
                                    spacing: Math.round(-thumbnailGridView.iconSize / 4)
                                    layoutDirection: thumbnailGridItem.pairing && !thumbnailGridItem.pairing.first ? Qt.RightToLeft : Qt.LeftToRight

                                    Kirigami.Icon {
                                        width: thumbnailGridView.iconSize
                                        height: thumbnailGridView.iconSize
                                        source: model.icon
                                    }
                                    Kirigami.Icon {
                                        visible: thumbnailGridItem.partner !== null
                                        width: thumbnailGridView.iconSize
                                        height: thumbnailGridView.iconSize
                                        source: thumbnailGridItem.partner ? thumbnailGridItem.partner.icon : ""
                                    }
                                }

                                // A stack: the windows under the one that shows, as a
                                // row of small icons along the top, like tabs.
                                Rectangle {
                                    visible: thumbnailGridItem.stackedUnder.length > 0
                                    anchors.top: parent.top
                                    anchors.horizontalCenter: parent.horizontalCenter
                                    width: tabIcons.width + Kirigami.Units.smallSpacing * 4
                                    height: tabIcons.height + Kirigami.Units.smallSpacing * 2
                                    radius: Kirigami.Units.smallSpacing
                                    color: Kirigami.Theme.backgroundColor
                                    opacity: 0.9

                                    Row {
                                        id: tabIcons
                                        anchors.centerIn: parent
                                        spacing: Kirigami.Units.smallSpacing
                                        PlasmaComponents3.Label {
                                            anchors.verticalCenter: parent.verticalCenter
                                            textFormat: Text.PlainText
                                            text: "+"
                                        }
                                        Repeater {
                                            model: thumbnailGridItem.stackedUnder
                                            Kirigami.Icon {
                                                required property var modelData
                                                width: Kirigami.Units.iconSizes.smallMedium
                                                height: width
                                                source: modelData.icon
                                            }
                                        }
                                    }
                                }

                                PlasmaComponents3.Button {
                                    id: closeButton
                                    anchors {
                                        right: parent.right
                                        top: parent.top
                                        // Deliberately touch the inner edges of the frame
                                        rightMargin: -columnLayout.anchors.rightMargin
                                        topMargin: -columnLayout.anchors.topMargin
                                    }
                                    // Not on a pair or a stack: it would close one of several.
                                    visible: !thumbnailGridItem.partner && thumbnailGridItem.stackedUnder.length === 0 && model.closeable && typeof tabBox.model.close !== 'undefined' &&
                                            (thumbnailGridItem.containsMouse
                                            || closeButton.hovered
                                            || thumbnailGridItem.focus
                                            || Kirigami.Settings.tabletMode
                                            || Kirigami.Settings.hasTransientTouchInput
                                            )
                                    icon.name: 'window-close-symbolic'
                                    onClicked: {
                                        tabBox.model.close(index);
                                    }
                                }
                            }

                            PlasmaComponents3.Label {
                                Layout.fillWidth: true
                                text: thumbnailGridItem.pairCaption
                                horizontalAlignment: Text.AlignHCenter
                                verticalAlignment: Text.AlignVCenter
                                textFormat: Text.PlainText
                                elide: Text.ElideRight
                            }
                        }
                    } // GridView.delegate

                    highlight: KSvg.FrameSvgItem {
                        imagePath: "widgets/viewitem"
                        prefix: "hover"
                    }

                    onCurrentIndexChanged: tabBox.currentIndex = thumbnailGridView.currentIndex;
                } // GridView

                Kirigami.PlaceholderMessage {
                    anchors.centerIn: parent
                    width: parent.width - Kirigami.Units.largeSpacing * 2
                    icon.source: "edit-none"
                    text: i18ndc("kwin", "@info:placeholder no entries in the task switcher", "No open windows")
                    visible: thumbnailGridView.count === 0
                }

                Keys.onPressed: {
                    if (event.key == Qt.Key_Left) {
                        thumbnailGridView.moveCurrentIndexLeft();
                    } else if (event.key == Qt.Key_Right) {
                        thumbnailGridView.moveCurrentIndexRight();
                    } else if (event.key == Qt.Key_Up) {
                        thumbnailGridView.moveCurrentIndexUp();
                    } else if (event.key == Qt.Key_Down) {
                        thumbnailGridView.moveCurrentIndexDown();
                    } else {
                        return;
                    }

                    thumbnailGridView.currentIndexChanged(thumbnailGridView.currentIndex);
                }
            } // Dialog.mainItem

            onSceneGraphError: () => {
                // This slot is intentionally left blank, otherwise QtQuick may post a qFatal() message on a graphics reset.
            }
        } // Dialog
    } // Instantiator
}
