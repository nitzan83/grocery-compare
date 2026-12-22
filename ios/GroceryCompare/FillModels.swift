import Foundation

struct FillItem: Hashable, Codable {
    var barcode: String
    var name: String
    var qty: Int
}

struct FillJob: Hashable, Identifiable {
    var id: String { "\(storeID)-\(timestamp)-\(items.count)" }
    var storeID: String
    var items: [FillItem]
    var sourceURL: URL
    var timestamp: Int
}

struct StoreSession: Identifiable, Hashable {
    var id: String { url.absoluteString + (job?.storeID ?? "browse") }
    var url: URL
    var storeID: String
    var job: FillJob?
}

struct FillProgress: Equatable {
    var doneCount: Int = 0
    var current: Int = 0
    var total: Int = 0
    var currentName: String = ""
    var added: Int = 0
    var skipped: Int = 0
    var paused: Bool = false
    var cancelled: Bool = false
    var running: Bool = false
    var finished: Bool = false
    var banner: String = "ממלא עגלה..."
    var pauseMessage: String = ""
    var message: String = ""

    var hudTitle: String {
        if finished {
            return cancelled ? "המילוי בוטל" : "העגלה מלאה — המשך לתשלום באתר החנות"
        }
        if paused, !pauseMessage.isEmpty {
            return pauseMessage
        }
        if !banner.isEmpty {
            return banner
        }
        let name = currentName.isEmpty ? "" : " · \(currentName)"
        if total > 0 {
            return "ממלא עגלה: \(max(current, doneCount))/\(total)\(name)"
        }
        return "ממלא עגלה..."
    }
}

enum FillPayloadParser {
    static func parse(url: URL) -> FillJob? {
        if let token = queryToken(from: url), let job = decode(token: token, sourceURL: url) {
            return job
        }
        if let fragment = url.fragment, fragment.hasPrefix("gc_fill=") {
            let token = String(fragment.dropFirst("gc_fill=".count)).split(separator: "&").first.map(String.init) ?? ""
            return decode(token: token, sourceURL: url)
        }
        return nil
    }

    static func job(storeID: String, items: [FillItem], sourceURL: URL) -> FillJob? {
        guard StoreCatalog.fillableStoreIDs.contains(storeID) else { return nil }
        let cleaned = sanitize(items)
        guard !cleaned.isEmpty else { return nil }
        return FillJob(
            storeID: storeID,
            items: cleaned,
            sourceURL: sourceURL,
            timestamp: Int(Date().timeIntervalSince1970 * 1000)
        )
    }

    static func items(from raw: Any?) -> [FillItem] {
        guard let array = raw as? [[String: Any]] else { return [] }
        return sanitize(array.compactMap { row in
            guard let barcode = row["barcode"] as? String else { return nil }
            let name = (row["name"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
            let qtyValue = row["qty"]
            let qty: Int
            if let number = qtyValue as? Int {
                qty = number
            } else if let number = qtyValue as? Double {
                qty = Int(number)
            } else if let text = qtyValue as? String, let number = Int(text) {
                qty = number
            } else {
                qty = 1
            }
            return FillItem(
                barcode: barcode,
                name: (name?.isEmpty == false ? name! : barcode),
                qty: qty
            )
        })
    }

    private static func queryToken(from url: URL) -> String? {
        URLComponents(url: url, resolvingAgainstBaseURL: false)?
            .queryItems?
            .first(where: { $0.name == "gc_fill" })?
            .value
    }

    private static func decode(token: String, sourceURL: URL) -> FillJob? {
        guard let data = decodeBase64URL(token),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let storeID = object["storeId"] as? String,
              StoreCatalog.fillableStoreIDs.contains(storeID)
        else {
            return nil
        }
        let items = items(from: object["items"])
        guard !items.isEmpty else { return nil }
        return FillJob(
            storeID: storeID,
            items: items,
            sourceURL: sourceURL,
            timestamp: Int(Date().timeIntervalSince1970 * 1000)
        )
    }

    private static func decodeBase64URL(_ encoded: String) -> Data? {
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-")
        guard !encoded.isEmpty, encoded.unicodeScalars.allSatisfy({ allowed.contains($0) }) else {
            return nil
        }
        var base64 = encoded.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        let pad = (4 - (base64.count % 4)) % 4
        if pad > 0 {
            base64 += String(repeating: "=", count: pad)
        }
        return Data(base64Encoded: base64)
    }

    private static func sanitize(_ items: [FillItem]) -> [FillItem] {
        guard !items.isEmpty, items.count <= 80 else { return [] }
        var cleaned: [FillItem] = []
        for item in items {
            let barcode = item.barcode.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !barcode.isEmpty else { return [] }
            let qty = min(99, max(1, item.qty))
            let name = item.name.trimmingCharacters(in: .whitespacesAndNewlines)
            cleaned.append(
                FillItem(
                    barcode: String(barcode.prefix(64)),
                    name: String((name.isEmpty ? barcode : name).prefix(200)),
                    qty: qty
                )
            )
        }
        return cleaned
    }
}

enum BundledScript {
    static func load(_ name: String) -> String {
        let bundles = [Bundle.main]
        for bundle in bundles {
            if let url = bundle.url(forResource: name, withExtension: "js"),
               let source = try? String(contentsOf: url, encoding: .utf8) {
                return source
            }
        }
        return ""
    }
}
