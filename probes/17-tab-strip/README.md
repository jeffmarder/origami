# Probe 17: a strip of tabs as a window of the script

Question: can a KWin script draw a strip of tabs that sits with the windows of a stack?

Run in the sandbox on KWin 6.7.6, with `tools/testwindow.qml` clients A and B.

What was seen:

- A frameless `Window` in the script's QML shows up in `Workspace.windows` with pid -1.
  The script can set its `frameGeometry`, `skipTaskbar`, `skipSwitcher` and `skipPager`.
- It takes clicks. Clicking it did not change the active window.
- It reports layer 9 (the overlay layer) and stays last in the stacking order whatever
  is opened or activated afterwards. KWin's `Window::belongsToLayer()` returns the
  overlay layer for every internal window, so this cannot be changed from a script.

Consequence: a strip made this way is drawn over any window that covers its stack. The
script therefore has to hide the strip while its place is covered.
