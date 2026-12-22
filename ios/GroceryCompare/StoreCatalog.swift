import Foundation

enum StoreCatalog {
    static let groceryCompareURL = URL(string: "https://grocery-compare-xi-virid.vercel.app")!

    static let fillableStoreIDs: [String] = [
        "carrefour",
        "rami-levy",
        "shufersal",
        "victory",
        "hatzi-hinam",
        "mahsanei-hashuk",
    ]

    static let hebrewNames: [String: String] = [
        "carrefour": "קרפור",
        "rami-levy": "רמי לוי",
        "shufersal": "שופרסל",
        "victory": "ויקטורי",
        "hatzi-hinam": "חצי חינם",
        "mahsanei-hashuk": "מחסני השוק",
    ]

    static let homeURLs: [String: URL] = [
        "carrefour": URL(string: "https://www.carrefour.co.il/")!,
        "rami-levy": URL(string: "https://www.rami-levy.co.il/he/online/market")!,
        "shufersal": URL(string: "https://www.shufersal.co.il/online/he")!,
        "victory": URL(string: "https://www.victoryonline.co.il/")!,
        "hatzi-hinam": URL(string: "https://shop.hazi-hinam.co.il/")!,
        "mahsanei-hashuk": URL(string: "https://www.mck.co.il/")!,
    ]

    static func hebrewName(for storeID: String) -> String {
        hebrewNames[storeID] ?? storeID
    }

    static func storeID(forHost hostname: String) -> String? {
        let host = hostname.lowercased()
        let bare = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
        if bare == "carrefour.co.il" || bare.hasSuffix(".carrefour.co.il") { return "carrefour" }
        if bare == "rami-levy.co.il" || bare.hasSuffix(".rami-levy.co.il") { return "rami-levy" }
        if bare == "shufersal.co.il" || bare.hasSuffix(".shufersal.co.il") { return "shufersal" }
        if bare == "victoryonline.co.il" || bare.hasSuffix(".victoryonline.co.il") { return "victory" }
        if bare == "hazi-hinam.co.il" || bare.hasSuffix(".hazi-hinam.co.il") { return "hatzi-hinam" }
        if bare == "mck.co.il" || bare.hasSuffix(".mck.co.il") { return "mahsanei-hashuk" }
        return nil
    }

    static func isStoreURL(_ url: URL) -> Bool {
        guard let host = url.host else { return false }
        return storeID(forHost: host) != nil
    }

    static func isGroceryCompareURL(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased() else { return false }
        return host == "grocery-compare-xi-virid.vercel.app"
            || host == "localhost"
            || host == "127.0.0.1"
    }

    static func isFillURL(_ url: URL) -> Bool {
        guard isStoreURL(url) else { return false }
        if let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
           let token = components.queryItems?.first(where: { $0.name == "gc_fill" })?.value,
           !token.isEmpty {
            return true
        }
        if let fragment = url.fragment, fragment.hasPrefix("gc_fill=") {
            return true
        }
        return false
    }
}
