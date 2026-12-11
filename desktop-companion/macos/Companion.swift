import AppKit
import ScreenCaptureKit

@main
@MainActor
final class Companion: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let panel = NSPanel(
        contentRect: NSRect(x: 0, y: 0, width: 360, height: 142),
        styleMask: [.titled, .closable, .miniaturizable, .utilityWindow],
        backing: .buffered,
        defer: false
    )
    private let capture = NSButton(title: "Capture area", target: nil, action: nil)
    private let screenSettings = NSButton(title: "Open Screen Recording Settings", target: nil, action: nil)
    private let status = NSTextField(wrappingLabelWithString: "Ready · preview stays on this Mac")
    private let preview = NSImageView()
    private let previewActions = NSStackView()
    private var selection: SelectionPanel?
    private var capturing = false

    static func main() {
        let app = NSApplication.shared
        let companion = Companion()
        app.delegate = companion
        app.setActivationPolicy(.regular)
        withExtendedLifetime(companion) {
            app.run()
        }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        setUpMenu()
        setUpPanel()
        showDock()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        if selection == nil && !capturing {
            showDock()
        }
        return false
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    func applicationDidResignActive(_ notification: Notification) {
        selection?.didFinish?(nil)
    }

    func windowWillClose(_ notification: Notification) {
        let picker = selection
        selection = nil
        picker?.orderOut(nil)
    }

    private func setUpMenu() {
        let bar = NSMenu()
        let item = NSMenuItem()
        bar.addItem(item)
        let menu = NSMenu()
        menu.addItem(withTitle: "Hide UniMate Companion", action: #selector(NSApplication.hide(_:)),
                     keyEquivalent: "h")
        menu.addItem(.separator())
        menu.addItem(withTitle: "Quit UniMate Companion", action: #selector(NSApplication.terminate(_:)),
                     keyEquivalent: "q")
        item.submenu = menu
        NSApp.mainMenu = bar
    }

    private func setUpPanel() {
        panel.title = "UniMate Companion"
        panel.delegate = self
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.isFloatingPanel = true
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

        let heading = NSTextField(labelWithString: "Screen capture")
        heading.font = .systemFont(ofSize: 15, weight: .semibold)
        let help = NSTextField(labelWithString: "Place this dock on the display you want to capture.")
        help.textColor = .secondaryLabelColor
        status.textColor = .secondaryLabelColor
        status.setAccessibilityLabel("Capture status")

        capture.target = self
        capture.action = #selector(selectArea)
        capture.bezelStyle = .rounded

        screenSettings.target = self
        screenSettings.action = #selector(openScreenRecordingSettings)
        screenSettings.bezelStyle = .rounded
        screenSettings.isHidden = true

        preview.imageScaling = .scaleProportionallyUpOrDown
        preview.translatesAutoresizingMaskIntoConstraints = false
        preview.wantsLayer = true
        preview.layer?.backgroundColor = NSColor.black.withAlphaComponent(0.08).cgColor
        preview.layer?.cornerRadius = 8
        preview.layer?.masksToBounds = true
        preview.setAccessibilityLabel("Screenshot preview")
        preview.isHidden = true

        previewActions.addArrangedSubview(
            NSButton(title: "Copy image", target: self, action: #selector(copyImage))
        )
        previewActions.addArrangedSubview(
            NSButton(title: "Clear", target: self, action: #selector(clearImage))
        )
        previewActions.isHidden = true

        let stack = NSStackView(views: [heading, help, capture, screenSettings, preview, previewActions, status])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 9
        stack.translatesAutoresizingMaskIntoConstraints = false
        let body = NSView()
        panel.contentView = body
        body.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: body.topAnchor, constant: 13),
            stack.leadingAnchor.constraint(equalTo: body.leadingAnchor, constant: 14),
            stack.trailingAnchor.constraint(equalTo: body.trailingAnchor, constant: -14),
            stack.bottomAnchor.constraint(lessThanOrEqualTo: body.bottomAnchor, constant: -12),
            preview.widthAnchor.constraint(equalToConstant: 332),
            preview.heightAnchor.constraint(equalToConstant: 187),
            status.widthAnchor.constraint(equalTo: stack.widthAnchor)
        ])

        if let area = NSScreen.main?.visibleFrame {
            panel.setFrameTopLeftPoint(NSPoint(x: area.maxX - panel.frame.width - 16, y: area.maxY - 14))
        }
    }

    private func showDock() {
        NSApp.activate()
        if panel.isMiniaturized {
            panel.deminiaturize(nil)
        }
        panel.makeKeyAndOrderFront(nil)
    }

    @objc private func selectArea() {
        if let selection {
            selection.didFinish?(nil)
            return
        }
        guard !capturing else { return }
        guard CGPreflightScreenCaptureAccess() else {
            _ = CGRequestScreenCaptureAccess()
            screenSettings.isHidden = false
            status.stringValue = "UniMate needs Screen Recording access. Enable it in Privacy & Security, then quit and reopen."
            return
        }
        guard let screen = panel.screen,
              let display = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
        else {
            status.stringValue = "Move the dock onto the display you want to capture."
            return
        }

        let displaySize = screen.frame.size
        let picker = SelectionPanel(frame: screen.frame)
        picker.didFinish = { [weak self] area in
            self?.finishSelection(area, displayID: display.uint32Value, displaySize: displaySize)
        }
        selection = picker
        status.stringValue = "Drag over the area you want. Press Esc to cancel."
        capture.title = "Cancel capture"
        capture.keyEquivalent = "\u{1b}"
        panel.level = .modalPanel
        picker.makeKeyAndOrderFront(nil)
    }

    @objc private func openScreenRecordingSettings() {
        let settingsURL = "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"
        guard let url = URL(string: settingsURL) else {
            status.stringValue = "Open System Settings → Privacy & Security → Screen Recording."
            return
        }
        NSWorkspace.shared.open(url)
    }

    private func finishSelection(_ area: CGRect?, displayID: CGDirectDisplayID, displaySize: CGSize) {
        guard let picker = selection else { return }
        selection = nil
        picker.orderOut(nil)
        panel.level = .floating
        capture.title = "Capture area"
        capture.keyEquivalent = ""
        guard let area else {
            status.stringValue = "Capture canceled."
            if NSApp.isActive {
                panel.makeKeyAndOrderFront(nil)
            }
            return
        }

        capturing = true
        capture.isEnabled = false
        status.stringValue = "Capturing selected area…"
        Task {
            defer {
                capturing = false
                capture.isEnabled = true
                if NSApp.isActive && panel.isVisible {
                    panel.makeKeyAndOrderFront(nil)
                }
            }
            do {
                let image = try await takeScreenshot(of: area, displayID: displayID, displaySize: displaySize)
                setPreview(NSImage(cgImage: image, size: .zero))
                status.stringValue = "\(image.width) × \(image.height) · local preview"
            } catch CaptureError.displayChanged {
                status.stringValue = "Display changed. Select the area again."
            } catch {
                status.stringValue = "Couldn’t capture that area. Check screen access and try again."
            }
        }
    }

    private func takeScreenshot(of area: CGRect, displayID: CGDirectDisplayID, displaySize: CGSize) async throws -> CGImage {
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
        guard let display = content.displays.first(where: { $0.displayID == displayID }),
              display.frame.size == displaySize
        else {
            throw CaptureError.displayChanged
        }
        let ownProcess = ProcessInfo.processInfo.processIdentifier
        let ownApplication = content.applications.filter { $0.processID == ownProcess }
        let filter = SCContentFilter(display: display, excludingApplications: ownApplication, exceptingWindows: [])
        let config = SCStreamConfiguration()
        config.sourceRect = area
        config.width = Int((area.width * CGFloat(filter.pointPixelScale)).rounded(.up))
        config.height = Int((area.height * CGFloat(filter.pointPixelScale)).rounded(.up))
        config.showsCursor = false
        config.capturesAudio = false
        return try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
    }

    private func setPreview(_ image: NSImage?) {
        preview.image = image
        preview.isHidden = image == nil
        previewActions.isHidden = image == nil
        let topLeft = NSPoint(x: panel.frame.minX, y: panel.frame.maxY)
        panel.setContentSize(NSSize(width: 360, height: image == nil ? 142 : 374))
        panel.setFrameTopLeftPoint(topLeft)
        if let screen = panel.screen {
            panel.setFrame(panel.constrainFrameRect(panel.frame, to: screen), display: true)
        }
    }

    @objc private func copyImage() {
        guard let image = preview.image else { return }
        let clipboard = NSPasteboard.general
        clipboard.clearContents()
        status.stringValue = clipboard.writeObjects([image])
            ? "Image copied to your clipboard."
            : "Couldn’t copy the image. Try again."
    }

    @objc private func clearImage() {
        setPreview(nil)
        status.stringValue = "Preview cleared."
    }

    private enum CaptureError: Error {
        case displayChanged
    }
}

@MainActor
private final class SelectionPanel: NSPanel {
    var didFinish: ((CGRect?) -> Void)?

    init(frame: CGRect) {
        super.init(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
        isOpaque = false
        backgroundColor = .clear
        hasShadow = false
        isReleasedWhenClosed = false
        level = .floating
        hidesOnDeactivate = false
        collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
        setFrame(frame, display: false)
        contentView = SelectionView(frame: NSRect(origin: .zero, size: frame.size)) { [weak self] area in
            self?.didFinish?(area)
        }
    }

    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }

    override func keyDown(with event: NSEvent) {
        if event.keyCode == 53 {
            didFinish?(nil)
        } else {
            super.keyDown(with: event)
        }
    }
}

@MainActor
private final class SelectionView: NSView {
    private let finish: (CGRect?) -> Void
    private var start: CGPoint?
    private var region: CGRect = .zero

    init(frame: CGRect, finish: @escaping (CGRect?) -> Void) {
        self.finish = finish
        super.init(frame: frame)
    }

    required init?(coder: NSCoder) { nil }
    override var isFlipped: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func resetCursorRects() {
        addCursorRect(bounds, cursor: .crosshair)
    }

    override func mouseDown(with event: NSEvent) {
        start = convert(event.locationInWindow, from: nil)
    }

    override func mouseDragged(with event: NSEvent) {
        updateRegion(with: event)
    }

    override func mouseUp(with event: NSEvent) {
        updateRegion(with: event)
        start = nil
        if region.width >= 8, region.height >= 8 {
            finish(region)
        } else {
            region = .zero
            needsDisplay = true
        }
    }

    private func updateRegion(with event: NSEvent) {
        guard let start else { return }
        let end = convert(event.locationInWindow, from: nil)
        region = CGRect(
            x: min(start.x, end.x), y: min(start.y, end.y),
            width: abs(end.x - start.x), height: abs(end.y - start.y)
        ).integral.intersection(bounds)
        needsDisplay = true
    }

    override func draw(_ dirtyRect: NSRect) {
        NSColor.clear.setFill()
        dirtyRect.fill(using: .copy)
        let dimmed = NSBezierPath(rect: bounds)
        if !region.isEmpty {
            dimmed.appendRect(region)
        }
        dimmed.windingRule = .evenOdd
        NSColor.black.withAlphaComponent(0.43).setFill()
        dimmed.fill()

        if !region.isEmpty {
            NSColor.white.setStroke()
            let border = NSBezierPath(rect: region.insetBy(dx: 1, dy: 1))
            border.lineWidth = 2
            border.stroke()
        } else {
            let message = NSAttributedString(string: "Drag around the area to capture  ·  Esc to cancel", attributes: [
                .font: NSFont.systemFont(ofSize: 15, weight: .semibold),
                .foregroundColor: NSColor.white
            ])
            let size = message.size()
            let label = CGRect(x: (bounds.width - size.width) / 2, y: 44, width: size.width, height: size.height)
            NSColor.black.withAlphaComponent(0.8).setFill()
            NSBezierPath(roundedRect: label.insetBy(dx: -14, dy: -8), xRadius: 8, yRadius: 8).fill()
            message.draw(in: label)
        }
    }
}
