import Foundation

enum ActivityContextKind: String, Sendable {
    case editorProject
    case mailMailbox
    case mailCompose
    case browserSite
    case chat
    case finder
    case generic
}

struct ActivityContext: Equatable, Sendable {
    var kind: ActivityContextKind
    /// Stable merge key, e.g. `cursor:lohnlab-zeit`, `web:claude.ai`, `outlook:mailbox:lr@…`
    var contextKey: String
    /// Short label for UI under the app name
    var displayLabel: String
    /// Title stored/synced for KI (human-readable, not raw .plan.md paths)
    var storageTitle: String
}

enum ActivityContextExtractor {
    private static let editorBundleIds: Set<String> = [
        "com.todesktop.230313mzl4w4u92",
        "com.microsoft.VSCode",
        "com.microsoft.VSCodeInsiders",
        "com.exafunction.windsurf",
        "com.apple.dt.Xcode",
    ]

    private static let outlookBundleIds: Set<String> = [
        "com.microsoft.Outlook",
        "com.microsoft.Outlook.CalendarWidget",
    ]

    private static let siteLabels: [String: String] = [
        "claude.ai": "Claude",
        "chatgpt.com": "ChatGPT",
        "chat.openai.com": "ChatGPT",
        "gemini.google.com": "Gemini",
        "github.com": "GitHub",
        "gitlab.com": "GitLab",
        "render.com": "Render",
        "cockpit.lohnlab.de": "LohnLab Cockpit",
        "verwaltung.lohnkonzepte.de": "Lohnkonzepte Verwaltung",
        "verwaltung.lohnlab.de": "LohnLab Verwaltung",
        "esign.lohnlab.de": "LohnLab eSign",
        "app.cleverlunch.de": "CleverLunch",
        "outlook.office.com": "Outlook Web",
        "outlook.office365.com": "Outlook Web",
        "teams.microsoft.com": "Microsoft Teams",
        "app.slack.com": "Slack",
        "linear.app": "Linear",
        "notion.so": "Notion",
        "figma.com": "Figma",
    ]

    static func extract(
        bundleId: String,
        appName: String,
        title: String,
        url: String?,
        composeTo: String? = nil,
        composeSubject: String? = nil,
        readingSubject: String? = nil,
        readingFrom: String? = nil
    ) -> ActivityContext {
        let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)

        if outlookBundleIds.contains(bundleId) || bundleId.lowercased().contains("outlook") {
            return outlookContext(
                title: trimmedTitle,
                appName: appName,
                bundleId: bundleId,
                composeTo: composeTo,
                composeSubject: composeSubject,
                readingSubject: readingSubject,
                readingFrom: readingFrom
            )
        }

        if ActivityDefaults.browserBundleIds.contains(bundleId) {
            return browserContext(title: trimmedTitle, url: url, bundleId: bundleId, appName: appName)
        }

        if editorBundleIds.contains(bundleId) || isLikelyEditor(bundleId: bundleId, appName: appName) {
            return editorContext(title: trimmedTitle, bundleId: bundleId, appName: appName)
        }

        if bundleId == "com.apple.finder" {
            let label = trimmedTitle.isEmpty || trimmedTitle == appName ? "Finder" : trimmedTitle
            return ActivityContext(
                kind: .finder,
                contextKey: "finder:\(label.lowercased())",
                displayLabel: label,
                storageTitle: label
            )
        }

        if bundleId.contains("teams") || bundleId.contains("slack") {
            return chatContext(title: trimmedTitle, bundleId: bundleId, appName: appName)
        }

        let label = trimmedTitle.isEmpty || trimmedTitle.caseInsensitiveCompare(appName) == .orderedSame
            ? appName
            : trimmedTitle
        return ActivityContext(
            kind: .generic,
            contextKey: "app:\(bundleId)",
            displayLabel: label == appName ? "" : String(label.prefix(72)),
            storageTitle: truncateTitle(trimmedTitle.isEmpty ? appName : trimmedTitle)
        )
    }

    // MARK: - Editor / Cursor

    private static func editorContext(title: String, bundleId: String, appName: String) -> ActivityContext {
        let project = editorProject(from: title)
        if let project, !project.isEmpty {
            let pretty = friendlyProjectName(project)
            return ActivityContext(
                kind: .editorProject,
                contextKey: "editor:\(bundleId):\(project.lowercased())",
                displayLabel: pretty,
                storageTitle: pretty
            )
        }
        return ActivityContext(
            kind: .generic,
            contextKey: "editor:\(bundleId)",
            displayLabel: "",
            storageTitle: appName
        )
    }

    /// `file — workspace` → workspace; bare slug title → itself.
    static func editorProject(from title: String) -> String? {
        let t = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return nil }

        let separators = [" — ", " – ", " - "]
        for sep in separators {
            if let range = t.range(of: sep) {
                let right = String(t[range.upperBound...]).trimmingCharacters(in: .whitespaces)
                if isWorkspaceSlug(right) { return right }
            }
        }

        if isWorkspaceSlug(t) { return t }
        return nil
    }

    private static func isWorkspaceSlug(_ s: String) -> Bool {
        let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (2 ... 64).contains(t.count) else { return false }
        if t.contains("/") || t.contains("\\") { return false }
        if t.contains("@") { return false }
        // file names with extensions are not projects
        let lower = t.lowercased()
        let fileExts = [".md", ".swift", ".ts", ".tsx", ".js", ".json", ".yml", ".yaml", ".txt", ".pdf"]
        if fileExts.contains(where: { lower.hasSuffix($0) }) { return false }
        if lower.hasPrefix("http") { return false }
        return true
    }

    private static func friendlyProjectName(_ slug: String) -> String {
        slug
            .replacingOccurrences(of: "-", with: " ")
            .replacingOccurrences(of: "_", with: " ")
    }

    private static func isLikelyEditor(bundleId: String, appName: String) -> Bool {
        let a = appName.lowercased()
        if a.contains("code") || a.contains("cursor") || a.contains("grok build") { return true }
        if bundleId.contains("todesktop") || bundleId.contains("vscode") { return true }
        return false
    }

    // MARK: - Outlook

    private static func outlookContext(
        title: String,
        appName: String,
        bundleId: String,
        composeTo: String?,
        composeSubject: String?,
        readingSubject: String?,
        readingFrom: String?
    ) -> ActivityContext {
        if let to = composeTo?.trimmingCharacters(in: .whitespacesAndNewlines), !to.isEmpty {
            let subject = composeSubject?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let label = subject.isEmpty ? "Entwurf an \(to)" : "Entwurf an \(to): \(subject)"
            return ActivityContext(
                kind: .mailCompose,
                contextKey: "outlook:compose:\(to.lowercased())",
                displayLabel: String(label.prefix(72)),
                storageTitle: String(label.prefix(200))
            )
        }

        if let subject = readingSubject?.trimmingCharacters(in: .whitespacesAndNewlines), !subject.isEmpty {
            let from = readingFrom?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let label = from.isEmpty ? subject : "\(subject) (\(from))"
            let keySubject = subject.lowercased()
                .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            return ActivityContext(
                kind: .mailMailbox,
                contextKey: "outlook:mail:\(String(keySubject.prefix(80)))",
                displayLabel: String(label.prefix(72)),
                storageTitle: String(label.prefix(200))
            )
        }

        // "Posteingang • person@example.com"
        let parts = title.split(separator: "•", maxSplits: 1, omittingEmptySubsequences: true)
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        if parts.count == 2, parts[1].contains("@") {
            let folder = parts[0]
            let mailbox = parts[1]
            let label = "\(folder) (\(mailbox))"
            return ActivityContext(
                kind: .mailMailbox,
                contextKey: "outlook:mailbox:\(mailbox.lowercased()):\(folder.lowercased())",
                displayLabel: label,
                storageTitle: label
            )
        }

        if title.lowercased().contains("durchsucht") {
            return ActivityContext(
                kind: .mailMailbox,
                contextKey: "outlook:search:\(title.lowercased())",
                displayLabel: title,
                storageTitle: title
            )
        }

        return ActivityContext(
            kind: .mailMailbox,
            contextKey: "outlook:\(bundleId)",
            displayLabel: title.isEmpty ? "" : title,
            storageTitle: title.isEmpty ? appName : title
        )
    }

    // MARK: - Browser

    private static func browserContext(title: String, url: String?, bundleId: String, appName: String) -> ActivityContext {
        guard let urlString = url, let parsed = URL(string: urlString), let host = parsed.host?.lowercased() else {
            let label = title.isEmpty ? appName : String(title.prefix(72))
            return ActivityContext(
                kind: .browserSite,
                contextKey: "web:\(bundleId):unknown",
                displayLabel: label == appName ? "" : label,
                storageTitle: truncateTitle(title.isEmpty ? appName : title)
            )
        }

        if let cockpit = cockpitCustomer(from: parsed) {
            let label = "Cockpit: \(cockpit.label)"
            return ActivityContext(
                kind: .browserSite,
                contextKey: "web:cockpit:\(cockpit.key)",
                displayLabel: label,
                storageTitle: label
            )
        }

        if let lk = verwaltungCustomer(from: parsed, hostHint: "lohnkonzepte") {
            let label = "Verwaltung: \(lk.label)"
            return ActivityContext(
                kind: .browserSite,
                contextKey: "web:lk-verwaltung:\(lk.key)",
                displayLabel: label,
                storageTitle: label
            )
        }

        if let cl = cleverlunchContext(from: parsed) {
            return ActivityContext(
                kind: .browserSite,
                contextKey: "web:cleverlunch:\(cl.key)",
                displayLabel: cl.label,
                storageTitle: cl.label
            )
        }

        let apex = apexHost(host)
        let tab = stripBrowserSuffix(title)
        let site = siteLabel(host: host, apex: apex, tabTitle: tab)
        let page = pageTitleHint(tabTitle: tab, brand: site)
        let storage = page.map { "\(site): \(String($0.prefix(80)))" } ?? site
        return ActivityContext(
            kind: .browserSite,
            contextKey: "web:\(apex)",
            displayLabel: site,
            storageTitle: truncateTitle(storage)
        )
    }

    /// Prefer tab brand ("… | HubSpot"), then known map, then pretty domain token (hubspot.com → Hubspot).
    private static func siteLabel(host: String, apex: String, tabTitle: String) -> String {
        let token = brandToken(fromApex: apex)
        if let fromTab = brandFromTabTitle(tabTitle, hostBrand: token) {
            return fromTab
        }
        if let mapped = mappedSiteLabel(host: host, apex: apex) {
            return mapped
        }
        return prettyBrand(token)
    }

    private static func mappedSiteLabel(host: String, apex: String) -> String? {
        if let exact = siteLabels[host] { return exact }
        if let exact = siteLabels[apex] { return exact }
        for (key, value) in siteLabels where host == key || host.hasSuffix(".\(key)") || apex == key || apex.hasSuffix(".\(key)") {
            return value
        }
        let h = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
        return siteLabels[h]
    }

    private static let multiPartTLDs: Set<String> = [
        "co.uk", "org.uk", "ac.uk", "com.au", "net.au", "co.nz", "co.jp", "com.br", "co.in",
    ]

    static func apexHost(_ host: String) -> String {
        var h = host.lowercased()
        if h.hasPrefix("www.") { h = String(h.dropFirst(4)) }
        let parts = h.split(separator: ".").map(String.init)
        guard parts.count >= 2 else { return h }
        let lastTwo = parts.suffix(2).joined(separator: ".")
        if multiPartTLDs.contains(lastTwo), parts.count >= 3 {
            return parts.suffix(3).joined(separator: ".")
        }
        return lastTwo
    }

    private static func brandToken(fromApex apex: String) -> String {
        apex.split(separator: ".").first.map(String.init) ?? apex
    }

    private static func prettyBrand(_ token: String) -> String {
        guard let first = token.first else { return token }
        return String(first).uppercased() + token.dropFirst()
    }

    private static func stripBrowserSuffix(_ title: String) -> String {
        var t = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let suffixes = [
            " - Google Chrome", " – Google Chrome", " — Google Chrome",
            " - Chrome", " - Microsoft Edge", " – Microsoft Edge",
            " - Brave", " - Arc", " - Firefox", " - Safari",
        ]
        for suffix in suffixes where t.hasSuffix(suffix) {
            t = String(t.dropLast(suffix.count)).trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return t
    }

    private static func brandFromTabTitle(_ title: String, hostBrand: String) -> String? {
        let t = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, !hostBrand.isEmpty else { return nil }
        let brand = hostBrand.lowercased()

        let separators = [" | ", " • ", " · ", " — ", " – ", " - "]
        var segments: [String] = [t]
        for sep in separators {
            if t.contains(sep) {
                segments = t.components(separatedBy: sep)
                    .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                    .filter { !$0.isEmpty }
                break
            }
        }

        // "Contacts | HubSpot" / "HubSpot - Deals": segment that carries the domain brand
        for segment in segments.reversed() {
            let lower = segment.lowercased()
            guard lower.contains(brand) else { continue }
            let words = segment.split(separator: " ").map(String.init)
            if let word = words.first(where: { $0.lowercased() == brand || $0.lowercased().hasPrefix(brand) }) {
                return String(word.prefix(40))
            }
            if words.count <= 3, segment.count <= 40 {
                return String(segment.prefix(40))
            }
        }

        // Short trailing site name without matching domain token literally
        if segments.count >= 2 {
            let last = segments[segments.count - 1]
            if last.count <= 28, last.split(separator: " ").count <= 2,
               !last.contains("://"), !last.lowercased().hasSuffix(".com")
            {
                return String(last.prefix(40))
            }
        }

        // Whole title is short and looks like a product name
        if segments.count == 1, t.count <= 28, t.split(separator: " ").count <= 3,
           !t.contains("://"), !t.contains(brand + ".")
        {
            // Avoid using a long document-style title as the site name
            if t.lowercased() == brand || t.lowercased().hasPrefix(brand) {
                return String(t.prefix(40))
            }
        }
        return nil
    }

    private static func pageTitleHint(tabTitle: String, brand: String) -> String? {
        let t = tabTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return nil }
        let separators = [" | ", " • ", " · ", " — ", " – ", " - "]
        var segments: [String] = [t]
        for sep in separators {
            if t.contains(sep) {
                segments = t.components(separatedBy: sep)
                    .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                    .filter { !$0.isEmpty }
                break
            }
        }
        guard segments.count >= 2 else {
            if t.caseInsensitiveCompare(brand) == .orderedSame { return nil }
            if t.count > brand.count + 3 { return String(t.prefix(80)) }
            return nil
        }
        // Page part is usually the longer / first segment
        let page = segments.first { $0.caseInsensitiveCompare(brand) != .orderedSame } ?? segments[0]
        if page.caseInsensitiveCompare(brand) == .orderedSame { return nil }
        return String(page.prefix(80))
    }

    private struct NamedKey {
        var key: String
        var label: String
    }

    /// cockpit.lohnlab.de/… customer id or slug in path/query.
    private static func cockpitCustomer(from url: URL) -> NamedKey? {
        let host = (url.host ?? "").lowercased()
        guard host.contains("cockpit") && host.contains("lohnlab") else { return nil }
        let path = url.path
        // /admin/kunden/123, /kunden/123, ?kundeId=123, /c/slug
        if let match = path.range(of: #"/kunden/([^/]+)"#, options: .regularExpression) {
            let id = String(path[match]).split(separator: "/").last.map(String.init) ?? ""
            if !id.isEmpty { return NamedKey(key: id, label: "#\(id)") }
        }
        if let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems {
            for key in ["kundeId", "kunde", "customerId", "customer"] {
                if let v = items.first(where: { $0.name.lowercased() == key.lowercased() })?.value, !v.isEmpty {
                    return NamedKey(key: v, label: "#\(v)")
                }
            }
        }
        return NamedKey(key: "home", label: "Übersicht")
    }

    private static func verwaltungCustomer(from url: URL, hostHint: String) -> NamedKey? {
        let host = (url.host ?? "").lowercased()
        guard host.contains(hostHint) || host.contains("verwaltung.lohnlab") else { return nil }
        let path = url.path
        if let match = path.range(of: #"/kunden?/(\d+)"#, options: .regularExpression) {
            let id = String(path[match]).split(separator: "/").last.map(String.init) ?? ""
            if !id.isEmpty { return NamedKey(key: id, label: "Kunde #\(id)") }
        }
        if let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems {
            for key in ["kundeId", "unternehmenId", "unternehmen_id"] {
                if let v = items.first(where: { $0.name == key })?.value, !v.isEmpty {
                    return NamedKey(key: v, label: "Kunde #\(v)")
                }
            }
        }
        let apex = apexHost(host)
        return NamedKey(key: "home", label: siteLabel(host: host, apex: apex, tabTitle: ""))
    }

    private static func cleverlunchContext(from url: URL) -> NamedKey? {
        let host = (url.host ?? "").lowercased()
        guard host.contains("cleverlunch") else { return nil }
        let apex = apexHost(host)
        return NamedKey(key: host, label: siteLabel(host: host, apex: apex, tabTitle: ""))
    }

    // MARK: - Chat

    private static func chatContext(title: String, bundleId: String, appName: String) -> ActivityContext {
        let parts = title.split(whereSeparator: { "|•—–".contains($0) })
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        let label = parts.first ?? (title.isEmpty ? appName : title)
        return ActivityContext(
            kind: .chat,
            contextKey: "chat:\(bundleId):\(label.lowercased())",
            displayLabel: String(label.prefix(72)),
            storageTitle: String(label.prefix(200))
        )
    }
}
