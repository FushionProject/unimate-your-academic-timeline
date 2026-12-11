# UniMate Companion for macOS

This local preview supports Apple Silicon and Intel Macs running macOS 14 Sonoma or newer.

**Current verification gate:** version 0.2.2 is a private test build. The capture-triggered app exit has been reproduced with the old window policy and prevented with the new policy in an isolated AppKit test. Actual capture still needs verification; this does not establish that the earlier WindowServer failure is resolved. Start with **Open chat**, sign in, and test typing and the paperclip using an existing non-sensitive image.

1. In Finder, double-click **UniMate Companion.app**. Open Simio in your usual school VM window.
2. Click **Capture an area**. macOS opens its own screenshot selection controls; drag around the content you want, or press **Esc** to cancel. If access is missing, open Privacy & Security Settings, allow UniMate Companion under **Screen & System Audio Recording**, then quit and reopen the app.
3. Review the image in the dock. Use **Copy image** to put it on the clipboard or **Clear** to discard it. Press **⌘H** to hide the app and choose UniMate in the Dock to show it again.

Closing the floating window now keeps the app running so it can reopen from the Dock or UniMate Settings. Use **⌘Q** to quit. Clicking its Dock icon during a selection cancels that selection and restores the floating window. Capture lifecycle logs record start, cancellation, failure and restoration only; they do not record image contents, questions or credentials.

The capture uses macOS’s built-in screenshot selection instead of a UniMate full-screen overlay. The dock takes one still image per completed selection. Native capture uses no network connection. Capture briefly writes to a private temporary directory, which is removed after completion, cancellation, or failure. The preview then stays in memory until you clear, replace, or close it. Copying uses the system clipboard and its usual sync settings.

You can also open the installed dock from **Settings → Companion → Open floating desktop dock**. macOS may ask before opening UniMate from the browser the first time.

Choose **Open chat** to use Ask inside the floating dock. Sign in there with your UniMate account; the dock has its own WebKit session. This private preview may also ask for Vercel sign-in. If sign-in takes you to the dashboard, choose **Back to Ask**. If a sign-in provider requires a full browser, use **Open in browser** with the copy/paste fallback.

The paperclip opens the Mac image picker. Canceling keeps the draft unchanged. Actions such as leaving an unsaved assignment or deleting a chat show a confirmation with **Cancel** selected by default. If the embedded chat process stops, the status explains how to reload instead of leaving an unexplained blank view; unsent drafts may need to be re-entered.

After capturing, choose **Add to chat** to attach the preview to your current Pro conversation. Review it, type your question, and choose **Send** to analyze it. Adding the image never submits an AI request. Follow-ups use text unless you add another image. Images are delivered only to the configured UniMate preview’s /ask page, never to authentication screens or other sites. Existing account, Pro access, image-size, and usage checks still apply.

**Copy image** remains available for Ask in your normal browser. Hiding chat does not sign you out; use **Account → Sign out** to end the dock’s session. The web chat uses the network; native capture and preview do not upload images by themselves.

## Local build

On a Mac with Apple's Command Line Tools and the macOS 14 SDK or newer, run this from the repo root.

~~~sh
sh desktop-companion/macos/build.sh
~~~

The app bundle is in desktop-companion/bin/macos. It has an ad hoc signature for local testing. Public distribution requires a Developer ID signature and Apple notarization.

## Verification without screen access

The window lifecycle regression test runs blank AppKit windows in the background. It exercises the real last-window-close callback, hiding and restoring the dock, repeated restoration, and closing the dock without quitting. Changing its shared policy back to the previous `true` value makes this test fail with premature termination. It never requests Screen Recording access or invokes a screenshot process.

~~~sh
xcrun swiftc -parse-as-library -swift-version 5 desktop-companion/macos/DockWindowLifecycle.swift desktop-companion/macos/DockWindowLifecycleTests.swift -o /tmp/unimate-dock-lifecycle-tests
/tmp/unimate-dock-lifecycle-tests
~~~

The embedded Ask layout keeps the composer in the dock viewport. Open **Course & assignment** for saved context and assignment controls. Long histories scroll separately from the composer. This presentation is limited to native Ask; the website keeps its expanded layout.

After `npm run build:vercel`, run `node browser-companion/tests/desktop-chat-layout.test.mjs` to measure the actual Ask markup with synthetic content in a headless browser. Set `PLAYWRIGHT_MODULE_PATH` if Playwright is provided outside this project, and `UNIMATE_LAYOUT_BROWSER` to use an existing headless Chromium executable. The test covers empty and long chats, expanded assignment controls, screenshot drafts, and the unchanged website disclosure state. It does not launch the native app or use screen capture.

The capture process checks use synthetic shell commands, never the screenshot executable. They cover successful output, canceled selection, failed commands with partial output, timeout (including a child that ignores termination), concurrent requests, explicit cancellation, launch failures, and temporary-file cleanup.

~~~sh
xcrun swiftc -parse-as-library -swift-version 5 desktop-companion/macos/CaptureRunner.swift desktop-companion/macos/CaptureRunnerTests.swift -o /tmp/unimate-capture-runner-tests
/tmp/unimate-capture-runner-tests
~~~

Real capture and the browser-to-app launch still need a manual runtime check. WindowServer and replayd crash reports were observed on the development Mac during earlier capture testing; they do not establish whether UniMate or the testing tools triggered the fault. Do not treat compilation or the synthetic checks as evidence that the macOS crash is resolved.
