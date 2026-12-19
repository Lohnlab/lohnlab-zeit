import Foundation

struct ThemeSlice: Identifiable, Equatable, Sendable {
    var id: String
    var title: String
    var minutes: Int
    /// Bundle IDs for app icons (order preserved, unique).
    var hosts: [String]
    /// http(s) URLs for favicons (unique hosts).
    var urls: [String]
    var evidence: [String]
}

struct ThemeBriefingResult: Equatable, Sendable {
    var themes: [ThemeSlice]
    var totalMinutes: Int
    var summary: String?
    var source: String // "local" | "ai" | "heuristic"
}

/// Groups today's activity into cross-app themes (not just per app).
@MainActor
enum ThemeBriefing {
    private static let noiseHosts: Set<String> = [
        "de.lohnlab.zeit.activity",
    ]

    private static let stopTokens: Set<String> = [
        "com", "www", "app", "api", "mail", "http", "https", "index", "home",
        "google", "chrome", "microsoft", "apple", "system", "untitled",
        "posteingang", "inbox", "gesendet", "sent", "drafts", "activity",
        "plan", "md", "pdf", "docx",
    ]

    static func cluster(
        today: [FinishedSegment],
        open: OpenSegment?,
        now: Date = Date()
    ) -> ThemeBriefingResult {
        var pieces: [Piece] = today.map { piece(from: $0) }
        if let open {
            pieces.append(piece(from: open, now: now))
        }
        pieces = pieces.filter { $0.seconds >= 5 }

        var buckets: [String: Bucket] = [:]
        for piece in pieces {
            let key = mergeKey(for: piece)
            var bucket = buckets[key] ?? Bucket(
                key: key,
                title: piece.label,
                seconds: 0,
                hosts: [],
                urls: [],
                evidence: [],
                tokens: piece.tokens
            )
            bucket.seconds += piece.seconds
            if !bucket.hosts.contains(piece.host) { bucket.hosts.append(piece.host) }
            if let url = piece.url, !url.isEmpty {
                let host = URL(string: url)?.host?.lowercased() ?? url
                if !bucket.urls.contains(where: { (URL(string: $0)?.host?.lowercased() ?? $0) == host }) {
                    bucket.urls.append(url)
                }
            }
            if bucket.evidence.count < 3, !piece.evidence.isEmpty,
               !bucket.evidence.contains(piece.evidence),
               titleScore(piece.evidence) > 40
            {
                bucket.evidence.append(piece.evidence)
            }
            if titleScore(piece.label) >= titleScore(bucket.title) {
                bucket.title = piece.label
            }
            bucket.tokens.formUnion(piece.tokens)
            buckets[key] = bucket
        }

        var merged = Array(buckets.values)
        merged = mergeSharedTokens(merged)

        let themes = merged
            .map { bucket -> ThemeSlice in
                let minutes = max(1, Int((bucket.seconds / 60.0).rounded()))
                return ThemeSlice(
                    id: bucket.key,
                    title: cleanThemeTitle(bucket.title, key: bucket.key),
                    minutes: minutes,
                    hosts: bucket.hosts.filter { !noiseHosts.contains($0) },
                    urls: Array(bucket.urls.prefix(4)),
                    evidence: bucket.evidence
                )
            }
            .filter { $0.minutes >= 1 && !$0.title.isEmpty }
            .sorted { $0.minutes > $1.minutes }

        let total = themes.reduce(0) { $0 + $1.minutes }
        let summary = localSummary(themes: themes, totalMinutes: total)
        return ThemeBriefingResult(themes: themes, totalMinutes: total, summary: summary, source: "local")
    }

    /// Prefer human overview; reject technical AI dumps.
    static func preferSummary(local: String?, remote: String?) -> String {
        if let remote, isHumanSummary(remote) { return remote }
        return local ?? "Noch keine Zusammenfassung."
    }

    static func isHumanSummary(_ text: String) -> Bool {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard t.count >= 12, t.count <= 420 else { return false }
        let lower = t.lowercased()
        if lower.contains(".md") || lower.contains(".plan") { return false }
        if lower.contains("contextkey") || lower.contains("bundle") { return false }
        if t.contains("—") && t.contains("(") && t.contains("Min)") { return false }
        return true
    }

    // MARK: - Pieces

    private struct Piece {
        var label: String
        var seconds: TimeInterval
        var host: String
        var url: String?
        var contextKey: String
        var evidence: String
        var tokens: Set<String>
    }

    private struct Bucket {
        var key: String
        var title: String
        var seconds: TimeInterval
        var hosts: [String]
        var urls: [String]
        var evidence: [String]
        var tokens: Set<String>
    }

    private static func piece(from seg: FinishedSegment) -> Piece {
        let ctx = ActivityContextExtractor.extract(
            bundleId: seg.host,
            appName: seg.appName ?? seg.host,
            title: seg.title,
            url: seg.url
        )
        let key = seg.contextKey ?? ctx.contextKey
        let label = preferredLabel(ctx: ctx, key: key, fallbackTitle: seg.title, appName: seg.appName ?? seg.host)
        return Piece(
            label: label,
            seconds: seg.durationSeconds,
            host: seg.host,
            url: seg.url,
            contextKey: key,
            evidence: String(label.prefix(60)),
            tokens: tokens(fromKey: key, title: label, url: seg.url)
        )
    }

    private static func piece(from open: OpenSegment, now: Date) -> Piece {
        let ctx = ActivityContextExtractor.extract(
            bundleId: open.host,
            appName: open.appName ?? open.host,
            title: open.title,
            url: open.url
        )
        let key = open.contextKey ?? ctx.contextKey
        let label = preferredLabel(ctx: ctx, key: key, fallbackTitle: open.title, appName: open.appName ?? open.host)
        return Piece(
            label: label,
            seconds: max(0, now.timeIntervalSince(open.startedAt)),
            host: open.host,
            url: open.url,
            contextKey: key,
            evidence: String(label.prefix(60)),
            tokens: tokens(fromKey: key, title: label, url: open.url)
        )
    }

    private static func preferredLabel(ctx: ActivityContext, key: String, fallbackTitle: String, appName: String) -> String {
        if key.hasPrefix("theme:project:") || key.hasPrefix("editor:") {
            let parts = key.split(separator: ":")
            if let last = parts.last, last.count >= 2 {
                return friendlyProject(String(last))
            }
        }
        if !ctx.displayLabel.isEmpty, titleScore(ctx.displayLabel) >= 50 {
            return ctx.displayLabel
        }
        let cleaned = cleanThemeTitle(fallbackTitle, key: key)
        if !cleaned.isEmpty { return cleaned }
        return appName
    }

    private static func mergeKey(for piece: Piece) -> String {
        if noiseHosts.contains(piece.host) {
            return "meta:lohnlab-zeit-app"
        }
        let key = piece.contextKey
        if key.hasPrefix("web:") {
            return key
        }
        if key.hasPrefix("editor:") {
            let parts = key.split(separator: ":")
            if parts.count >= 3 {
                return "theme:project:\(parts[parts.count - 1])"
            }
        }
        if key.hasPrefix("outlook:mail:") {
            return key
        }
        if key.hasPrefix("outlook:mailbox:") {
            return key
        }
        if key.hasPrefix("outlook:compose:") {
            return key
        }
        if key.hasPrefix("outlook:search:") {
            return "outlook:search"
        }
        if let strong = piece.tokens.sorted(by: { $0.count > $1.count }).first(where: { $0.count >= 6 }) {
            return "theme:token:\(strong)"
        }
        return "app:\(piece.host)"
    }

    private static func tokens(fromKey key: String, title: String, url: String?) -> Set<String> {
        var out = Set<String>()
        let parts = key.split(separator: ":").map(String.init)
        if key.hasPrefix("editor:"), let last = parts.last, last.count >= 3 {
            out.insert(normalizeToken(last))
        }
        if key.hasPrefix("theme:project:"), let last = parts.last, last.count >= 3 {
            out.insert(normalizeToken(last))
        }
        if key.hasPrefix("web:"), let host = parts.last {
            let apex = ActivityContextExtractor.apexHost(host)
            let brand = apex.split(separator: ".").first.map(String.init) ?? apex
            if brand.count >= 3 { out.insert(normalizeToken(brand)) }
        }
        if let url, let host = URL(string: url)?.host {
            let apex = ActivityContextExtractor.apexHost(host)
            let brand = apex.split(separator: ".").first.map(String.init) ?? apex
            if brand.count >= 3 { out.insert(normalizeToken(brand)) }
            for segment in URL(string: url)?.path.split(separator: "/") ?? [] {
                let s = normalizeToken(String(segment))
                if usableToken(s) { out.insert(s) }
            }
        }
        for word in title.lowercased().split(whereSeparator: { " -_|/.—–".contains($0) }) {
            let s = normalizeToken(String(word))
            if usableToken(s) { out.insert(s) }
        }
        return out
    }

    private static func usableToken(_ s: String) -> Bool {
        guard s.count >= 5, !stopTokens.contains(s) else { return false }
        if s.hasSuffix(".md") || s.contains(".plan") || s.contains("77433982") { return false }
        if s.allSatisfy({ $0.isNumber || $0 == "-" }) { return false }
        return true
    }

    private static func normalizeToken(_ raw: String) -> String {
        raw.lowercased()
            .replacingOccurrences(of: " ", with: "-")
            .replacingOccurrences(of: "_", with: "-")
            .trimmingCharacters(in: CharacterSet(charactersIn: "-"))
    }

    private static func mergeSharedTokens(_ buckets: [Bucket]) -> [Bucket] {
        guard buckets.count > 1 else { return buckets }
        var result = buckets
        var changed = true
        while changed {
            changed = false
            outer: for i in 0 ..< result.count {
                for j in (i + 1) ..< result.count {
                    let shared = result[i].tokens.intersection(result[j].tokens)
                        .filter { usableToken($0) }
                    guard let token = shared.sorted(by: { $0.count > $1.count }).first, token.count >= 6 else { continue }

                    let a = result[i]
                    let b = result[j]
                    // Only merge project with related web/editor, never dump all apps into one pile
                    let aProject = a.key.hasPrefix("theme:project:") || a.key.hasPrefix("theme:token:")
                    let bProject = b.key.hasPrefix("theme:project:") || b.key.hasPrefix("theme:token:")
                    let aWeb = a.key.hasPrefix("web:")
                    let bWeb = b.key.hasPrefix("web:")
                    let cross = (aProject && bWeb) || (bProject && aWeb) || (aProject && bProject)
                    guard cross else { continue }
                    // Avoid merging unrelated sites that only share a weak brand fragment
                    if aWeb && bWeb { continue }

                    var merged = a
                    merged.key = aProject ? a.key : (bProject ? b.key : "theme:token:\(token)")
                    merged.seconds += b.seconds
                    for host in b.hosts where !merged.hosts.contains(host) { merged.hosts.append(host) }
                    for url in b.urls where !merged.urls.contains(url) { merged.urls.append(url) }
                    for ev in b.evidence where merged.evidence.count < 4 && !merged.evidence.contains(ev) {
                        merged.evidence.append(ev)
                    }
                    merged.tokens.formUnion(b.tokens)
                    if titleScore(b.title) > titleScore(merged.title) { merged.title = b.title }
                    if a.key.hasPrefix("theme:project:") { merged.title = cleanThemeTitle(a.title, key: a.key) }
                    if b.key.hasPrefix("theme:project:") { merged.title = cleanThemeTitle(b.title, key: b.key) }
                    result[i] = merged
                    result.remove(at: j)
                    changed = true
                    break outer
                }
            }
        }
        return result
    }

    private static func titleScore(_ raw: String) -> Int {
        let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return 0 }
        var score = 80
        score -= min(40, t.count / 2)
        let lower = t.lowercased()
        if lower.contains(".md") || lower.contains(".plan") { score -= 60 }
        if lower.contains("durchsucht") { score -= 25 }
        if t.contains("@") { score -= 15 }
        if t.contains("—") || t.contains("–") { score -= 15 }
        if t.split(whereSeparator: \.isWhitespace).count <= 4 { score += 15 }
        if lower.hasPrefix("http") { score -= 40 }
        return score
    }

    private static func cleanThemeTitle(_ raw: String, key: String) -> String {
        var t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if key.hasPrefix("theme:project:") || key.hasPrefix("editor:") {
            let parts = key.split(separator: ":")
            if let last = parts.last, last.count >= 2 {
                return friendlyProject(String(last))
            }
        }
        if key.hasPrefix("web:") {
            let host = key.split(separator: ":").last.map(String.init) ?? t
            let apex = ActivityContextExtractor.apexHost(host)
            let brand = apex.split(separator: ".").first.map(String.init) ?? apex
            return brand.prefix(1).uppercased() + brand.dropFirst()
        }
        // "file — project" → project
        for sep in [" — ", " – ", " - "] {
            if let range = t.range(of: sep) {
                let right = String(t[range.upperBound...]).trimmingCharacters(in: .whitespaces)
                let left = String(t[..<range.lowerBound]).trimmingCharacters(in: .whitespaces)
                if left.lowercased().contains(".md") || left.lowercased().contains(".plan") {
                    t = right
                } else if right.count < left.count, right.count <= 40 {
                    t = right
                }
            }
        }
        if t.lowercased().hasSuffix(".md") || t.lowercased().contains(".plan.md") {
            t = t.replacingOccurrences(of: #"\.[a-z0-9.]+$"#, with: "", options: .regularExpression)
            t = t.replacingOccurrences(of: "_", with: " ")
        }
        if t.lowercased().contains("wird durchsucht") {
            return "Outlook-Suche"
        }
        t = t.replacingOccurrences(of: "-", with: " ")
        t = t.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
        return String(t.prefix(48))
    }

    private static func friendlyProject(_ slug: String) -> String {
        slug
            .replacingOccurrences(of: "-", with: " ")
            .replacingOccurrences(of: "_", with: " ")
    }

    private static func localSummary(themes: [ThemeSlice], totalMinutes: Int) -> String {
        guard !themes.isEmpty else {
            return "Heute noch nichts Längeres erfasst."
        }
        let top = themes.prefix(3).map(\.title)
        if themes.count == 1 {
            return "Du hast heute etwa \(totalMinutes) Minuten an \(top[0]) gearbeitet."
        }
        if themes.count == 2 {
            return "Du hast heute etwa \(totalMinutes) Minuten erfasst, vor allem an \(top[0]) und \(top[1])."
        }
        return "Du hast heute etwa \(totalMinutes) Minuten erfasst. Am meisten an \(top[0]), außerdem \(top[1]) und \(top[2])."
    }
}
