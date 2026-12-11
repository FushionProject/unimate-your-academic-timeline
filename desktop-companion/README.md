# UniMate Companion for Windows

For Apple Silicon and Intel Macs, see [UniMate Companion for macOS](macos/README.md).

This preview tests whether the floating dock works over Simio and feels natural during a study session. It runs locally and has no account or AI connection.

## Try it in Simio

1. Extract the ZIP on Windows 11 and open **UniMate Companion.exe**.
2. Open Simio and drag the dock to the same monitor. Click inside Simio to check that the dock stays visible.
3. Click **Capture area**, then drag a box around a diagram or results table. The dock should disappear while you select and return with just the selected area in the preview.
4. Try **Copy image** and paste into Paint to check the result. Click **Clear** to discard the preview.
5. Press **Ctrl+Alt+U** to hide and show the dock without taking a capture. Click **Capture area** and press **Esc** to cancel.

The dock takes one image after you finish each selection. It keeps the preview in memory until you replace it, clear it, or close the app. **Copy image** places it on the Windows clipboard. Ordinary Windows clipboard history or sync settings still apply.

If the shortcut is already in use, use the dock's minimize button and taskbar icon. On a multi-monitor setup, move the dock to the display you want to capture before selecting an area.

In a UniMate build with screenshot attachments, use **Copy image**, paste into a conversation in **Ask UniMate**, and review the attachment. Type your question and choose **Send** to analyze it.

## Build from source

Run this from the project root with a .NET SDK. The app targets .NET Framework 4.8, which is included with Windows 11. The build does not require administrator privileges.

~~~sh
dotnet build desktop-companion/UniMateCompanion.csproj -c Release
~~~

The executable is in desktop-companion/bin/Release/net48.
