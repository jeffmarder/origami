# Origami

A KWin script for KDE Plasma 6 on Wayland. It is an experiment in window management
built on one idea: the user says which windows belong together, and the window manager
works out the geometry.

It is not a tiling window manager. Nothing is arranged unless you ask for it.

Status: early. It has automated tests against a real KWin, and has not yet been used
day to day.

## What it does

**Focus.** An ordinary application window opens maximized. Applications on a float list
(file manager, calculator and similar) open as normal floating windows. Dialogs and
fixed-size windows are left alone, and so is any window that was already open when the
script started.

**Pair.** Two windows can be paired side by side with a shortcut. A pair then behaves as
one thing:

- Activating one member brings the other up with it.
- Dragging the edge between them resizes both.
- Maximizing a member sets the pair aside; restoring it brings the pair back.
- Opening another window over a pair does not change the pair.
- Closing a member, or dragging it away, maximizes the one left behind. Un-maximizing
  that window returns it to where it was before the pair.
- Sending a member to another virtual desktop or screen takes the other along.
- When a panel appears or goes, or a screen is switched off, the pair is laid out again
  in the space that is left.
- Tiling a member with KWin's own quick tiling releases the pair.

Separating a pair puts both windows back where they were. The script never closes a
window.

## Requirements

- KDE Plasma 6 on Wayland. Developed and tested on KWin 6.7.6 only.
- To run the tests: Node.js with the built-in test runner, `qml6`, `qdbus6`,
  `kscreen-doctor`, and for the pointer tests Python 3 with PySide6 and `libei`.

## Install

```sh
kpackagetool6 --type=KWin/Script -i package
kwriteconfig6 --file kwinrc --group Plugins --key origamiEnabled true
qdbus6 org.kde.KWin /KWin reconfigure
```

KWin keeps a list of installed scripts for a short while. In testing, a package
installed while KWin was running was found between 10 and 20 seconds later, so if the
script has not started, run the last command again after that.

## Turn it off

There are three levels, from mild to complete.

Separate every pair, keeping the script running: press the *Dissolve All Arrangements*
shortcut (Meta+Alt+Backspace by default).

Stop the script:

```sh
kwriteconfig6 --file kwinrc --group Plugins --key origamiEnabled false
qdbus6 org.kde.KWin /KWin reconfigure
```

Windows stay where they are and go back to plain KWin behaviour.

Remove it:

```sh
kpackagetool6 --type=KWin/Script -r origami
```

## Update

```sh
kpackagetool6 --type=KWin/Script -u package
```

then log out and back in. KWin keeps the script's code in memory: in testing, turning the
script off and on again after an update still ran the old code.

## Shortcuts

| Action | Default | Name in the shortcut settings |
|---|---|---|
| Pair the active window with the one that was active before it | Meta+Alt+J | Origami: Pair Active Window with Previous Window |
| Separate the active window's pair | Meta+Alt+U | Origami: Separate Active Window's Pair |
| Separate every pair | Meta+Alt+Backspace | Origami: Dissolve All Arrangements |

When pairing, the window that is further left stays on the left. The split starts at half
and half, shifted if a window's minimum size needs more. If the two minimum sizes do not
fit side by side, nothing is paired.

The default keys are placeholders and may change.

## Settings

Settings are in `kwinrc`, group `[Script-origami]`. There is no settings page yet.

| Key | Default | Meaning |
|---|---|---|
| `focus` | `true` | Open ordinary application windows maximized |
| `floatClasses` | see below | Window classes that open floating, separated by commas or spaces |

Default float list: `dolphin, kcalc, systemsettings, spectacle, yakuake, krunner,
plasmashell, polkit-kde-authentication-agent-1, xwaylandvideobridge`.

An entry matches a window class equal to it, or ending in a dot followed by it, so
`dolphin` covers `org.kde.dolphin`. Matching ignores case.

```sh
kwriteconfig6 --file kwinrc --group Script-origami --key floatClasses "dolphin, kcalc, mpv"
qdbus6 org.kde.KWin /KWin reconfigure
```

A change applies to windows opened afterwards.

## Known gaps

- A window that was maximized before it was paired un-maximizes to its half of the pair,
  not to its earlier floating size, after its partner has gone.
- Only side-by-side pairs can be created; the code also handles one above the other, but
  nothing asks for it yet.
- A pair holds two windows. Stacks (several windows sharing one place) are planned and
  not built.
- Not tested: KDE Activities, XWayland applications, fractional scaling, the lock screen,
  applications that are slow to resize.
- Whether a new window shows at its floating size for a moment before Focus maximizes it
  has not been looked at.

## How it is built

`package/` is the KWin script: a QML entry point and plain JavaScript modules.

- `contents/code/model.mjs`: which windows are paired. No KWin, no pixels.
- `contents/code/layout.mjs`: two rectangles from an area, a ratio and minimum sizes.
- `contents/code/focus.mjs`: the float list.
- `contents/code/controller.mjs`: connects the above to KWin's scripting API.
- `contents/ui/main.qml`: shortcuts, settings, start and stop.

The modules are ES modules that both KWin's QML engine and Node can import, so there is
no build step. The QML engine does not accept every piece of syntax Node does (private
class members and object spread are two that failed), which is one reason the tests also
run in a real KWin.

Pairs are made by setting window geometry directly. KWin's own tiles were tried and set
aside: every pair on a desktop would share one split, and a tiled window that is
maximized does not return to its tile.

## Tests

```sh
npm test                    # unit tests, Node only
npm run test:integration    # the script in a real KWin
```

The integration tests start a throwaway `kwin_wayland` that renders to a virtual
framebuffer, with its own D-Bus session and its own configuration, data and runtime
directories. It does not touch the desktop session it is started from.

- `tools/sandbox -- command` runs a command against such a compositor. `--visible` shows
  it as a window, `--outputs N` gives it several screens.
- `tools/probe script.js` runs a KWin script in it and prints what the script printed.
- `tools/input` moves and clicks the pointer and presses keys in it, through KWin's emulated-input
  interface.
- `tools/testwindow.qml`, `tools/testdialog.qml` and `tools/testpanel.qml` are clients to
  test with: a plain window, a window with a modal dialog, and a stand-in for a panel.

`probes/` holds the small scripts that were used to find out how KWin's scripting API
behaves, kept as a record of what was checked.

## Licence

GPL-2.0-or-later. See `LICENSES/GPL-2.0-or-later.txt`.
