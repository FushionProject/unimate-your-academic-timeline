import AppKit
import WebKit
import UniformTypeIdentifiers

@MainActor
final class CompanionChat: NSObject, WKNavigationDelegate, WKUIDelegate {
    static let site = URL(string: "https://unimate-git-codex-windows-desktop-49a84a-resumejuice-s-projects.vercel.app")!
    let view: WKWebView
    var onStatus: ((String) -> Void)?
    private var loaded = false

    override init() {
        let configuration = WKWebViewConfiguration()
        let origin = Self.site.absoluteString
        let literal = String(data: try! JSONSerialization.data(withJSONObject: [origin]), encoding: .utf8)!
        configuration.userContentController.addUserScript(WKUserScript(
            source: "if (location.origin === \(literal)[0]) Object.defineProperty(window, '__unimateDesktop', {value:true});",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        view = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        view.navigationDelegate = self
        view.uiDelegate = self
        view.setAccessibilityLabel("Ask UniMate chat")
    }

    func open() {
        guard !loaded else { return }
        loaded = true
        view.load(URLRequest(url: Self.site.appendingPathComponent("ask")))
        onStatus?("Sign in inside the dock to use your UniMate chats.")
    }

    func returnToAsk() {
        loaded = true
        view.load(URLRequest(url: Self.site.appendingPathComponent("ask")))
    }

    func openAccount() {
        loaded = true
        view.load(URLRequest(url: Self.site.appendingPathComponent("settings")))
    }

    func attach(_ image: NSImage) async throws -> Bool {
        guard let current = view.url, current.scheme == "https", current.host == Self.site.host,
              current.port == nil, current.path == "/ask" else { return false }
        guard let tiff = image.tiffRepresentation,
              let bitmap = NSBitmapImageRep(data: tiff),
              let png = bitmap.representation(using: .png, properties: [:]),
              png.count <= 20 * 1024 * 1024 else { return false }
        // Check the origin again INSIDE the evaluated function: navigation may
        // finish between clicking Add and WebKit evaluating the call.
        let result = try await view.callAsyncJavaScript("""
            if (location.origin !== origin || location.pathname !== '/ask' ||
                typeof window.unimateDesktopAttach !== 'function') return false;
            return await window.unimateDesktopAttach(png);
            """, arguments: ["origin": Self.site.absoluteString, "png": png.base64EncodedString()],
            in: nil, contentWorld: .page)
        return (result as? Bool) == true
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url, url.scheme == "https",
              url.user == nil, url.password == nil,
              url.port == nil || url.port == 443 else { decisionHandler(.cancel); return }
        let hosts = [Self.site.host!, "vercel.com", "accounts.google.com", "github.com"]
        if hosts.contains(url.host ?? "") {
            decisionHandler(.allow)
        } else {
            if navigationAction.navigationType == .linkActivated { NSWorkspace.shared.open(url) }
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if navigationAction.targetFrame == nil { webView.load(navigationAction.request) }
        return nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        reportLoadFailure(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        reportLoadFailure(error)
    }

    private func reportLoadFailure(_ error: Error) {
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        loaded = false
        onStatus?("Chat couldn’t load. Open chat again to retry, or use UniMate in your browser.")
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loaded = false
        onStatus?("Chat stopped unexpectedly. Hide and reopen chat to reload. Saved chats can be reopened; an unsent draft may need to be entered again.")
    }

    private func isUniMateFrame(_ frame: WKFrameInfo) -> Bool {
        frame.isMainFrame && frame.securityOrigin.protocol == "https" &&
            frame.securityOrigin.host == Self.site.host &&
            (frame.securityOrigin.port == 0 || frame.securityOrigin.port == 443)
    }

    // WKWebView cancels these actions silently on macOS unless its delegate
    // presents the dialogs. Only our own main frame can ask for either one.
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard isUniMateFrame(frame), let window = webView.window,
              window.attachedSheet == nil else { completionHandler(false); return }
        let alert = NSAlert()
        alert.messageText = "Confirm in UniMate"
        alert.informativeText = String(message.prefix(2000))
        alert.addButton(withTitle: "Cancel")
        alert.addButton(withTitle: "Continue")
        alert.beginSheetModal(for: window) { response in
            completionHandler(response == .alertSecondButtonReturn)
        }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard isUniMateFrame(frame), let window = webView.window,
              window.attachedSheet == nil else { completionHandler(nil); return }
        let picker = NSOpenPanel()
        picker.title = "Attach a screenshot to UniMate"
        picker.message = "Choose an image to review in your draft. Nothing is sent until you choose Send."
        picker.allowedContentTypes = [.png, .jpeg, .webP]
        picker.canChooseDirectories = false
        picker.canChooseFiles = true
        picker.allowsMultipleSelection = false
        picker.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? picker.urls : nil)
        }
    }
}
