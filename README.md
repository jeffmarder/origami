<img src="assets/icon.svg" alt="" width="96" align="right">

# Origami

Window pairs and tabbed stacks for KDE Plasma 6 on Wayland, as a KWin script.

Origami keeps the desktop you already know and adds two things to it. The way of
working it is built for:

1. **One thing on screen at a time.** An application opens maximized. Most of the time
   that is all there is to it.
2. **Alt+Tab moves between things.** Usually a thing is one window, as it always was.
3. **Now and then, two windows belong together.** Dragging one onto the side of the
   other, or one shortcut, puts them side by side as a pair. From then on the pair is one thing: Alt+Tab shows it as one entry, going
   to one window brings up both, and dragging the edge between them resizes both.
4. **Or several windows share a place.** Dragging a window onto the middle of another,
   or another shortcut, stacks it onto the other,
   with a strip of tabs to move between them, the way tabs share a browser window. A
   stack can fill the screen or be one half of a pair.
5. **Everything else is as before.** Floating windows, dialogs, virtual desktops, the
   panel and the Overview are left alone. Take a pair or a stack apart and its windows
   go back to how they were.

It is not a tiling window manager. Nothing is arranged unless you ask for it, there are
no layouts to learn, and an arrangement never holds more than a pair of places.

Status: early. It has automated tests against a real KWin and is in daily use on one
machine.

![A 54-second demo: pairing two windows, resizing the pair, stacking a third window in tabs, Alt+Tab, taking a window out, a full-screen stack](assets/demo.gif)

## What it does

**Focus.** An ordinary application window opens maximized. Applications on a float list
(file manager, calculator and similar) open as normal floating windows. Dialogs and
fixed-size windows are left alone, and so is any window that was already open when the
script started.

**Pair.** Two windows can be paired side by side with a shortcut. With the chooser
installed the shortcut shows the windows the active one can be paired with and you pick
one; without it the partner is the window that was active before. A pair then behaves as
one thing:

- Activating one member brings the other up with it.
- Dragging the edge between them resizes both.
- Maximizing a member sets the pair aside; restoring it brings the pair back.
- Opening another window over a pair does not change the pair.
- Closing a member, or dragging it away, maximizes the one left behind. Un-maximizing
  that window returns it to where it was before the pair.
- A member dragged away by its title bar gets back the size it had before the pair.
- Sending a member to another virtual desktop or screen takes the other along.
- When a panel appears or goes, or a screen is switched off, the pair is laid out again
  in the space that is left.
- Tiling a member with KWin's own quick tiling releases the pair.
- A member whose application changes the window's size by itself is put back in its
  place. After three tries in a row it is left alone.

Separating a pair puts both windows back as they were: maximized if Focus applies to
them, at their earlier place otherwise. The script never closes a window.

**Stack.** Several windows can share one place, with one of them showing, the way tabs
share a browser window. A shortcut stacks the active window with another: it takes that
window's place and shows on top. The windows stay separate windows of their own
applications.

- A stack shows a strip of tabs above it, one tab per window. Click a tab to show that
  window; the cross on a tab, or a middle click, closes the window.
- Activating a window of a stack in any other way shows it too.
- One half of a pair can hold a stack: an editor on one side, and a browser, a terminal
  and the documentation sharing the other. Dragging the edge resizes every window of
  the stack.
- A stack on its own moves and resizes as one. It can be paired as a whole.
- Stacking onto a maximized window gives a stack that fills the screen: its windows
  take the working area under the strip of tabs. They are not maximized in KWin's
  sense, because a maximized window leaves no room for the strip. Maximizing the showing
  window by hand covers the strip until it is restored. Dragging a window out by its
  title bar takes it out of the stack.
- Closing the window that shows brings up the one used before it. A stack left with one
  window is an ordinary window again.
- Taking a window out of a stack, with the shortcut or by dragging it out of a pair,
  puts it back as it was. The rest of the stack stays.

The strip of tabs is a window of the script's own, and KWin shows such windows above
all application windows. So the strip is taken away while another window covers its
place, and while the edge of its pair is being dragged. In a pair the strip takes the
top 30 pixels of the stack's half, and for a stack that fills the screen the top 30
pixels of the working area. A stack that floats has the strip above it when there is
room there.

**With the mouse.** Drag a window by its title bar over another window and hold it
still for a moment. The place it would take is highlighted; let go to take it.

- Over the left or right third of the other window: the two are paired, with the dragged
  window on that side.
- Over the middle: the dragged window is stacked onto the other. Over a strip of tabs,
  or over a window that is in a pair already, it is always stacked.
- A member of a pair dragged onto the far side of its partner swaps the two; dragged
  onto the middle, the pair becomes a stack.
- A drag that does not rest, or a drop where nothing is highlighted, is an ordinary
  move. The wait is about a third of a second.

**Arrangements in Alt+Tab.** A pair takes one entry in the window switcher, drawn with
both windows and both application icons. A stack takes one entry too, with the icons of
the windows under the showing one along its top. See "Arrangements in the window
switcher" below.

## Requirements

- KDE Plasma 6 on Wayland. Developed and tested on KWin 6.7.6 only.
- To run the tests: Node.js with the built-in test runner, `qml6`, `qdbus6`,
  `kscreen-doctor`, and for the pointer and switcher tests Python 3 with PySide6 and
  `libei`. `tools/screenshot` also needs PyGObject.

## Install

```sh
./install.sh
```

This installs three packages for the current user and turns them on. Nothing needs
root.

- The script itself (`package/`).
- The chooser (`chooser/`), a KWin effect that lists the windows to pair or stack with.
- A window switcher layout (`switcher/`) that draws a pair or a stack as one entry. The
  script makes it the Alt+Tab layout and says which layout was set before.

KWin keeps a list of installed packages for a short while. In testing, a package
installed while KWin was running was found between 10 and 20 seconds later, so if the
script has not started, run `./install.sh` again after that.

`./install.sh --remove` turns everything off and removes it.

The parts can also be installed one at a time with `kpackagetool6`
(`--type=KWin/Script -i package`, `--type=KWin/Effect -i chooser`,
`--type=KWin/WindowSwitcher -i switcher`) and turned on in System Settings: the script
under Window Management, KWin Scripts; the chooser under Desktop Effects as "Origami
Chooser"; the layout under Task Switcher as "Origami". Without the chooser the
shortcuts use the window that was active before. Without the layout, set `pairSwitcher`
to `false`.

## Choosing the window to pair with

The chooser is a KWin effect, because KWin gives key presses to an effect and not to a
script's own windows. The pair shortcut opens a full-screen list of windows, the most
recently used first: arrow keys or Tab to move, Enter or a click to choose, Escape or a
click beside the list to cancel.

- Listed are ordinary windows on the same screen and virtual desktop as the active
  window that are not minimized and not in a pair already.
- If there is no such window the chooser does not open.
- The stack shortcut opens the same list. There a window that is in a pair is listed
  too: the active window joins its half.
- Set `pairChooser` to `false` to keep the effect installed and have the shortcuts use
  the previously active window again.
- Like the switcher layout, the chooser finds the script by a relative path, so both
  have to be installed in the same place.

## Arrangements in the window switcher

A pair, a stack, or a pair with a stack in it takes one entry in Alt+Tab. That needs the
Origami switcher layout, which `install.sh` selects, and the `pairSwitcher` setting,
which is on by default.

The layout can also be chosen in System Settings under Window Management, Task Switcher,
where it is listed as "Origami". It is KWin's Thumbnail Grid with two changes: an entry
that stands for a pair shows both windows as they are on the screen, both icons and both
titles; and an entry whose window has others stacked under it shows their icons in a
row along its top.

- The entry activates the member of the pair that was used last. The *Switch to the Other
  Window of the Pair* shortcut moves between the two.
- A pair that is set aside, because one member is maximized or full screen, is two
  entries again.
- With any other layout, a pair or a stack still takes one entry, drawn as the one
  window that was used last, with nothing to say the others are there. Set
  `pairSwitcher` to `false` to give every window its own entry again.
- The layout finds the script's record of pairs by a relative path, so both packages
  have to be installed in the same place, as the commands in this file do.
- While the pair's entry is selected, both members are shown by KWin's "show selected
  window" highlight. If you have turned that highlight off in the Task Switcher
  settings, set `pairHighlight` to `false` as well.
- The entry of a pair or a stack has no close button.
- Only windows on the current virtual desktop are listed if the Task Switcher is set
  that way; the layout does not change which windows KWin lists.

To go back: set `pairSwitcher` to `false`, and choose another layout (KWin's default is
`thumbnail_grid`).

## Turn it off

There are three levels, from mild to complete.

Separate every pair and stack, keeping the script running: press the *Dissolve All Arrangements*
shortcut (Meta+Alt+Backspace by default).

Stop the script:

```sh
kwriteconfig6 --file kwinrc --group Plugins --key origamiEnabled false
qdbus6 org.kde.KWin /KWin reconfigure
```

Windows stay where they are and go back to plain KWin behaviour.

Remove it:

```sh
./install.sh --remove
```

It turns the script and the chooser off, takes the Origami layout out of the Task
Switcher setting if it is still selected there (KWin then uses its default), and removes
the three packages. Shortcuts and settings stay in the configuration files.

Stopping the script puts every window back in the window switcher. With the script
stopped, the Origami layout is a plain thumbnail grid.

## Update

```sh
./install.sh
```

then log out and back in. KWin keeps the script's code in memory: in testing, turning the
script off and on again after an update still ran the old code.

When working on the script, `tools/dev-reload` runs the code of the checkout in the
running KWin without logging out, and `tools/dev-reload --stop` goes back to the
installed copy. KWin keeps loaded code by file path, so the tool loads each time through
a new symbolic link. Pairs are separated by a reload. The comment at the top of the tool
says what it changes.

## Shortcuts

| Action | Default | Name in the shortcut settings |
|---|---|---|
| Pair the active window with another | Meta+Alt+J | Origami: Pair Active Window with Another |
| Stack the active window with another | Meta+Alt+G | Origami: Stack Active Window with Another |
| Show the next window of the active window's stack | Meta+Alt+] | Origami: Next Window of the Stack |
| Show the previous window of the active window's stack | Meta+Alt+[ | Origami: Previous Window of the Stack |
| Take the active window out of its stack; if it is in none, separate its pair | Meta+Alt+U | Origami: Take Active Window out of Its Stack, or Separate Its Pair |
| Swap the sides of the active window's pair | Meta+Alt+X | Origami: Swap the Sides of the Pair |
| Go to the other window of the active window's pair | Meta+Alt+O | Origami: Switch to the Other Window of the Pair |
| Separate every pair and stack | Meta+Alt+Backspace | Origami: Dissolve All Arrangements |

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
| `pairSwitcher` | `true` | A pair or a stack takes one entry in the window switcher; meant for the Origami switcher layout |
| `pairHighlight` | `true` | The Origami switcher layout highlights both members of a selected pair |
| `pairChooser` | `true` | The pair shortcut opens the chooser, if the Origami Chooser effect is running |
| `dragDrop` | `true` | A window dragged onto another and held there can be dropped to pair or stack the two |

Default float list: `dolphin, kcalc, systemsettings, spectacle, yakuake, krunner,
plasmashell, polkit-kde-authentication-agent-1, xwaylandvideobridge,
org.freedesktop.impl.portal.desktop.kde` (the last is the file dialog Plasma shows for
other applications).

An entry matches a window class equal to it, or ending in a dot followed by it, so
`dolphin` covers `org.kde.dolphin`. Matching ignores case.

```sh
kwriteconfig6 --file kwinrc --group Script-origami --key floatClasses "dolphin, kcalc, mpv"
qdbus6 org.kde.KWin /KWin reconfigure
```

A change to `focus` or `floatClasses` applies to windows opened afterwards. A change to
`pairSwitcher` applies at once.

## Known gaps

- The script learns a window's floating size by seeing it being maximized. A window
  that was already maximized when the script started has no known floating size: after
  its partner has gone it un-maximizes to its half of the pair, and dragged out of a
  pair it keeps the half's shape.
- Only side-by-side pairs can be created; the code also handles one above the other, but
  nothing asks for it yet.
- A floating stack at the very top of the screen has no strip of tabs. The shortcuts for
  next and previous still work there.
- A window in a stack that keeps changing its own size is put back each time, without
  the limit of three tries that a pair has.
- Tabs cannot be dragged: a window leaves a stack by its own title bar or the shortcut.
- A drop at the very edge of the screen, where KWin's own tiling takes the window, is
  left to KWin.
- How the strip of tabs behaves in the Overview and with more than one screen has not
  been looked at.
- Not tested: KDE Activities, XWayland applications, fractional scaling, the lock screen,
  applications that are slow to resize.
- Whether a new window shows at its floating size for a moment before Focus maximizes it
  has not been looked at.

## How it is built

`package/` is the KWin script: a QML entry point and plain JavaScript modules.

- `contents/code/model.mjs`: which windows are paired. No KWin, no pixels.
- `contents/code/layout.mjs`: two rectangles from an area, a ratio and minimum sizes.
- `contents/code/focus.mjs`: the float list and the settings.
- `contents/code/shared.mjs`: the record of pairs that the switcher layout reads.
- `contents/code/controller.mjs`: connects the above to KWin's scripting API.
- `contents/ui/main.qml`: shortcuts, settings, start and stop.

`switcher/` is the window switcher layout and `chooser/` the chooser effect, each a
separate package. KWin runs switcher layouts, QML effects and scripts in one QML engine,
so all three share `shared.mjs` as one object (`probes/15-pair-switcher`,
`probes/16-chooser`).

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
npm run test:switcher       # all three packages installed; Alt+Tab and the chooser driven by keys
```

The integration tests start a throwaway `kwin_wayland` that renders to a virtual
framebuffer, with its own D-Bus session and its own configuration, data and runtime
directories. It does not touch the desktop session it is started from.

- `tools/sandbox -- command` runs a command against such a compositor. `--visible` shows
  it as a window, `--outputs N` gives it several screens.
- `tools/probe script.js` runs a KWin script in it and prints what the script printed.
- `tools/input` moves and clicks the pointer and presses keys in it, through KWin's
  emulated-input interface.
- `tools/readme-screenshots.mjs` takes the pictures at the top of this file.
  `tools/readme-video.mjs` acts out the demo while `tools/record` films it.
- `tools/screenshot file.png` saves a picture of its screen. The switcher test does not
  judge what the layout draws; a screenshot looked at by a person does.
- `tools/testwindow.qml`, `tools/testdialog.qml`, `tools/testpanel.qml` and
  `tools/testresizer.qml` are clients to test with: a plain window, a window with a
  modal dialog, a stand-in for a panel, and a window that changes its own size.

`probes/` holds the small scripts that were used to find out how KWin's scripting API
behaves, kept as a record of what was checked.

## Licence

Copyright 2026 Jeff Marder.

GPL-2.0-or-later: version 2 of the GNU General Public License, or any later version.
See `LICENSE`. The switcher layout is based on KWin's Thumbnail Grid layout; its authors
are named in that file. The icon in `assets/` is CC0-1.0.
