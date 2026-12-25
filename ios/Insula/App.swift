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
final class Host: NSObject, WKURLSchemeHandler, WKScriptMessageHandler, WKNavigationDelegate, UIDocumentPickerDelegate, UIPencilInteractionDelegate {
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
        let p = UIPencilInteraction(); p.delegate = self; w.addInteraction(p) // Apple Pencil: a double tap swaps pen and eraser
        return w
    }()
    private let www = Bundle.main.resourceURL!.appendingPathComponent("src").standardizedFileURL
    private var ready = false, waiting: [URL] = [], opened: [String: Data] = [:], asking: [String: URLSession] = [:], saving: (id: String, name: String)?, sheet: WKWebView?, sheetDone: (() -> Void)?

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

    func pencilInteractionDidTap(_ i: UIPencilInteraction) { web.evaluateJavaScript("insulaMenu('pentoggle')") }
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
            if ProcessInfo.processInfo.environment["INSULA_SELFTEST"] != nil { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.web.callAsyncJavaScript("return await insulaSelfTest()", arguments: [:], in: nil, in: .page) { r in if case .success(let v) = r { print("SELFTEST \(v)"); fflush(stdout) } } } }
        case "save":
            guard let u = temp(b) else { reply(id, false); return }
            saving = (id, u.lastPathComponent)
            let p = UIDocumentPickerViewController(forExporting: [u], asCopy: true); p.delegate = self; top?.present(p, animated: true)
        case "share":
            guard let u = temp(b) else { reply(id, false); return }
            let s = UIActivityViewController(activityItems: [u], applicationActivities: nil); s.popoverPresentationController?.sourceView = web; s.popoverPresentationController?.sourceRect = CGRect(x: web.bounds.midX, y: 60, width: 1, height: 1); top?.present(s, animated: true); reply(id, true)
        case "print":
            if let s = b["data"] as? String, let d = Data(base64Encoded: s) { let p = UIPrintInteractionController.shared; p.printingItem = d; p.present(animated: true) }; reply(id, true)
        // Ask Claude. The key stays in the keychain and is never handed back to the page. Requests can only go to Anthropic.
        case "keyHas": reply(id, Vault.read() != nil)
        case "keySave": let k = b["key"] as? String ?? ""; 
            if k.isEmpty { reply(id, Vault.clear()) } else if k.range(of: "^sk-ant-[A-Za-z0-9_-]{20,300}$", options: .regularExpression) == nil { reply(id, false) } else if Vault.save(k) { reply(id, true) } else { reply(id, "session") }
        case "ask":
            let told: (String, String) -> Void = { w, v in DispatchQueue.main.async { self.web.evaluateJavaScript("insulaAsk(\(self.quote(id)),\(self.quote(w)),\(self.quote(v)))") } }
            guard let k = Vault.read(), let s = b["body"] as? String else { told("fail", "no key"); return }
            var q = URLRequest(url: URL(string: "https://api.anthropic.com/v1/messages")!, timeoutInterval: 180); q.httpMethod = "POST"; q.httpBody = s.data(using: .utf8)
            q.setValue(k, forHTTPHeaderField: "x-api-key"); q.setValue("2023-06-01", forHTTPHeaderField: "anthropic-version"); q.setValue("application/json", forHTTPHeaderField: "content-type")
            let t = Talk(told) { [weak self] in DispatchQueue.main.async { self?.asking[id] = nil } }, u = URLSession(configuration: .ephemeral, delegate: t, delegateQueue: nil); asking[id] = u; u.dataTask(with: q).resume(); u.finishTasksAndInvalidate()
        case "askStop": if let o = b["of"] as? String { asking.removeValue(forKey: o)?.invalidateAndCancel() }; reply(id, true)
        case "grab": // a PDF from an address the person typed: secure addresses only, and only if it really is a PDF
            guard let s = b["url"] as? String, let u = URL(string: s), u.scheme?.lowercased() == "https" else { reply(id, "secure"); return }
            var q = URLRequest(url: u, timeoutInterval: 60); q.setValue("application/pdf,*/*;q=.5", forHTTPHeaderField: "Accept")
            URLSession(configuration: .ephemeral).dataTask(with: q) { d, r, _ in DispatchQueue.main.async {
                let c = (r as? HTTPURLResponse)?.statusCode ?? 0
                guard let d = d, c == 200 else { self.reply(id, c == 0 ? "offline" : c == 401 || c == 403 ? "private" : "missing"); return }
                guard d.prefix(1024).range(of: Data("%PDF".utf8)) != nil else { self.reply(id, "notpdf"); return }
                let k = UUID().uuidString; self.opened[k] = d; self.reply(id, "insula://app/__open/" + k)
            } }.resume()
        case "latest": // the version check, when the person asked for it
            var q = URLRequest(url: URL(string: "https://api.github.com/repos/jemishmayani/Insula-PDF/releases/latest")!, timeoutInterval: 15); q.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
            URLSession(configuration: .ephemeral).dataTask(with: q) { d, r, _ in DispatchQueue.main.async { if (r as? HTTPURLResponse)?.statusCode == 200, let d = d, let s = String(data: d, encoding: .utf8) { self.reply(id, s) } else { self.reply(id, nil) } } }.resume()
        case "pdf": makePdf(id, b)
        case "link": if let s = b["url"] as? String, let u = URL(string: s), ["http", "https", "mailto", "tel"].contains(u.scheme?.lowercased() ?? "") { UIApplication.shared.open(u) }; reply(id, true)
        default: reply(id, false)
        }
    }
    private func reply(_ id: String, _ v: String?) { web.evaluateJavaScript("insulaReply(\(quote(id)),\(v.map(quote) ?? "null"))") }
    /// Draws finished pages in a hidden view without scripts and saves them as a PDF.
    private func makePdf(_ id: String, _ m: [String: Any]) {
        guard let s = m["data"] as? String, let d = Data(base64Encoded: s), let html = String(data: d, encoding: .utf8), let w = m["w"] as? Double, let h = m["h"] as? Double else { reply(id, nil as String?); return }
        let c = WKWebViewConfiguration(); c.defaultWebpagePreferences.allowsContentJavaScript = false
        let v = WKWebView(frame: CGRect(x: -20000, y: 0, width: w * 4 / 3, height: h * 4 / 3), configuration: c); v.navigationDelegate = self; sheet = v; web.addSubview(v)
        sheetDone = { [weak self] in
            guard let self = self else { return }
            let r = UIPrintPageRenderer(); r.addPrintFormatter(v.viewPrintFormatter(), startingAtPageAt: 0)
            let page = CGRect(x: 0, y: 0, width: w, height: h), inner = page.insetBy(dx: (m["mx"] as? Double) ?? 0, dy: (m["my"] as? Double) ?? 0); r.setValue(page, forKey: "paperRect"); r.setValue(inner, forKey: "printableRect")
            let out = NSMutableData(); UIGraphicsBeginPDFContextToData(out, page, nil); r.prepare(forDrawingPages: NSRange(location: 0, length: r.numberOfPages))
            for i in 0..<r.numberOfPages { UIGraphicsBeginPDFPage(); r.drawPage(at: i, in: page) }
            UIGraphicsEndPDFContext(); v.removeFromSuperview(); self.sheet = nil
            if r.numberOfPages == 0 { self.reply(id, nil as String?); return }
            let k = UUID().uuidString; self.opened[k] = out as Data; self.reply(id, "insula://app/__open/" + k)
        }
        v.loadHTMLString(html, baseURL: nil)
    }
    func webView(_ v: WKWebView, didFinish n: WKNavigation!) { if v === sheet, let f = sheetDone { sheetDone = nil; DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { f() } } }
    func documentPicker(_ c: UIDocumentPickerViewController, didPickDocumentsAt u: [URL]) { if let s = saving { saving = nil; reply(s.id, true) } }
    func documentPickerWasCancelled(_ c: UIDocumentPickerViewController) { if let s = saving { saving = nil; reply(s.id, false) } }
}

/// Passes the pieces of Claude's answer on as they arrive.
final class Talk: NSObject, URLSessionDataDelegate {
    private let told: (String, String) -> Void, over: () -> Void
    init(_ t: @escaping (String, String) -> Void, _ o: @escaping () -> Void) { told = t; over = o }
    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive r: URLResponse, completionHandler h: @escaping (URLSession.ResponseDisposition) -> Void) { told("head", String((r as? HTTPURLResponse)?.statusCode ?? 0)); h(.allow) }
    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive d: Data) { told("data", d.base64EncodedString()) }
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest q: URLRequest, completionHandler h: @escaping (URLRequest?) -> Void) { h(nil) }
    func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError e: Error?) { if let e = e { told("fail", e.localizedDescription) } else { told("end", "") }; over() }
}

/// The person's Anthropic key, in the keychain of this device only.
enum Vault {
    private static let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.insula.pdf.claude", kSecAttrAccount as String: "key"]
    private static var held: String? // only when the keychain refuses: kept until the app closes
    static func read() -> String? { if let h = held { return h }; var g = q; g[kSecReturnData as String] = true; var o: CFTypeRef?; return SecItemCopyMatching(g as CFDictionary, &o) == errSecSuccess ? (o as? Data).flatMap { String(data: $0, encoding: .utf8) } : nil }
    static func save(_ k: String) -> Bool { _ = clear(); var a = q; a[kSecValueData as String] = Data(k.utf8); a[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly; let ok = SecItemAdd(a as CFDictionary, nil) == errSecSuccess; held = ok ? nil : k; return ok }
    static func clear() -> Bool { let had = held != nil; held = nil; let s = SecItemDelete(q as CFDictionary); return had || s == errSecSuccess || s == errSecItemNotFound }
}
