# Probe 15: can Alt+Tab show a pair as one entry with both icons?

Two packages that share one JavaScript module:

- `script/`: a KWin script. It records "A is paired with B" in `shared.mjs` and sets
  `skipSwitcher` on B.
- `switcher/`: a window switcher layout (`KWin/WindowSwitcher`). It imports the same
  `shared.mjs` by relative path and, for each entry, looks up a partner and shows its
  icon next to the entry's own.

Run in the sandbox with windows titled A, B and C, both packages installed, the script
enabled and `kwinrc [TabBox] LayoutName=pairprobe`, then hold Alt and press Tab
(`tools/input keydown 56 keydown 15 keyup 15 sleep 1 keyup 56`).

Result on KWin 6.7.6:

- The layout installed in the user's data directory is loaded.
- The switcher and the script run in the same QML engine, so both see the same
  `shared.mjs` object: the layout read what the script had written.
- With `skipSwitcher` set on B the switcher has two entries, C and A.
- The layout got B's window object from the shared record, and B's icon was valid in a
  `Kirigami.Icon`.
