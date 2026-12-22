import SwiftUI
import WebKit

struct GroceryCompareWebView: UIViewRepresentable {
    @ObservedObject var model: AppModel

    func makeUIView(context: Context) -> WKWebView {
        model.compareWebView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

struct StoreWebView: UIViewRepresentable {
    @ObservedObject var model: AppModel
    let session: StoreSession

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let handler = ScriptMessageProxy()
        handler.role = .store
        let webView = WebViewFactory.makeStoreWebView(handler: handler)
        webView.navigationDelegate = handler
        webView.uiDelegate = handler
        context.coordinator.handler = handler
        model.attachStoreWebView(webView, handler: handler)
        webView.load(URLRequest(url: session.url))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator {
        var handler: ScriptMessageProxy?
    }
}
