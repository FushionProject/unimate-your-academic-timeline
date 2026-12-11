# UniMate Companion for macOS

This local preview supports Apple Silicon and Intel Macs running macOS 14 Sonoma or newer.

1. In Finder, double-click **UniMate Companion.app**. Open Simio in your usual school VM window.
2. Move the dock onto the display showing Simio. Click **Capture area**. If access is missing, click **Open Screen Recording Settings**, turn on UniMate Companion under **Privacy & Security → Screen Recording**, then quit and reopen the app.
3. Click **Capture area**, drag around the content you want, and release. The dock stays visible and offers **Cancel capture**. You can also press **Esc**.
4. Review the image locally. Use **Copy image** to put it on the clipboard or **Clear** to discard it. Press **⌘H** to hide the app and choose UniMate in the Dock to show it again.

Launching, hiding, reopening, or canceling the picker takes no screenshot. The dock takes one still image per completed selection. This preview uses no network connection and retains images in memory until you clear, replace, or close the preview. Copying uses the system clipboard and its usual sync settings.

In a UniMate build with screenshot attachments, use **Copy image**, paste into a conversation in **Ask UniMate**, and review the attachment. Type your question and choose **Send** to analyze it. You can also paste an image from macOS’s screenshot tool or attach a saved screenshot from the paperclip.

## Local build

On a Mac with Apple's Command Line Tools and the macOS 14 SDK or newer, run this from the repo root.

~~~sh
sh desktop-companion/macos/build.sh
~~~

The app bundle is in desktop-companion/bin/macos. It has an ad hoc signature for local testing. Public distribution requires a Developer ID signature and Apple notarization.
