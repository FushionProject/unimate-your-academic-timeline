# UniMate Companion for macOS

This local preview supports Apple Silicon and Intel Macs running macOS 14 Sonoma or newer.

1. In Finder, double-click **UniMate Companion.app**. Open Simio in your usual school VM window.
2. Click **Capture an area**. macOS opens its own screenshot selection controls; drag around the content you want, or press **Esc** to cancel. If access is missing, open Privacy & Security Settings, allow UniMate Companion under **Screen & System Audio Recording**, then quit and reopen the app.
3. Review the image in the dock. Use **Copy image** to put it on the clipboard or **Clear** to discard it. Press **⌘H** to hide the app and choose UniMate in the Dock to show it again.

The capture uses macOS’s built-in screenshot selection instead of a UniMate full-screen overlay. The dock takes one still image per completed selection. This preview uses no network connection. Capture briefly writes to a private temporary directory, which is removed after completion, cancellation, or failure. The preview then stays in memory until you clear, replace, or close it. Copying uses the system clipboard and its usual sync settings.

You can also open the installed dock from **Settings → Companion → Open floating desktop dock**. macOS may ask before opening UniMate from the browser the first time.

In a UniMate build with screenshot attachments, use **Copy image**, paste into a conversation in **Ask UniMate**, and review the attachment. Type your question and choose **Send** to analyze it. You can also paste an image from macOS’s screenshot tool or attach a saved screenshot from the paperclip.

## Local build

On a Mac with Apple's Command Line Tools and the macOS 14 SDK or newer, run this from the repo root.

~~~sh
sh desktop-companion/macos/build.sh
~~~

The app bundle is in desktop-companion/bin/macos. It has an ad hoc signature for local testing. Public distribution requires a Developer ID signature and Apple notarization.

## Verification without screen access

The capture process checks use synthetic shell commands, never the screenshot executable. They cover successful output, canceled selection, failed commands with partial output, timeout (including a child that ignores termination), concurrent requests, explicit cancellation, launch failures, and temporary-file cleanup.

~~~sh
xcrun swiftc -parse-as-library -swift-version 5 desktop-companion/macos/CaptureRunner.swift desktop-companion/macos/CaptureRunnerTests.swift -o /tmp/unimate-capture-runner-tests
/tmp/unimate-capture-runner-tests
~~~

Real capture and the browser-to-app launch still need a manual runtime check. WindowServer and replayd crash reports were observed on the development Mac during earlier capture testing; they do not establish whether UniMate or the testing tools triggered the fault. Do not treat compilation or the synthetic checks as evidence that the macOS crash is resolved.
