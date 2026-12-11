import AppKit

@main
@MainActor
final class Companion: NSObject, NSApplicationDelegate {
    private let panel = NSPanel(
        contentRect: NSRect(x: 0, y: 0, width: 360, height: 142),
        styleMask: [.titled, .closable, .miniaturizable, .utilityWindow],
        backing: .buffered,
        defer: false
    )
    private let capture = NSButton(title: "Capture an area", target: nil, action: nil)
    private let screenSettings = NSButton(title: "Open Privacy & Security Settings", target: nil, action: nil)
    private let status = NSTextField(wrappingLabelWithString: "Ready · preview stays on this Mac")
    private let preview = NSImageView()
    private let previewActions = NSStackView()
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
        showDock()
        return false
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        guard urls.contains(where: {
            $0.scheme == "unimate-companion" && $0.host == "show"
        }) else { return }
        showDock()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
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
        panel.level = .floating
        panel.hidesOnDeactivate = false
        panel.isFloatingPanel = true
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]

        let heading = NSTextField(labelWithString: "Your UniMate dock")
        heading.font = .systemFont(ofSize: 15, weight: .semibold)
        let help = NSTextField(labelWithString: "Select an area from any app. Review it before adding it to Ask.")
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
        guard !capturing else { return }
        guard CGPreflightScreenCaptureAccess() else {
            screenSettings.isHidden = false
            status.stringValue = "Allow UniMate Companion in System Settings → Privacy & Security → Screen & System Audio Recording, then quit and reopen the app."
            return
        }

        capturing = true
        capture.isEnabled = false
        status.stringValue = "Choose an area in the macOS screenshot controls. Press Esc to cancel."
        panel.orderOut(nil)
        NSApp.hide(nil)
        Task {
            defer {
                capturing = false
                capture.isEnabled = true
                showDock()
            }
            do {
                guard let imageData = try await takeScreenshot() else {
                    status.stringValue = "Capture canceled. Your screen wasn’t saved."
                    return
                }
                guard let image = NSImage(data: imageData) else {
                    throw CaptureError.invalidImage
                }
                setPreview(image)
                status.stringValue = "Ready to review · \(Int(image.size.width.rounded())) × \(Int(image.size.height.rounded())) · local preview"
            } catch {
                status.stringValue = "Couldn’t capture that area. Check Screen Recording access and try again."
            }
        }
    }

    @objc private func openScreenRecordingSettings() {
        let settingsURL = "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"
        guard let url = URL(string: settingsURL) else {
            status.stringValue = "Open System Settings → Privacy & Security → Screen Recording."
            return
        }
        NSWorkspace.shared.open(url)
    }

    private func takeScreenshot() async throws -> Data? {
        let imageURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("unimate-capture-\(UUID().uuidString).png")

        return try await withCheckedThrowingContinuation { continuation in
            let process = Process()
            process.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
            process.arguments = ["-i", "-s", "-x", imageURL.path]
            process.terminationHandler = { finishedProcess in
                defer { try? FileManager.default.removeItem(at: imageURL) }
                guard finishedProcess.terminationStatus == 0 else {
                    continuation.resume(throwing: CaptureError.commandFailed)
                    return
                }
                continuation.resume(returning: try? Data(contentsOf: imageURL))
            }
            do {
                try process.run()
                DispatchQueue.global().asyncAfter(deadline: .now() + 120) {
                    if process.isRunning { process.terminate() }
                }
            } catch {
                try? FileManager.default.removeItem(at: imageURL)
                continuation.resume(throwing: error)
            }
        }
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
        case commandFailed
        case invalidImage
    }
}
