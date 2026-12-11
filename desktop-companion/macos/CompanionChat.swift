import AppKit
import WebKit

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
        view.load(URLRequest(url: Self.site.appendingPathComponent("ask")))
    }

    func openAccount() {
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
              url.user == nil, url.password == nil else { decisionHandler(.cancel); return }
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
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        loaded = false
        onStatus?("Chat couldn’t load. Open chat again to retry, or use UniMate in your browser.")
    }
}
