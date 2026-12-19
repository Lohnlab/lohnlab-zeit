import AppKit
import Foundation

struct ResolvedApp: Sendable {
    var bundleId: String
    var name: String
    var category: AppCategory
}

enum AppCategory: String, CaseIterable, Identifiable, Sendable {
    case productivity
    case communication
    case development
    case browser
    case media
    case system
    case other

    var id: String { rawValue }

    var label: String {
        switch self {
        case .productivity: return "Produktivität"
        case .communication: return "Kommunikation"
        case .development: return "Entwicklung"
        case .browser: return "Browser"
        case .media: return "Medien"
        case .system: return "System"
        case .other: return "Sonstiges"
        }
    }
}

enum FileKindBadge: String, Sendable {
    case spreadsheet
    case pdf
    case document
    case presentation
    case image
    case code

    var label: String {
        switch self {
        case .spreadsheet: return "Tabelle"
        case .pdf: return "PDF"
        case .document: return "Dokument"
        case .presentation: return "Präsentation"
        case .image: return "Bild"
        case .code: return "Code"
        }
    }

    static func from(title: String) -> FileKindBadge? {
        ActivityPresentation.badge(forTitle: title)
    }
}

@MainActor
@Observable
final class FaviconStore {
    static let shared = FaviconStore()
    private(set) var images: [String: NSImage] = [:]
    private var inflight: Set<String> = []

    func image(for urlString: String?) -> NSImage? {
        guard let urlString, let host = URL(string: urlString)?.host?.lowercased(), !host.isEmpty else { return nil }
        if let cached = images[host] { return cached }
        let apex = ActivityContextExtractor.apexHost(host)
        if apex != host, let cached = images[apex] {
            images[host] = cached
            return cached
        }
        guard !inflight.contains(host) else { return nil }
        inflight.insert(host)
        Task { await load(host: host, apex: apex) }
        return nil
    }

    private func load(host: String, apex: String) async {
        defer { inflight.remove(host) }
        let domains = host == apex ? [host] : [host, apex]
        var candidates: [URL] = []
        for domain in domains {
            if let g = URL(string: "https://www.google.com/s2/favicons?domain=\(domain)&sz=128") {
                candidates.append(g)
            }
            if let ddg = URL(string: "https://icons.duckduckgo.com/ip3/\(domain).ico") {
                candidates.append(ddg)
            }
            if let ico = URL(string: "https://\(domain)/favicon.ico") {
                candidates.append(ico)
            }
        }
        for url in candidates {
            do {
                let (data, response) = try await URLSession.shared.data(from: url)
                guard let http = response as? HTTPURLResponse, (200 ... 299).contains(http.statusCode),
                      let image = NSImage(data: data), image.size.width >= 8
                else { continue }
                images[host] = image
                if apex != host { images[apex] = image }
                return
            } catch {
                continue
            }
        }
    }
}

@MainActor
enum AppDisplay {
    private static var nameCache: [String: String] = [:]
    private static var iconCache: [String: NSImage] = [:]
    private static var categoryCache: [String: AppCategory] = [:]

    static func resolve(
        bundleId: String,
        storedName: String? = nil,
        isBrowserHint: Bool = false
    ) -> ResolvedApp {
        let name = displayName(bundleId: bundleId, storedName: storedName)
        let category = category(for: bundleId, isBrowser: isBrowserHint || ActivityDefaults.browserBundleIds.contains(bundleId))
        return ResolvedApp(bundleId: bundleId, name: name, category: category)
    }

    static func displayName(bundleId: String, storedName: String? = nil) -> String {
        if let storedName, !storedName.isEmpty { return storedName }
        if let cached = nameCache[bundleId] { return cached }

        if let live = NSRunningApplication.runningApplications(withBundleIdentifier: bundleId).first?.localizedName,
           !live.isEmpty
        {
            nameCache[bundleId] = live
            return live
        }

        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId) {
            let bundle = Bundle(url: url)
            let info = bundle?.localizedInfoDictionary ?? bundle?.infoDictionary
            let fromPlist = (info?["CFBundleDisplayName"] as? String)
                ?? (info?["CFBundleName"] as? String)
            let fallback = url.deletingPathExtension().lastPathComponent
            let name = (fromPlist?.isEmpty == false ? fromPlist! : fallback)
            nameCache[bundleId] = name
            return name
        }

        nameCache[bundleId] = bundleId
        return bundleId
    }

    static func icon(forBundleId bundleId: String, size: CGFloat = 32) -> NSImage {
        if let cached = iconCache[bundleId] {
            return resized(cached, size: size)
        }
        let raw: NSImage
        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId) {
            raw = NSWorkspace.shared.icon(forFile: url.path)
        } else if let app = NSRunningApplication.runningApplications(withBundleIdentifier: bundleId).first,
                  let url = app.bundleURL
        {
            raw = NSWorkspace.shared.icon(forFile: url.path)
        } else {
            raw = NSImage(named: NSImage.applicationIconName) ?? NSImage(size: NSSize(width: size, height: size))
        }
        iconCache[bundleId] = raw
        return resized(raw, size: size)
    }

    static func category(for bundleId: String, isBrowser: Bool) -> AppCategory {
        if let cached = categoryCache[bundleId] { return cached }
        if isBrowser {
            categoryCache[bundleId] = .browser
            return .browser
        }
        if bundleId.hasPrefix("com.apple.") {
            let systemish = ["finder", "systempreferences", "systemsettings", "dock", "loginwindow", "ScreenSaver"]
            if systemish.contains(where: { bundleId.lowercased().contains($0.lowercased()) }) {
                categoryCache[bundleId] = .system
                return .system
            }
        }
        var resolved: AppCategory = .other
        if let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundleId),
           let bundle = Bundle(url: url),
           let cat = bundle.object(forInfoDictionaryKey: "LSApplicationCategoryType") as? String
        {
            resolved = mapLSCategory(cat)
        }
        categoryCache[bundleId] = resolved
        return resolved
    }

    static func subtitle(appName: String, title: String, url: String? = nil, bundleId: String = "") -> String? {
        ActivityPresentation.humanSubtitle(appName: appName, title: title, url: url, bundleId: bundleId)
    }

    static func favicon(for urlString: String?) -> NSImage? {
        FaviconStore.shared.image(for: urlString)
    }

    private static func mapLSCategory(_ raw: String) -> AppCategory {
        let c = raw.lowercased()
        if c.contains("developer") { return .development }
        if c.contains("social") || c.contains("communication") { return .communication }
        if c.contains("productivity") || c.contains("business") || c.contains("education") || c.contains("utilities") {
            return .productivity
        }
        if c.contains("music") || c.contains("entertainment") || c.contains("video") || c.contains("graphics") {
            return .media
        }
        if c.contains("browser") { return .browser }
        return .other
    }

    private static func resized(_ image: NSImage, size: CGFloat) -> NSImage {
        let target = NSSize(width: size, height: size)
        let out = NSImage(size: target)
        out.lockFocus()
        NSGraphicsContext.current?.imageInterpolation = .high
        image.draw(in: NSRect(origin: .zero, size: target), from: .zero, operation: .copy, fraction: 1)
        out.unlockFocus()
        return out
    }
}

enum TimeFormat {
    static func clock(_ date: Date) -> String {
        date.formatted(Date.FormatStyle(date: .omitted, time: .shortened).locale(.current))
    }

    static func duration(_ seconds: TimeInterval) -> String {
        let total = max(0, Int(seconds.rounded()))
        let h = total / 3600
        let m = (total % 3600) / 60
        let s = total % 60
        if h > 0 {
            return String(format: "%d:%02d:%02d", h, m, s)
        }
        return String(format: "%d:%02d", m, s)
    }

    static func minutesLabel(_ seconds: TimeInterval) -> String {
        let m = max(1, Int((seconds / 60).rounded()))
        return "\(m) Min"
    }

    static func elapsed(since: Date, now: Date = Date()) -> String {
        "Aktuell \(duration(now.timeIntervalSince(since)))"
    }
}
