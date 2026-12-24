import SwiftUI
import UIKit
import WebKit

@main struct InsulaApp: App {
    private let host = Host()
    var body: some Scene {
        WindowGroup { WebScreen(host: host).ignoresSafeArea().onOpenURL { host.take($0) } }
    }
}

struct WebScreen: UIViewRepresentable {
    let host: Host
    func makeUIView(context: Context) -> WKWebView { host.web }
    func updateUIView(_ v: WKWebView, context: Context) {}
}

/// Shows the shared app from the bundle and connects it to files, sharing and printing.
final class Host: NSObject, WKURLSchemeHandler, WKScriptMessageHandler, WKNavigationDelegate, UIDocumentPickerDelegate {
    private(set) lazy var web: WKWebView = {
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(self, forURLScheme: "insula")
        c.userContentController.add(self, name: "insula")
        let w = WKWebView(frame: .zero, configuration: c)
        w.navigationDelegate = self
        w.scrollView.isScrollEnabled = false
        w.scrollView.contentInsetAdjustmentBehavior = .never
        w.isOpaque = false
        w.backgroundColor = UIColor(red: 0.051, green: 0.067, blue: 0.078, alpha: 1)
        w.load(URLRequest(url: URL(string: "insula://app/index.html")!))
        return w
    }()
    private let www = Bundle.main.resourceURL!.appendingPathComponent("src").standardizedFileURL
    private var ready = false, waiting: [URL] = [], opened: [String: Data] = [:], saving: (id: String, name: String)?

    // Everything is served from the app bundle; nothing goes online.
    func webView(_ v: WKWebView, start t: WKURLSchemeTask) {
        let u = t.request.url!, path = String(u.path.dropFirst())
        var data: Data?
        if path.hasPrefix("__open/") { data = opened.removeValue(forKey: String(path.dropFirst(7))) }
        else { let f = www.appendingPathComponent(path).standardizedFileURL; if f.path.hasPrefix(www.path + "/") { data = try? Data(contentsOf: f) } }
        let mime = ["html": "text/html", "js": "text/javascript", "css": "text/css", "woff2": "font/woff2"][u.pathExtension] ?? "application/octet-stream"
        t.didReceive(HTTPURLResponse(url: u, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": mime, "Content-Length": String(data?.count ?? 0)])!)
        t.didReceive(data ?? Data()); t.didFinish()
    }
    func webView(_ v: WKWebView, stop t: WKURLSchemeTask) {}
    func webView(_ v: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) { d(["insula", "blob", "about"].contains(a.request.url?.scheme ?? "") ? .allow : .cancel) }

    func take(_ u: URL) { waiting.append(u); if ready { flush() } }
    private func flush() {
        for u in waiting {
            let ok = u.startAccessingSecurityScopedResource(); defer { if ok { u.stopAccessingSecurityScopedResource() } }
            guard let d = try? Data(contentsOf: u) else { continue }
            let k = UUID().uuidString; opened[k] = d
            web.evaluateJavaScript("insulaOpen(\(quote(u.lastPathComponent)),\(quote("insula://app/__open/" + k)))")
        }
        waiting = []
    }
    private func quote(_ s: String) -> String { String(data: try! JSONSerialization.data(withJSONObject: s, options: .fragmentsAllowed), encoding: .utf8)! }
    private func reply(_ id: String, _ v: Bool) { web.evaluateJavaScript("insulaReply(\(quote(id)),\(v))") }
    private var top: UIViewController? { var c = web.window?.rootViewController; while let p = c?.presentedViewController { c = p }; return c }
    private func temp(_ m: [String: Any]) -> URL? {
        guard let n = m["name"] as? String, let s = m["data"] as? String, let d = Data(base64Encoded: s) else { return nil }
        let u = FileManager.default.temporaryDirectory.appendingPathComponent(n.replacingOccurrences(of: "/", with: "_"))
        do { try d.write(to: u, options: .atomic); return u } catch { return nil }
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let b = m.body as? [String: Any], let id = b["id"] as? String else { return }
        switch b["msg"] as? String {
        case "ready":
            ready = true; flush(); reply(id, true)
            if ProcessInfo.processInfo.environment["INSULA_GUIDE"] != nil { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.web.evaluateJavaScript("insulaMenu('guide')") } }
        case "save":
            guard let u = temp(b) else { reply(id, false); return }
            saving = (id, u.lastPathComponent)
            let p = UIDocumentPickerViewController(forExporting: [u], asCopy: true); p.delegate = self; top?.present(p, animated: true)
        case "share":
            guard let u = temp(b) else { reply(id, false); return }
            let s = UIActivityViewController(activityItems: [u], applicationActivities: nil); s.popoverPresentationController?.sourceView = web; s.popoverPresentationController?.sourceRect = CGRect(x: web.bounds.midX, y: 60, width: 1, height: 1); top?.present(s, animated: true); reply(id, true)
        case "print":
            if let s = b["data"] as? String, let d = Data(base64Encoded: s) { let p = UIPrintInteractionController.shared; p.printingItem = d; p.present(animated: true) }; reply(id, true)
        case "link": if let s = b["url"] as? String, let u = URL(string: s), ["http", "https", "mailto", "tel"].contains(u.scheme?.lowercased() ?? "") { UIApplication.shared.open(u) }; reply(id, true)
        default: reply(id, false)
        }
    }
    func documentPicker(_ c: UIDocumentPickerViewController, didPickDocumentsAt u: [URL]) { if let s = saving { saving = nil; reply(s.id, true) } }
    func documentPickerWasCancelled(_ c: UIDocumentPickerViewController) { if let s = saving { saving = nil; reply(s.id, false) } }
}
