import AppKit

@MainActor
enum DockWindowLifecycle {
    // A utility panel and its transient animation windows are not a reason to
    // end the app. Quit remains an explicit menu/Command-Q action.
    static let terminateAfterLastWindowClosed = false

    static func hideForCapture(_ panel: NSPanel) {
        panel.animationBehavior = .none
        panel.orderOut(nil)
    }

    static func restore(_ panel: NSPanel, activate: Bool = true) {
        NSApp.unhideWithoutActivation()
        if panel.isMiniaturized { panel.deminiaturize(nil) }
        if activate {
            NSApp.activate()
            panel.makeKeyAndOrderFront(nil)
        } else {
            panel.orderBack(nil)
        }
    }
}
