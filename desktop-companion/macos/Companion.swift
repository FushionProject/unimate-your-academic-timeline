import AppKit
import OSLog

@main
@MainActor
final class Companion: NSObject, NSApplicationDelegate {
    private let logger = Logger(subsystem: "app.unimate.desktop-companion", category: "Lifecycle")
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
    private var quitting = false
    private let captureRunner = CaptureRunner()
    private let chat = CompanionChat()
    private let chatToggle = NSButton(title: "Open chat", target: nil, action: nil)
    private let addToChat = NSButton(title: "Add to chat", target: nil, action: nil)
    private let chatActions = NSStackView()
    private var attaching = false

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        logger.notice("Quit requested; capture active: \(self.capturing, privacy: .public)")
        guard capturing else { return .terminateNow }
        quitting = true
        captureRunner.cancel()
        return .terminateLater
    }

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
        if capturing {
            status.stringValue = "Canceling the selection and returning to your dock…"
            captureRunner.cancel()
        } else { showDock() }
        return false
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        guard urls.contains(where: {
            $0.scheme == "unimate-companion" && $0.host == "show"
        }) else { return }
        if !capturing { showDock() }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        // Capture temporarily removes our only panel. AppKit may close an
        // order-out animation window then; that must not terminate the dock.
        // Closing the dock also leaves it available from the Dock/Settings.
        logger.info("Last window closed; keeping the companion available")
        return DockWindowLifecycle.terminateAfterLastWindowClosed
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
        let editItem = NSMenuItem()
        let edit = NSMenu(title: "Edit")
        for (title, selector, key) in [("Undo", "undo:", "z"), ("Cut", "cut:", "x"),
                                      ("Copy", "copy:", "c"), ("Paste", "paste:", "v"),
                                      ("Select All", "selectAll:", "a")] {
            edit.addItem(withTitle: title, action: Selector(selector), keyEquivalent: key)
        }
        editItem.submenu = edit
        bar.addItem(editItem)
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
        let help = NSTextField(wrappingLabelWithString: "Select an area from any app. Review it before adding it to Ask.")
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
        addToChat.target = self
        addToChat.action = #selector(attachToChat)
        previewActions.insertArrangedSubview(addToChat, at: 0)
        previewActions.isHidden = true

        chatToggle.target = self
        chatToggle.action = #selector(toggleChat)
        let controls = NSStackView(views: [capture, chatToggle])
        chat.view.isHidden = true
        chatActions.addArrangedSubview(NSButton(title: "Back to Ask", target: self, action: #selector(returnToChat)))
        chatActions.addArrangedSubview(NSButton(title: "Account", target: self, action: #selector(openAccount)))
        chatActions.addArrangedSubview(NSButton(title: "Open in browser", target: self, action: #selector(openWebsite)))
        chatActions.isHidden = true
        chat.view.translatesAutoresizingMaskIntoConstraints = false
        chat.view.widthAnchor.constraint(equalToConstant: 332).isActive = true
        chat.view.heightAnchor.constraint(equalToConstant: 440).isActive = true
        chat.onStatus = { [weak self] message in self?.status.stringValue = message }

        let stack = NSStackView(views: [heading, help, controls, screenSettings, preview, previewActions, status, chatActions, chat.view])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 9
        stack.translatesAutoresizingMaskIntoConstraints = false
        let body = DockBody()
        body.translatesAutoresizingMaskIntoConstraints = false
        let scroll = NSScrollView()
        scroll.hasVerticalScroller = true
        scroll.drawsBackground = false
        scroll.documentView = body
        panel.contentView = scroll
        body.widthAnchor.constraint(equalTo: scroll.contentView.widthAnchor).isActive = true
        body.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: body.topAnchor, constant: 13),
            stack.leadingAnchor.constraint(equalTo: body.leadingAnchor, constant: 14),
            stack.trailingAnchor.constraint(equalTo: body.trailingAnchor, constant: -14),
            stack.bottomAnchor.constraint(equalTo: body.bottomAnchor, constant: -12),
            preview.widthAnchor.constraint(equalToConstant: 332),
            preview.heightAnchor.constraint(equalToConstant: 187),
            status.widthAnchor.constraint(equalTo: stack.widthAnchor)
        ])
        help.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        resizeDock()

        if let area = NSScreen.main?.visibleFrame {
            panel.setFrameTopLeftPoint(NSPoint(x: area.maxX - panel.frame.width - 16, y: area.maxY - 14))
        }
    }

    private func showDock() {
        DockWindowLifecycle.restore(panel)
    }

    @objc private func selectArea() {
        guard !capturing, !attaching else { return }
        guard CGPreflightScreenCaptureAccess() else {
            screenSettings.isHidden = false
            status.stringValue = "Allow UniMate Companion in System Settings → Privacy & Security → Screen & System Audio Recording, then quit and reopen the app."
            resizeDock()
            return
        }

        capturing = true
        logger.notice("Capture selection started")
        screenSettings.isHidden = true
        capture.isEnabled = false
        status.stringValue = "Choose an area in the macOS screenshot controls. Press Esc to cancel."
        DockWindowLifecycle.hideForCapture(panel)
        Task {
            defer {
                capturing = false
                capture.isEnabled = true
                resizeDock()
                if quitting { NSApp.reply(toApplicationShouldTerminate: true) }
                else {
                    showDock()
                    logger.notice("Capture finished; dock restored")
                }
            }
            do {
                guard let imageData = try await captureRunner.run() else {
                    logger.info("Capture selection canceled")
                    status.stringValue = "No capture added. Try again, or paste an image into Ask if you copied it."
                    return
                }
                guard let image = NSImage(data: imageData) else {
                    throw CaptureError.invalidImage
                }
                setPreview(image)
                logger.info("Capture preview ready locally")
                status.stringValue = "Ready to review · \(Int(image.size.width.rounded())) × \(Int(image.size.height.rounded())) · local preview"
            } catch CaptureRunner.Failure.timedOut {
                logger.error("Capture selection timed out")
                status.stringValue = "Capture timed out. Nothing was sent. You can try again when ready."
            } catch {
                logger.error("Capture selection failed")
                status.stringValue = "Couldn’t capture that area. Check Screen Recording access and try again."
            }
        }
    }

    @objc private func openScreenRecordingSettings() {
        // Register the app only after the user explicitly opens permission setup.
        if !CGPreflightScreenCaptureAccess() { _ = CGRequestScreenCaptureAccess() }
        let settingsURL = "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"
        guard let url = URL(string: settingsURL) else {
            status.stringValue = "Open System Settings → Privacy & Security → Screen Recording."
            return
        }
        NSWorkspace.shared.open(url)
    }

    private func setPreview(_ image: NSImage?) {
        preview.image = image
        preview.isHidden = image == nil
        previewActions.isHidden = image == nil
        resizeDock()
    }

    private func resizeDock() {
        let topLeft = NSPoint(x: panel.frame.minX, y: panel.frame.maxY)
        let height: CGFloat = (preview.image == nil ? 180 : 410) + (screenSettings.isHidden ? 0 : 90) + (chat.view.isHidden ? 0 : 450)
        let availableHeight = (panel.screen ?? NSScreen.main)?.visibleFrame.height ?? 800
        panel.setContentSize(NSSize(width: 360, height: min(height, 680, availableHeight - 40)))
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
        guard !attaching else { return }
        setPreview(nil)
        status.stringValue = "Preview cleared."
    }

    @objc private func toggleChat() {
        chat.view.isHidden.toggle()
        chatActions.isHidden = chat.view.isHidden
        chatToggle.title = chat.view.isHidden ? "Open chat" : "Hide chat"
        if !chat.view.isHidden { chat.open() }
        resizeDock()
    }

    @objc private func attachToChat() {
        guard !attaching, !capturing, let image = preview.image else { return }
        chat.view.isHidden = false
        chatActions.isHidden = false
        chatToggle.title = "Hide chat"
        chat.open()
        resizeDock()
        attaching = true
        addToChat.isEnabled = false
        capture.isEnabled = false
        Task {
            defer {
                attaching = false
                addToChat.isEnabled = true
                capture.isEnabled = true
            }
            do {
                if try await chat.attach(image) {
                    setPreview(nil)
                    status.stringValue = "Image added. Type your question in chat and choose Send when ready."
                } else {
                    status.stringValue = "Open a Pro chat below, then click Add to chat again. For a large image, capture a smaller area."
                }
            } catch {
                status.stringValue = "Image is still here. Wait for chat to load, then try Add to chat again."
            }
        }
    }

    private enum CaptureError: Error {
        case invalidImage
    }

    @objc private func returnToChat() { chat.returnToAsk() }
    @objc private func openAccount() { chat.openAccount() }
    @objc private func openWebsite() { NSWorkspace.shared.open(CompanionChat.site.appendingPathComponent("ask")) }
}

private final class DockBody: NSView {
    override var isFlipped: Bool { true }
}
