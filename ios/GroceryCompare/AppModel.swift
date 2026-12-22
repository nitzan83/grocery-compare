import Combine
import Foundation
import WebKit

@MainActor
final class AppModel: ObservableObject {
    @Published var storeSession: StoreSession?
    @Published var fillProgress = FillProgress()
    @Published var compareLoadError: String?

    let compareWebView: WKWebView
    private let compareHandler: ScriptMessageProxy
    private var storeWebView: WKWebView?
    private var storeHandler: ScriptMessageProxy?
    private var didStartFill = false

    init() {
        let handler = ScriptMessageProxy()
        self.compareHandler = handler
        self.compareWebView = WebViewFactory.makeCompareWebView(handler: handler)
        handler.owner = self
        compareWebView.navigationDelegate = handler
        compareWebView.uiDelegate = handler
        compareWebView.load(URLRequest(url: StoreCatalog.groceryCompareURL))
    }

    func openStore(url: URL, job: FillJob? = nil) {
        let storeID = job?.storeID
            ?? StoreCatalog.storeID(forHost: url.host ?? "")
            ?? "store"
        fillProgress = FillProgress(
            total: job?.items.count ?? 0,
            currentName: job?.items.first?.name ?? "",
            running: job != nil,
            banner: job == nil ? StoreCatalog.hebrewName(for: storeID) : "ממלא עגלה..."
        )
        didStartFill = false
        storeSession = StoreSession(url: url, storeID: storeID, job: job)
    }

    func openFill(url: URL, storeID: String?, items: [FillItem]) {
        if let parsed = FillPayloadParser.parse(url: url) {
            openStore(url: url, job: parsed)
            return
        }
        if let storeID, let job = FillPayloadParser.job(storeID: storeID, items: items, sourceURL: url) {
            openStore(url: url, job: job)
            return
        }
        openStore(url: url, job: nil)
    }

    func openStoreHome(_ storeID: String) {
        guard let url = StoreCatalog.homeURLs[storeID] else { return }
        openStore(url: url, job: nil)
    }

    func closeStoreSession() {
        evaluateStore("window.__gcFiller && window.__gcFiller.cancel && window.__gcFiller.cancel()")
        storeSession = nil
        storeWebView = nil
        storeHandler = nil
        didStartFill = false
        fillProgress = FillProgress()
    }

    func attachStoreWebView(_ webView: WKWebView, handler: ScriptMessageProxy) {
        storeWebView = webView
        storeHandler = handler
        handler.owner = self
    }

    func handleAppMessage(_ body: Any) {
        guard let payload = body as? [String: Any], let type = payload["type"] as? String else { return }
        switch type {
        case "startFill":
            let urlString = payload["url"] as? String ?? ""
            guard let url = URL(string: urlString) else { return }
            let storeID = payload["storeId"] as? String
            let items = FillPayloadParser.items(from: payload["items"])
            openFill(url: url, storeID: storeID, items: items)
        case "openStore":
            let urlString = payload["url"] as? String ?? ""
            guard let url = URL(string: urlString) else { return }
            if let job = FillPayloadParser.parse(url: url) {
                openStore(url: url, job: job)
            } else {
                openStore(url: url, job: nil)
            }
        default:
            break
        }
    }

    func handleProgressMessage(_ body: Any) {
        guard let payload = body as? [String: Any] else { return }
        var next = fillProgress
        next.doneCount = intValue(payload["doneCount"]) ?? next.doneCount
        next.current = intValue(payload["current"]) ?? next.current
        next.total = intValue(payload["total"]) ?? next.total
        next.added = intValue(payload["added"]) ?? next.added
        next.skipped = intValue(payload["skipped"]) ?? next.skipped
        next.currentName = stringValue(payload["currentName"]) ?? next.currentName
        next.banner = stringValue(payload["banner"]) ?? next.banner
        next.message = stringValue(payload["message"]) ?? next.message
        next.pauseMessage = stringValue(payload["pauseMessage"]) ?? next.pauseMessage
        next.paused = boolValue(payload["paused"]) ?? next.paused
        next.cancelled = boolValue(payload["cancelled"]) ?? next.cancelled
        next.running = boolValue(payload["running"]) ?? next.running
        let type = stringValue(payload["type"]) ?? "progress"
        if type == "pause" {
            next.paused = true
        }
        if type == "done" {
            next.finished = true
            next.running = false
            next.paused = false
            if let message = stringValue(payload["message"]), !message.isEmpty {
                next.banner = message
            }
        }
        fillProgress = next
    }

    func pauseFill() {
        evaluateStore("window.__gcFiller && window.__gcFiller.pause && window.__gcFiller.pause()")
        fillProgress.paused = true
    }

    func resumeFill() {
        evaluateStore("window.__gcFiller && window.__gcFiller.resume && window.__gcFiller.resume()")
        fillProgress.paused = false
        fillProgress.pauseMessage = ""
    }

    func stopFill() {
        evaluateStore("window.__gcFiller && window.__gcFiller.cancel && window.__gcFiller.cancel()")
        fillProgress.cancelled = true
        fillProgress.running = false
        fillProgress.paused = false
        fillProgress.finished = true
        fillProgress.banner = "המילוי בוטל"
    }

    func startFillIfNeeded() {
        guard !didStartFill, let session = storeSession, let job = session.job else { return }
        didStartFill = true
        guard let data = try? JSONSerialization.data(withJSONObject: [
            "storeId": job.storeID,
            "items": job.items.map { ["barcode": $0.barcode, "name": $0.name, "qty": $0.qty] },
            "timestamp": job.timestamp,
        ]), let json = String(data: data, encoding: .utf8) else {
            return
        }
        evaluateStore("window.__gcFiller && window.__gcFiller.runJob && window.__gcFiller.runJob(\(json))")
    }

    private func evaluateStore(_ script: String) {
        storeWebView?.evaluateJavaScript(script, completionHandler: nil)
    }

    private func intValue(_ raw: Any?) -> Int? {
        if let value = raw as? Int { return value }
        if let value = raw as? Double { return Int(value) }
        if let value = raw as? String { return Int(value) }
        return nil
    }

    private func stringValue(_ raw: Any?) -> String? {
        raw as? String
    }

    private func boolValue(_ raw: Any?) -> Bool? {
        if let value = raw as? Bool { return value }
        if let value = raw as? Int { return value != 0 }
        return nil
    }
}

final class ScriptMessageProxy: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    weak var owner: AppModel?
    var role: Role = .compare

    enum Role {
        case compare
        case store
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        Task { @MainActor in
            guard let owner else { return }
            if message.name == "gcApp" {
                owner.handleAppMessage(message.body)
            } else if message.name == "gcProgress" {
                owner.handleProgressMessage(message.body)
            }
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }

        if role == .compare {
            if StoreCatalog.isFillURL(url) || StoreCatalog.isStoreURL(url) {
                Task { @MainActor in
                    if let job = FillPayloadParser.parse(url: url) {
                        self.owner?.openStore(url: url, job: job)
                    } else {
                        self.owner?.openStore(url: url, job: nil)
                    }
                }
                decisionHandler(.cancel)
                return
            }
            if let scheme = url.scheme?.lowercased(), scheme != "http", scheme != "https", scheme != "about" {
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
            return
        }

        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Task { @MainActor in
            if self.role == .compare {
                self.owner?.compareLoadError = nil
                return
            }
            self.owner?.startFillIfNeeded()
        }
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url {
            if role == .compare, StoreCatalog.isStoreURL(url) || StoreCatalog.isFillURL(url) {
                Task { @MainActor in
                    if let job = FillPayloadParser.parse(url: url) {
                        self.owner?.openStore(url: url, job: job)
                    } else {
                        self.owner?.openStore(url: url, job: nil)
                    }
                }
            } else {
                webView.load(URLRequest(url: url))
            }
        }
        return nil
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        Task { @MainActor in
            if self.role == .compare {
                self.owner?.compareLoadError = Self.visibleLoadError(error)
            }
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        Task { @MainActor in
            if self.role == .compare {
                self.owner?.compareLoadError = Self.visibleLoadError(error)
            }
        }
    }

    private static func visibleLoadError(_ error: Error) -> String? {
        let nsError = error as NSError
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled {
            return nil
        }
        return error.localizedDescription
    }
}

enum WebViewFactory {
    static func makeCompareWebView(handler: ScriptMessageProxy) -> WKWebView {
        handler.role = .compare
        let controller = WKUserContentController()
        controller.add(handler, name: "gcApp")
        let source = BundledScript.load("bridge")
        if !source.isEmpty {
            let script = WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            controller.addUserScript(script)
        }
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.userContentController = controller
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.allowsInlineMediaPlayback = true
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .automatic
        return webView
    }

    static func makeStoreWebView(handler: ScriptMessageProxy) -> WKWebView {
        handler.role = .store
        let controller = WKUserContentController()
        controller.add(handler, name: "gcProgress")
        let source = BundledScript.load("cart-filler")
        if !source.isEmpty {
            let script = WKUserScript(source: source, injectionTime: .atDocumentEnd, forMainFrameOnly: false)
            controller.addUserScript(script)
        }
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.userContentController = controller
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.allowsInlineMediaPlayback = true
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .automatic
        return webView
    }
}
