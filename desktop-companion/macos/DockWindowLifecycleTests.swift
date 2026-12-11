import AppKit

/// Runs AppKit's actual last-window lifecycle with blank background windows.
/// No ScreenCaptureKit, screenshot process, recording API, network, or WebKit.
@main
@MainActor
final class DockWindowLifecycleTests: NSObject, NSApplicationDelegate {
    private let panel = NSPanel(contentRect: NSRect(x: 10, y: 10, width: 40, height: 40),
                                styleMask: [.titled, .utilityWindow], backing: .buffered, defer: false)
    private var passed = false
    private var checkedLastWindow = false

    static func main() {
        let app = NSApplication.shared
        let delegate = DockWindowLifecycleTests()
        app.delegate = delegate
        app.setActivationPolicy(.accessory)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        checkedLastWindow = true
        return DockWindowLifecycle.terminateAfterLastWindowClosed
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if !passed {
            print("FAIL: AppKit tried to terminate while the capture dock was hidden")
            exit(1)
        }
        return .terminateNow
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        Task { @MainActor in
            // Closing a normal transient window while only a utility panel
            // remains exercises the policy that previously quit the app.
            panel.isReleasedWhenClosed = false
            panel.orderBack(nil)
            let transient = NSWindow(contentRect: NSRect(x: 10, y: 10, width: 40, height: 40),
                                     styleMask: [.titled], backing: .buffered, defer: false)
            transient.isReleasedWhenClosed = false
            transient.orderBack(nil)
            DockWindowLifecycle.hideForCapture(panel)
            precondition(!panel.isVisible)
            transient.close()
            try? await Task.sleep(nanoseconds: 500_000_000)
            precondition(checkedLastWindow, "The test must exercise AppKit's real last-window callback")
            precondition(NSApp.isRunning)
            DockWindowLifecycle.restore(panel, activate: false)
            precondition(panel.isVisible, "The dock must be restorable after capture")
            // A second hide/show checks reuse, then closing the dock itself
            // must still leave the app available to reopen from Settings.
            DockWindowLifecycle.hideForCapture(panel)
            DockWindowLifecycle.restore(panel, activate: false)
            precondition(panel.isVisible)
            panel.close()
            try? await Task.sleep(nanoseconds: 200_000_000)
            precondition(NSApp.isRunning)
            passed = true
            print("PASS: actual AppKit last-window close survives hidden capture, repeat restore, and dock close")
            NSApp.terminate(nil)
        }
    }
}
